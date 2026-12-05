// Characters page logic: who appears where, tiers, where each was first met (for the atlas
// placeholder), relationships both ways, shared scenes, search and sort. Pure: no React, no storage.
import { resolveLocation } from "./history";
import { cropPosition, fold, isThread, sessionNumber } from "./journal";
import type { CampaignData, Character, Episode, Location, Lore, NormPoint } from "./schema";
import { indexEpisodes } from "./timeline";

// ── Names ────────────────────────────────────────────────────────────────────
const SKIP = /^(the|of|sir|dr\.?|captain|mayor|magistrate)$/i;

/** Up to two initials, skipping articles and titles: The Hollow King → HK. */
export function initials(name: string): string {
  return name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !SKIP.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** How a sentence refers to someone: their first name, or the whole name when it starts with a title. */
export function shortName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return SKIP.test(first) ? name.trim() : first;
}

/** The first clause of a description, for one-line rows. */
export function shortDescription(description: string): string {
  return (description.split(/[;.]\s|[;.]$/)[0] ?? "").trim();
}

const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Spelled out up to nine, digits after ("Six of the Kin", "10 gods and powers"). */
export function numberWord(n: number): string {
  return ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] ?? String(n);
}

/** Labels that describe an act ("Gave her a galaxy rose") rather than a role ("Sister"). */
const ACT = /^(has|had|is|was|gave|owes|wants|serves|loves|hates|\w+ed)\b/i;

// ── Appearances ──────────────────────────────────────────────────────────────
export type Tier = "kin" | "recurring" | "deity" | "once";
export const TIERS: Tier[] = ["kin", "recurring", "deity", "once"];

export type CastEntry = {
  character: Character;
  tier: Tier;
  /** Episodes they appear in (event `characterIds` ∪ fact `episodeId`s), in story order. */
  episodes: Episode[];
  /** Episodes with a recorded scene (an event) that includes them. */
  sceneEpisodes: Episode[];
  first: Episode | undefined;
  last: Episode | undefined;
  /** Where they were first met, as recorded (may be a building inside a town). */
  metPlace: Location | undefined;
  /** The nearest place up the parent chain with a position on the world atlas. */
  metArea: Location | undefined;
  metPos: NormPoint | null;
  /** Relationships in either direction. */
  relationshipCount: number;
};

export type Cast = { entries: CastEntry[]; byId: Map<string, CastEntry> };

type CastData = Pick<CampaignData, "characters" | "episodes" | "events" | "visits" | "locations" | "locationChanges" | "maps">;

export const isKin = (c: Pick<Character, "kind" | "companion">) => c.kind === "party" || c.companion;

export function tierOf(c: Pick<Character, "kind" | "companion" | "facts">, appearsIn: number, relationshipCount: number): Tier {
  if (isKin(c)) return "kin";
  if (c.kind === "deity") return "deity";
  return appearsIn >= 2 || c.facts.length > 0 || relationshipCount > 0 ? "recurring" : "once";
}

/** Everyone, with where and when they appear, their tier and where they were first met. */
export function buildCast(data: CastData): Cast {
  const index = indexEpisodes(data.episodes);
  const epById = new Map(data.episodes.map((e) => [e.id, e]));
  const locById = new Map(data.locations.map((l) => [l.id, l]));
  const worldMapId = data.maps.find((m) => m.kind === "world")?.id ?? null;

  const scenes = new Map<string, Set<string>>();
  for (const e of data.events) for (const id of e.characterIds) (scenes.get(id) ?? scenes.set(id, new Set()).get(id)!).add(e.episodeId);
  const relCount = new Map<string, number>();
  for (const c of data.characters)
    for (const r of c.relationships) {
      relCount.set(c.id, (relCount.get(c.id) ?? 0) + 1);
      relCount.set(r.characterId, (relCount.get(r.characterId) ?? 0) + 1);
    }

  const entries = data.characters.map((c): CastEntry => {
    const sceneIds = scenes.get(c.id) ?? new Set<string>();
    const ids = new Set([...sceneIds, ...c.facts.flatMap((f) => (f.episodeId ? [f.episodeId] : []))]);
    const byOrder = (a: Episode, b: Episode) => a.order - b.order;
    const episodes = [...ids].flatMap((id) => epById.get(id) ?? []).sort(byOrder);
    const sceneEpisodes = [...sceneIds].flatMap((id) => epById.get(id) ?? []).sort(byOrder);
    const first = episodes[0];
    const metPlace = first ? firstMetPlace(c.id, first.id, data) : undefined;
    const area = metPlace ? mappedAncestor(metPlace.id, first!.order, data, worldMapId, locById, index) : null;
    const rc = relCount.get(c.id) ?? 0;
    return {
      character: c,
      tier: tierOf(c, episodes.length, rc),
      episodes,
      sceneEpisodes,
      first,
      last: episodes[episodes.length - 1],
      metPlace,
      metArea: area?.location,
      metPos: area?.position ?? null,
      relationshipCount: rc,
    };
  });
  return { entries, byId: new Map(entries.map((e) => [e.character.id, e])) };
}

