// Shared, synced storage. Every table row carries campaign_id so row-level security can
// decide who may read (members) and who may write (owners/editors). The full validated
// record lives in `data`; key relations are mirrored into columns by the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { del, get, keys, set } from "idb-keyval";
import type { Activity } from "@/domain/activity";
import { CampaignData, COLLECTIONS, keyOf, type CollectionKey } from "@/domain/schema";
import type { AssetKind, CampaignRepository, CampaignSummary, JoinPreview, Member } from "./repository";
import { ASSET_BUCKET } from "./supabase";

export const TABLES: Record<CollectionKey, string> = {
  maps: "maps",
  locations: "locations",
  locationChanges: "location_changes",
  episodes: "episodes",
  episodeTexts: "episode_texts",
  visits: "visits",
  events: "events",
  characters: "characters",
  lore: "lore_entries",
  notes: "notes",
  importQuestions: "import_questions",
};

/** Insert order respects foreign keys (visits/changes reference locations and episodes). */
const WRITE_ORDER: CollectionKey[] = [
  "episodes",
  "episodeTexts",
  "maps",
  "locations",
  "locationChanges",
  "visits",
  "events",
  "characters",
  "lore",
  "notes",
  "importQuestions",
];

const PAGE = 1000;

export class SupabaseRepository implements CampaignRepository {
  readonly mode = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  private fail(what: string, error: { message: string } | null) {
    if (error) throw new Error(`${what}: ${error.message}`);
  }

  async listCampaigns(): Promise<CampaignSummary[]> {
    const { data, error } = await this.db
      .from("campaign_members")
      .select("role, campaigns(id, name, world_name)")
      .order("created_at");
    this.fail("Loading campaigns", error);
    return (data ?? []).flatMap((row) => {
      const c = row.campaigns as unknown as { id: string; name: string; world_name: string } | null;
      return c ? [{ id: c.id, name: c.name, worldName: c.world_name, role: row.role as CampaignSummary["role"] }] : [];
    });
  }

  async createCampaign(name: string, worldName: string): Promise<string> {
    const { data, error } = await this.db.rpc("create_campaign", { p_name: name, p_world_name: worldName });
    this.fail("Creating campaign", error);
    return data as string;
  }

  private async selectAll(table: string, campaignId: string) {
    const rows: { data: unknown }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.db
        .from(table)
        .select("data")
        .eq("campaign_id", campaignId)
        .order("id")
        .range(from, from + PAGE - 1);
      this.fail(`Loading ${table}`, error);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    return rows.map((r) => r.data);
  }

  /** Online: load and keep a copy on this device. Offline: serve the last copy (read-only use). */
  async load(campaignId: string): Promise<CampaignData> {
    const cacheKey = `offline:${campaignId}`;
    try {
      const fresh = await this.loadFromServer(campaignId);
      set(cacheKey, fresh).catch(() => undefined);
      return fresh;
    } catch (e) {
      if (!navigator.onLine) {
        const cached = (await get(cacheKey)) as unknown;
        const parsed = CampaignData.safeParse(cached);
        if (parsed.success) return parsed.data;
      }
      throw e;
    }
  }

  private async loadFromServer(campaignId: string): Promise<CampaignData> {
    const { data: c, error } = await this.db
      .from("campaigns")
      .select("id, name, world_name, description")
      .eq("id", campaignId)
      .single();
    this.fail("Loading campaign", error);
    const collections = await Promise.all(COLLECTIONS.map((k) => this.selectAll(TABLES[k], campaignId)));
    return CampaignData.parse({
      campaign: { id: c!.id, name: c!.name, worldName: c!.world_name, description: c!.description ?? "" },
      ...Object.fromEntries(COLLECTIONS.map((k, i) => [k, collections[i]])),
    });
  }

