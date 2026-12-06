// Demo mode: everything lives in this browser's IndexedDB. Nothing is shared or synced.
import { createStore, del, get, set } from "idb-keyval";
import { CampaignData, keyOf, type CollectionKey } from "@/domain/schema";
import { HISTORY_LIMIT, type Activity } from "@/domain/activity";
import { planSeed } from "@/domain/seedMerge";
import type { AssetKind, CampaignRepository } from "./repository";

const store = createStore("unrooted-kin-demo", "kv");
const dataKey = (campaignId: string) => `campaign:${campaignId}`;
const assetKey = (id: string) => `asset:${id}`;
const tombKey = (campaignId: string) => `tombstones:${campaignId}`;
const historyKey = (campaignId: string) => `history:${campaignId}`;

export class DemoRepository implements CampaignRepository {
  readonly mode = "demo" as const;
  private objectUrls = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();

  /** Serialize read-modify-write cycles so rapid edits never clobber each other. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async load(campaignId: string): Promise<CampaignData> {
    return this.exclusive(async () => {
      const raw = await get(dataKey(campaignId), store);
      // The seed (incl. ~250 KB of original notes) is loaded on demand to keep the app bundle small.
      const { buildSeed } = await import("@/data/seed");
      const seed = buildSeed();
      if (!raw) {
        const fresh = { ...seed, campaign: { ...seed.campaign, id: campaignId } };
        await set(dataKey(campaignId), fresh, store);
        return fresh;
      }
      const parsed = CampaignData.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          "Saved demo data could not be read. Export it from Settings if you need it, then reset demo data.",
        );
      }
      // Bring in new/changed source records without touching player edits.
      const plan = planSeed(seed, parsed.data, await this.readTombstones(campaignId));
      if (plan.inserted || plan.updated || plan.removed) {
        const merged = applyRemovals(applyUpserts(parsed.data, plan.upserts), plan.removals);
        await set(dataKey(campaignId), merged, store);
        return merged;
      }
      return parsed.data;
    });
  }

  private async mutate(campaignId: string, fn: (d: CampaignData) => CampaignData) {
    return this.exclusive(async () => {
      const raw = await get(dataKey(campaignId), store);
      const current = CampaignData.parse(raw);
      await set(dataKey(campaignId), fn(current), store);
    });
  }

  upsert<K extends CollectionKey>(campaignId: string, key: K, records: CampaignData[K]) {
    const stamp = new Date().toISOString();
    return this.mutate(campaignId, (d) =>
      applyUpserts(d, { [key]: (records as Record<string, unknown>[]).map((r) => ({ ...r, updatedAt: stamp })) }),
    );
  }

  updateOwnCharacter(campaignId: string, characterId: string, patch: Record<string, unknown>) {
    const stamp = new Date().toISOString();
    return this.mutate(campaignId, (d) => ({
      ...d,
      characters: d.characters.map((c) =>
        c.id === characterId ? { ...c, ...patch, updatedAt: stamp, editedByUser: c.origin === "source" || c.editedByUser } : c,
      ),
    }));
  }

  private async readTombstones(campaignId: string): Promise<Set<string>> {
    return new Set(((await get(tombKey(campaignId), store)) as string[] | undefined) ?? []);
  }

  tombstones(campaignId: string) {
    return this.readTombstones(campaignId);
  }

  async remove(campaignId: string, key: CollectionKey, ids: string[]) {
    const drop = new Set(ids);
    await this.exclusive(async () => {
      const t = await this.readTombstones(campaignId);
      ids.forEach((id) => t.add(`${key}:${id}`));
      await set(tombKey(campaignId), [...t], store);
    });
    return this.mutate(campaignId, (d) => ({
      ...d,
      [key]: (d[key] as Record<string, unknown>[]).filter((r) => !drop.has(keyOf(key, r))),
    }));
  }

  async replaceAll(campaignId: string, data: CampaignData) {
    await this.exclusive(() => set(dataKey(campaignId), { ...data, campaign: { ...data.campaign, id: campaignId } }, store));
  }

  updateCampaign(campaignId: string, patch: Partial<CampaignData["campaign"]>) {
    return this.mutate(campaignId, (d) => ({ ...d, campaign: { ...d.campaign, ...patch, id: d.campaign.id } }));
  }

  async uploadImage(_campaignId: string, kind: AssetKind, file: File): Promise<string> {
    const id = `${kind}-${crypto.randomUUID()}`;
    await set(assetKey(id), file, store);
    return `asset:${id}`;
  }

  async imageUrl(path: string): Promise<string | null> {
    if (!path.startsWith("asset:")) return path; // bundled/public URL
    const cached = this.objectUrls.get(path);
    if (cached) return cached;
    const blob = (await get(assetKey(path.slice(6)), store)) as Blob | undefined;
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    this.objectUrls.set(path, url);
    return url;
  }

  async recordActivity(campaignId: string, activity: Activity) {
    await this.exclusive(async () => {
      const list = ((await get(historyKey(campaignId), store)) as Activity[] | undefined) ?? [];
      await set(historyKey(campaignId), [activity, ...list].slice(0, HISTORY_LIMIT), store);
    });
  }

  async listActivity(campaignId: string, limit = HISTORY_LIMIT): Promise<Activity[]> {
    return (((await get(historyKey(campaignId), store)) as Activity[] | undefined) ?? []).slice(0, limit);
  }

  /** Wipe local demo data (assets are kept unless referenced nowhere — simplest: keep). */
  async reset(campaignId: string) {
    await this.exclusive(async () => {
      await del(dataKey(campaignId), store);
      await del(tombKey(campaignId), store);
      await del(historyKey(campaignId), store);
    });
  }
}

/** Drop records by key (used for source records the notes no longer contain). */
export function applyRemovals(
  d: CampaignData,
  removals: Partial<Record<CollectionKey, string[]>>,
): CampaignData {
  const next = { ...d } as Record<string, unknown>;
  for (const [k, ids] of Object.entries(removals) as [CollectionKey, string[]][]) {
    const drop = new Set(ids);
    next[k] = (d[k] as Record<string, unknown>[]).filter((r) => !drop.has(keyOf(k, r)));
  }
  return CampaignData.parse(next);
}

export function applyUpserts(
  d: CampaignData,
  upserts: Partial<Record<CollectionKey, Record<string, unknown>[]>>,
): CampaignData {
  const next = { ...d } as Record<string, unknown>;
  for (const [k, recs] of Object.entries(upserts) as [CollectionKey, Record<string, unknown>[]][]) {
    const map = new Map((d[k] as Record<string, unknown>[]).map((r) => [keyOf(k, r), r]));
    for (const r of recs) map.set(keyOf(k, r), r);
    next[k] = [...map.values()];
  }
  return CampaignData.parse(next);
}