/** The location of their first event in that episode, else the episode's first visit. */
export function firstMetPlace(characterId: string, episodeId: string, data: Pick<CampaignData, "events" | "visits" | "locations">): Location | undefined {
  const byId = (id: string | null | undefined) => (id ? data.locations.find((l) => l.id === id) : undefined);
  const event = data.events
    .filter((e) => e.episodeId === episodeId && e.characterIds.includes(characterId) && e.locationId)
    .sort((a, b) => a.sequence - b.sequence)[0];
  if (event) return byId(event.locationId);
  const visit = data.visits.filter((v) => v.episodeId === episodeId).sort((a, b) => a.sequence - b.sequence)[0];
  return byId(visit?.locationId);
}

/**
 * Walk `parentLocationId` up to the nearest place with a position on the world atlas, as the
 * notes had it at that episode (the Mossy Mug → Glimmerbloom). Never invents a position.
 */
export function mappedAncestor(
  locationId: string,
  order: number,
  data: Pick<CampaignData, "locations" | "locationChanges">,
  worldMapId: string | null,
  byId: Map<string, Location> = new Map(data.locations.map((l) => [l.id, l])),
  index = new Map<string, number>(),
): { location: Location; position: NormPoint } | null {
  const seen = new Set<string>();
  let id: string | null = locationId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const loc = byId.get(id);
    if (!loc) return null;
    const r = resolveLocation(loc, data.locationChanges, { mode: "through", order }, index, (x) => byId.get(x));
    if (r.position && worldMapId && r.mapId === worldMapId) return { location: loc, position: r.position };
    id = loc.parentLocationId;
  }
  return null;
}