  async upsert<K extends CollectionKey>(campaignId: string, key: K, records: CampaignData[K]) {
    const rows = (records as Record<string, unknown>[]).map((r) => ({
      campaign_id: campaignId,
      id: keyOf(key, r),
      data: { ...r, updatedAt: new Date().toISOString() },
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await this.db
        .from(TABLES[key])
        .upsert(rows.slice(i, i + 500), { onConflict: "campaign_id,id" });
      this.fail(`Saving ${TABLES[key]}`, error);
    }
  }

  async updateOwnCharacter(campaignId: string, characterId: string, patch: Record<string, unknown>) {
    const { error } = await this.db.rpc("update_my_character", { p_campaign_id: campaignId, p_character_id: characterId, p_patch: patch });
    this.fail("Saving your character", error);
  }

  async tombstones(campaignId: string): Promise<Set<string>> {
    const { data, error } = await this.db
      .from("deleted_records")
      .select("collection, record_id")
      .eq("campaign_id", campaignId);
    this.fail("Loading deletions", error);
    return new Set((data ?? []).map((r) => `${r.collection}:${r.record_id}`));
  }

  async remove(campaignId: string, key: CollectionKey, ids: string[]) {
    if (!ids.length) return;
    // Notes are never imported from the source, so they need no tombstone (and players, who
    // may delete their own notes, can't write tombstones).
    if (key === "notes") {
      const { error } = await this.db.from(TABLES.notes).delete().eq("campaign_id", campaignId).in("id", ids);
      this.fail("Deleting notes", error);
      return;
    }
    const { error: tombError } = await this.db
      .from("deleted_records")
      .upsert(ids.map((id) => ({ campaign_id: campaignId, collection: key, record_id: id })), {
        onConflict: "campaign_id,collection,record_id",
      });
    this.fail("Recording deletion", tombError);
    const { error } = await this.db.from(TABLES[key]).delete().eq("campaign_id", campaignId).in("id", ids);
    this.fail(`Deleting from ${TABLES[key]}`, error);
  }

  async replaceAll(campaignId: string, data: CampaignData) {
    // Delete in reverse dependency order, then write in dependency order.
    for (const key of [...WRITE_ORDER].reverse()) {
      const { error } = await this.db.from(TABLES[key]).delete().eq("campaign_id", campaignId);
      this.fail(`Clearing ${TABLES[key]}`, error);
    }
    await this.updateCampaign(campaignId, {
      name: data.campaign.name,
      worldName: data.campaign.worldName,
      description: data.campaign.description,
    });
    for (const key of WRITE_ORDER) await this.upsert(campaignId, key, data[key]);
  }

  async updateCampaign(campaignId: string, patch: Partial<CampaignData["campaign"]>) {
    const row: Record<string, string> = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.worldName !== undefined) row.world_name = patch.worldName;
    if (patch.description !== undefined) row.description = patch.description;
    const { error } = await this.db.from("campaigns").update(row).eq("id", campaignId);
    this.fail("Saving campaign", error);
  }

  async uploadImage(campaignId: string, kind: AssetKind, file: File): Promise<string> {
    const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    // First path segment is the campaign id: storage policies check membership against it.
    const path = `${campaignId}/${kind}/${crypto.randomUUID()}.${ext}`;
    const { error } = await this.db.storage.from(ASSET_BUCKET).upload(path, file, {
      contentType: file.type || undefined,
      upsert: false,
    });
    this.fail("Uploading image", error);
    return `storage:${path}`;
  }

  async imageUrl(path: string): Promise<string | null> {
    if (!path.startsWith("storage:")) return path;
    const { data, error } = await this.db.storage
      .from(ASSET_BUCKET)
      .createSignedUrl(path.slice("storage:".length), 60 * 60);
    if (error) return null;
    return data.signedUrl;
  }

  // ── Change history ────────────────────────────────────────────────────────
  async recordActivity(campaignId: string, activity: Activity) {
    const { error } = await this.db.from("activity_log").insert({
      campaign_id: campaignId,
      id: activity.id,
      at: activity.at,
      label: activity.label,
      actor_name: activity.actor,
      undoes: activity.undoes ?? null,
      changes: activity.changes,
    });
    this.fail("Recording history", error);
  }

  async listActivity(campaignId: string, limit = 300): Promise<Activity[]> {
    const { data, error } = await this.db
      .from("activity_log")
      .select("id, at, label, actor_name, undoes, changes")
      .eq("campaign_id", campaignId)
      .order("at", { ascending: false })
      .limit(limit);
    this.fail("Loading history", error);
    return (data ?? []).map((r) => ({
      id: r.id as string,
      at: r.at as string,
      label: r.label as string,
      actor: (r.actor_name as string) ?? "",
      changes: r.changes as Activity["changes"],
      ...(r.undoes ? { undoes: r.undoes as string } : {}),
    }));
  }

  // ── Membership ────────────────────────────────────────────────────────────
  /** My role and character in a campaign; null if I'm not (or no longer) a member. */
  async myMembership(campaignId: string, userId: string): Promise<{ role: CampaignSummary["role"]; characterId: string | null } | null> {
    const { data, error } = await this.db
      .from("campaign_members")
      .select("role, character_id")
      .eq("campaign_id", campaignId)
      .eq("user_id", userId)
      .maybeSingle();
    this.fail("Loading your membership", error);
    return data ? { role: data.role as CampaignSummary["role"], characterId: (data.character_id as string | null) ?? null } : null;
  }

  async listMembers(campaignId: string): Promise<Member[]> {
    const { data, error } = await this.db
      .from("campaign_members")
      .select("user_id, role, email, display_name, character_id")
      .eq("campaign_id", campaignId)
      .order("created_at");
    this.fail("Loading members", error);
    return (data ?? []) as Member[];
  }

  async addMember(campaignId: string, email: string, role: CampaignSummary["role"]) {
    const { error } = await this.db.rpc("add_campaign_member", { p_campaign_id: campaignId, p_email: email, p_role: role });
    this.fail("Adding member", error);
  }

  /** Members link themselves; owners link anyone. Checked again by the database. */
  async setMemberCharacter(campaignId: string, userId: string, characterId: string | null) {
    const { error } = await this.db.rpc("set_member_character", {
      p_campaign_id: campaignId,
      p_user_id: userId,
      p_character_id: characterId,
    });
    this.fail("Linking character", error);
  }

  /**
   * First-run import guard: true for exactly one editor of an empty campaign. If the database
   * doesn't have the function yet (migration not applied), fall back to importing.
   */
  async claimSourceImport(campaignId: string): Promise<boolean> {
    const { data, error } = await this.db.rpc("claim_source_import", { p_campaign_id: campaignId });
    if (error) {
      if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) return true;
      throw new Error(`Starting the notes import: ${error.message}`);
    }
    return data === true;
  }