// ── Placeholder art ──────────────────────────────────────────────────────────
function hash(id: string): number {
  return [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
}

/**
 * Background size and position for a crop of the atlas at zoom `z`, centred on where the
 * character was first met, nudged per character so neighbours from the same place differ.
 */
export function portraitCrop(id: string, pos: NormPoint, z: number, aspect = 3 / 4) {
  const h = hash(id);
  const jx = ((h % 100) / 100 - 0.5) * 0.06;
  const jy = (((h >> 7) % 100) / 100 - 0.5) * 0.05;
  const clamp = (v: number) => Math.min(0.98, Math.max(0.02, v));
  return {
    backgroundSize: `${z * 100}% auto`,
    backgroundPosition: cropPosition({ x: clamp(pos.x + jx), y: clamp(pos.y + jy) }, z, aspect),
  };
}

// ── Counts and the intro line ────────────────────────────────────────────────
export type TierCounts = Record<Tier, number> & { all: number; party: number };

export function tierCounts(cast: Cast): TierCounts {
  const out: TierCounts = { all: cast.entries.length, party: 0, kin: 0, recurring: 0, deity: 0, once: 0 };
  for (const e of cast.entries) {
    out[e.tier]++;
    if (e.character.kind === "party") out.party++;
  }
  return out;
}

/** "Six of the Kin, 30 who keep turning up, 10 gods and powers, and 51 faces from along the way." */
export function introLine(c: TierCounts): string {
  const num = numberWord;
  const parts = [
    c.party ? `${num(c.party)} of the Kin` : "",
    c.recurring ? `${num(c.recurring)} ${c.recurring === 1 ? "who keeps" : "who keep"} turning up` : "",
    c.deity ? `${num(c.deity)} ${c.deity === 1 ? "god or power" : "gods and powers"}` : "",
    c.once ? `${num(c.once)} ${c.once === 1 ? "face" : "faces"} from along the way` : "",
  ].filter(Boolean);
  if (!parts.length) return "No one yet. Add the first character.";
  const s = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} and ${parts[parts.length - 1]}`;
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

// ── Search, sort, sections ───────────────────────────────────────────────────
export type CastSort = "recent" | "az" | "first";
export type CastView = "grid" | "list";
export type TierFilter = Tier | "all";

export function matchesCharacter(c: Pick<Character, "name" | "aliases" | "description">, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return [c.name, ...c.aliases, c.description].some((f) => fold(f).includes(q));
}

export function sortCast(entries: readonly CastEntry[], sort: CastSort): CastEntry[] {
  const name = (a: CastEntry, b: CastEntry) => a.character.name.localeCompare(b.character.name);
  const cmp =
    sort === "az"
      ? name
      : sort === "first"
        ? (a: CastEntry, b: CastEntry) => (a.first?.order ?? Infinity) - (b.first?.order ?? Infinity) || name(a, b)
        : (a: CastEntry, b: CastEntry) =>
            (b.last?.order ?? -Infinity) - (a.last?.order ?? -Infinity) || b.sceneEpisodes.length - a.sceneEpisodes.length || name(a, b);
  return [...entries].sort(cmp);
}

export type Section = { tier: Tier | "companions"; items: CastEntry[]; list: boolean };
export type IndexView = {
  /** The six party members, most scenes first. */
  kin: CastEntry[];
  /** Companions named in the Kin heading ("with Meep and Fenrir"). */
  companionLine: CastEntry[];
  sections: Section[];
  shown: number;
};

/**
 * What the index shows for a tier, query, sort and view. Search covers every tier.
 * Companions get their own tiles when the Kin tier is picked or someone is searching;
 * "Met once" stays a list in grid view unless it is the tier picked.
 */
export function indexView(cast: Cast, opts: { tier: TierFilter; query: string; sort: CastSort; view: CastView }): IndexView {
  const { tier, query, sort, view } = opts;
  const hits = cast.entries.filter((e) => matchesCharacter(e.character, query));
  const want = (t: Tier) => tier === "all" || tier === t;
  const searching = !!query.trim();
  const kin = want("kin")
    ? hits.filter((e) => e.character.kind === "party").sort((a, b) => b.sceneEpisodes.length - a.sceneEpisodes.length || a.character.name.localeCompare(b.character.name))
    : [];
  const companions = cast.entries.filter((e) => e.tier === "kin" && e.character.kind !== "party");
  const sections: Section[] = [];
  const add = (t: Section["tier"], items: CastEntry[], list: boolean) => {
    if (items.length) sections.push({ tier: t, items: sortCast(items, sort), list });
  };
  if (want("kin") && (tier === "kin" || searching))
    add("companions", hits.filter((e) => e.tier === "kin" && e.character.kind !== "party"), view === "list");
  for (const t of ["recurring", "deity", "once"] as const)
    if (want(t)) add(t, hits.filter((e) => e.tier === t), t === "once" ? view === "list" || tier !== "once" : view === "list");
  return {
    kin,
    companionLine: companions,
    sections,
    shown: kin.length + sections.reduce((n, s) => n + s.items.length, 0),
  };
}

export function parseTier(v: string | null | undefined): TierFilter {
  return v === "kin" || v === "recurring" || v === "deity" || v === "once" ? v : "all";
}

// ── Profile ──────────────────────────────────────────────────────────────────
export type RelationshipLine = { character: Character; label: string; direction: "out" | "in" };

/** Their own relationships, then others' toward them that they don't already list ("To Amedia: love interest"). */
export function relationshipsBothWays(c: Character, all: readonly Character[]): RelationshipLine[] {
  const byId = new Map(all.map((x) => [x.id, x]));
  const out: RelationshipLine[] = c.relationships.flatMap((r) => {
    const other = byId.get(r.characterId);
    return other ? [{ character: other, label: r.label, direction: "out" as const }] : [];
  });
  const listed = new Set(out.map((r) => r.character.id));
  for (const other of all) {
    if (other.id === c.id || listed.has(other.id)) continue;
    const r = other.relationships.find((x) => x.characterId === c.id);
    if (r) {
      out.push({ character: other, label: `To ${shortName(other.name)}: ${lcFirst(r.label)}`, direction: "in" });
      listed.add(other.id);
    }
  }
  return out;
}

/** How this character stands to the signed-in player's character: "Dorian's sister." */
export function relationToMe(c: Character, me: Character | null | undefined): string | null {
  if (!me || me.id === c.id) return null;
  const mine = me.relationships.find((r) => r.characterId === c.id);
  if (mine)
    return ACT.test(mine.label) ? `To ${shortName(me.name)}: ${lcFirst(mine.label)}.` : `${shortName(me.name)}'s ${lcFirst(mine.label)}.`;
  const theirs = c.relationships.find((r) => r.characterId === me.id);
  if (theirs) return `To ${shortName(c.name)}, ${shortName(me.name)} is: ${lcFirst(theirs.label)}.`;
  return null;
}