  // ── Joining by claiming one of the Kin ────────────────────────────────────
  /** What a join link opens: the campaign and which of the Kin are free. Throws on a bad code. */
  async joinPreview(code: string): Promise<JoinPreview> {
    const { data, error } = await this.db.rpc("join_preview", { p_code: code });
    this.fail("Opening the join link", error);
    return data as JoinPreview;
  }

  /** Claim a character (or null to join without one). Returns the campaign id. */
  async claimCharacter(code: string, characterId: string | null): Promise<string> {
    const { data, error } = await this.db.rpc("claim_character", { p_code: code, p_character_id: characterId });
    this.fail("Claiming your character", error);
    return data as string;
  }

  /** DM only: the campaign's join code (created on first use). */
  async joinCode(campaignId: string): Promise<string> {
    const { data, error } = await this.db.rpc("campaign_join_code", { p_campaign_id: campaignId });
    this.fail("Loading the join link", error);
    return data as string;
  }

  /** DM only: retire the current link and make a new one. */
  async resetJoinCode(campaignId: string): Promise<string> {
    const { data, error } = await this.db.rpc("reset_join_code", { p_campaign_id: campaignId });
    this.fail("Making a new join link", error);
    return data as string;
  }

  /** The turn order the DM screen last published (players' view of a fight), or null if none. */
  async tableTurns(campaignId: string): Promise<{ state: unknown; updatedAt: string } | null> {
    const { data, error } = await this.db.from("table_turns").select("state, updated_at").eq("campaign_id", campaignId).maybeSingle();
    this.fail("Reading the turn order", error);
    return data ? { state: data.state, updatedAt: data.updated_at as string } : null;
  }

  /** DM only: publish the turn order players see (null: no fight). */
  async publishTableTurns(campaignId: string, state: unknown): Promise<void> {
    const { error } = await this.db
      .from("table_turns")
      .upsert({ campaign_id: campaignId, state, updated_at: new Date().toISOString() }, { onConflict: "campaign_id" });
    this.fail("Sharing the turn order", error);
  }

  /** On the app admin allowlist: may change roles in any campaign they belong to. False if the check fails. */
  async isAppAdmin(): Promise<boolean> {
    const { data, error } = await this.db.rpc("is_app_admin");
    return !error && data === true;
  }

  async setMemberRole(campaignId: string, userId: string, role: CampaignSummary["role"]) {
    const { error } = await this.db
      .from("campaign_members")
      .update({ role })
      .eq("campaign_id", campaignId)
      .eq("user_id", userId);
    this.fail("Changing role", error);
  }

  async removeMember(campaignId: string, userId: string) {
    const { error } = await this.db.from("campaign_members").delete().eq("campaign_id", campaignId).eq("user_id", userId);
    this.fail("Removing member", error);
  }

  /** Forget this device's offline copies (on sign-out: they can hold private notes). */
  async clearOfflineCopies() {
    for (const k of await keys()) if (typeof k === "string" && k.startsWith("offline:")) await del(k);
  }
}