/** The characters who share the most recorded scenes (events) with this one. */
export function mostScenesWith(id: string, data: Pick<CampaignData, "events" | "characters">, limit = 4): { character: Character; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of data.events)
    if (e.characterIds.includes(id)) for (const o of new Set(e.characterIds)) if (o !== id) counts.set(o, (counts.get(o) ?? 0) + 1);
  const byId = new Map(data.characters.map((c) => [c.id, c]));
  return [...counts]
    .flatMap(([o, count]) => (byId.has(o) ? [{ character: byId.get(o)!, count }] : []))
    .sort((a, b) => b.count - a.count || a.character.name.localeCompare(b.character.name))
    .slice(0, limit);
}

/** Threads and mysteries that list this character. */
export function threadsFor(id: string, lore: readonly Lore[]): Lore[] {
  return lore.filter((l) => isThread(l) && l.characterIds.includes(id));
}

export function eyebrowFor(e: Pick<CastEntry, "tier" | "character">): string {
  const k = e.character.kind;
  if (k === "party") return "The Kin";
  if (k === "deity") return "Deity";
  const t = e.tier === "kin" ? "Companion" : e.tier === "recurring" ? "Recurring" : "Met once";
  return k === "creature" ? `Creature · ${t}` : t;
}

/** "Last seen · session 52" or, sorted by first met, "Met in session 12". */
export function tileMeta(e: CastEntry, sort: CastSort): string {
  if (!e.first || !e.last) return "No recorded session";
  return sort === "first" ? `Met in session ${sessionNumber(e.first)}` : `Last seen · session ${sessionNumber(e.last)}`;
}

/** "Met at Hell · 21" */
export function metAt(e: CastEntry): string {
  if (!e.first) return "";
  const n = sessionNumber(e.first);
  return e.metPlace ? `Met at ${e.metPlace.name} · ${n}` : `Met in session ${n}`;
}

// ── Saved settings ───────────────────────────────────────────────────────────
export type CharacterPrefs = { sort: CastSort; view: CastView };

export const characterPrefsKey = (campaignId: string | null, userId: string | null) =>
  `unrooted-kin:characters:${campaignId ?? "none"}:${userId ?? "local"}`;

export function parseCharacterPrefs(raw: string | null): CharacterPrefs {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") v = parsed as Record<string, unknown>;
  } catch {
    // Corrupt: start fresh.
  }
  return {
    sort: v.sort === "az" || v.sort === "first" ? v.sort : "recent",
    view: v.view === "list" ? "list" : "grid",
  };
}
