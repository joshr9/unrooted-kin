// Lore board logic: every entry is a lane on one shared campaign timeline, session 1 → N.
// Axis maths (N, chapters, zoom), beats vs mentions, first/last and "active lately", faction
// members, search over beat text, the my-character lens, ordering and the sentences built from
// live counts. Pure: no React, no storage. Nothing here assumes the campaign's length.
import { chapterOf, chapterStarts, fold, sessionNumber, type ChapterDef } from "./journal";
import type { CampaignEvent, Certainty, Character, Episode, Fact, Lore } from "./schema";

// ── Groups ───────────────────────────────────────────────────────────────────
export type LoreGroupKey = "thread" | "mystery" | "faction" | "item" | "other";
export type LoreGroupDef = { key: LoreGroupKey; title: string; note: string };

/** Board order. "other" (gods, place-lore) only shows when such entries exist. */
export const LORE_GROUPS: LoreGroupDef[] = [
  { key: "thread", title: "Threads", note: "the stories we keep following" },
  { key: "mystery", title: "Mysteries", note: "questions the Kin keep asking" },
  { key: "faction", title: "Factions", note: "who stands with whom" },
  { key: "item", title: "Artifacts & finds", note: "things found, carried and lost" },
  { key: "other", title: "Other lore", note: "gods, powers and the lore of places" },
];

export function loreGroup(kind: Lore["kind"]): LoreGroupKey {
  if (kind === "thread" || kind === "mystery" || kind === "faction") return kind;
  if (kind === "artifact" || kind === "discovery") return "item";
  return "other";
}

export type KindFilter = LoreGroupKey | "all";
export function parseKindFilter(v: string | null | undefined): KindFilter {
  return LORE_GROUPS.some((g) => g.key === v) ? (v as LoreGroupKey) : "all";
}

export const KIND_EYEBROW: Record<Lore["kind"], string> = {
  thread: "Story thread",
  mystery: "Mystery",
  faction: "Faction",
  artifact: "Artifact",
  discovery: "Discovery",
  deity: "God or power",
  "place-lore": "Lore of a place",
};

// ── Axis ─────────────────────────────────────────────────────────────────────
export type AxisSession = { id: string; n: number; title: string; chapterId: string };
export type AxisChapter = { id: string; title: string; from: number; to: number };
export type Axis = {
  /** The highest session number: the campaign's length as the data says it. */
  n: number;
  sessions: AxisSession[];
  byId: Map<string, AxisSession>;
  byN: Map<number, AxisSession>;
  /** Chapters with at least one session; the last stretches to include new sessions. */
  chapters: AxisChapter[];
  latest: AxisSession | undefined;
};

export function buildAxis(
  episodes: readonly Pick<Episode, "id" | "order" | "number" | "title">[],
  chapters: readonly ChapterDef[],
): Axis {
  const eps = [...episodes].sort((a, b) => a.order - b.order);
  const starts = chapterStarts(chapters, eps);
  const sessions: AxisSession[] = eps.map((e) => ({
    id: e.id,
    n: sessionNumber(e),
    title: e.title,
    chapterId: chapterOf(starts, e.order)?.id ?? "",
  }));
  const infos: AxisChapter[] = [];
  for (const c of chapters) {
    const ns = sessions.filter((s) => s.chapterId === c.id).map((s) => s.n);
    if (ns.length) infos.push({ id: c.id, title: c.title, from: Math.min(...ns), to: Math.max(...ns) });
  }
  const n = sessions.reduce((m, s) => Math.max(m, s.n), 0);
  return {
    n,
    sessions,
    byId: new Map(sessions.map((s) => [s.id, s])),
    byN: new Map(sessions.map((s) => [s.n, s])),
    chapters: infos,
    latest: sessions.find((s) => s.n === n),
  };
}

/** The visible stretch of sessions, half a session of padding either side. */
export type Domain = { lo: number; hi: number; chapter: AxisChapter | null };

export function axisDomain(axis: Axis, zoomChapterId?: string | null): Domain {
  const chapter = (zoomChapterId && axis.chapters.find((c) => c.id === zoomChapterId)) || null;
  if (chapter) return { lo: chapter.from - 0.5, hi: chapter.to + 0.5, chapter };
  return { lo: 0.5, hi: Math.max(1, axis.n) + 0.5, chapter: null };
}

/** Position of session n along the domain, 0–100. */
export const pct = (n: number, d: Domain) => ((n - d.lo) / (d.hi - d.lo)) * 100;
export const inDomain = (n: number, d: Domain) => n > d.lo && n < d.hi;

/** Session under a pointer at fraction f (0–1) across the track, or null outside it. */
export function sessionAt(f: number, d: Domain): number | null {
  if (!(f >= 0 && f <= 1)) return null;
  const n = Math.round(d.lo + f * (d.hi - d.lo));
  return Math.min(Math.floor(d.hi), Math.max(Math.ceil(d.lo), n));
}

/** Chapter boundaries inside the domain (where gridlines go). */
export function gridlines(axis: Axis, d: Domain): number[] {
  return axis.chapters.slice(1).map((c) => c.from - 0.5).filter((x) => x > d.lo && x < d.hi);
}

/** Chapters overlapping the domain, clipped to it, as left/width percentages. */
export function chapterSegments(axis: Axis, d: Domain) {
  return axis.chapters
    .filter((c) => c.to >= d.lo && c.from <= d.hi)
    .map((c) => {
      const a = Math.max(d.lo, c.from - 0.5);
      const b = Math.min(d.hi, c.to + 0.5);
      return { chapter: c, left: pct(a, d), width: pct(b, d) - pct(a, d) };
    });
}

/** Tooltips near the right edge open to the left, so they never push the page sideways. */
export const tipSide = (p: number): "left" | "right" => (p > 60 ? "right" : "left");

// ── One entry's timeline ─────────────────────────────────────────────────────
export type LoreBeat = { fact: Fact; session: AxisSession };
export type LoreMention = AxisSession & { events: string[] };
export type LoreTimeline = {
  /** Facts with a known session, in campaign order. */
  beats: LoreBeat[];
  /** Facts without a session (or whose session was deleted). */
  undated: Fact[];
  /** Sessions whose events list the entry but that hold none of its beats, with those events' titles. */
  mentions: LoreMention[];
  /** Beats' and mentions' sessions together, in order. */
  sessions: AxisSession[];
  first: number | null;
  last: number | null;
};

/** Which sessions' events tag each lore entry: loreId → episode id → those events' titles, in session order. */
export function mentionIndex(
  events: readonly Pick<CampaignEvent, "episodeId" | "loreIds" | "title" | "sequence">[],
): Map<string, Map<string, string[]>> {
  const m = new Map<string, Map<string, string[]>>();
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  for (const e of ordered)
    for (const id of e.loreIds) {
      const bySession = m.get(id) ?? new Map<string, string[]>();
      bySession.set(e.episodeId, [...(bySession.get(e.episodeId) ?? []), e.title]);
      m.set(id, bySession);
    }
  return m;
}

/** Tooltip text for a mention: what happened with the entry that session, if any event says. */
export function mentionTip(m: Pick<LoreMention, "events">): string {
  return m.events.length ? m.events.join(" · ") : "Comes up in this session.";
}

export function loreTimeline(entry: Pick<Lore, "id" | "facts">, axis: Axis, mentions: Map<string, Map<string, string[]>>): LoreTimeline {
  const beats: LoreBeat[] = [];
  const undated: Fact[] = [];
  for (const f of entry.facts) {
    const s = f.episodeId ? axis.byId.get(f.episodeId) : undefined;
    if (s) beats.push({ fact: f, session: s });
    else undated.push(f);
  }
  beats.sort((a, b) => a.session.n - b.session.n);
  const beatIds = new Set(beats.map((b) => b.session.id));
  const ment = [...(mentions.get(entry.id) ?? new Map<string, string[]>())]
    .filter(([id]) => !beatIds.has(id))
    .flatMap(([id, events]): LoreMention[] => {
      const s = axis.byId.get(id);
      return s ? [{ ...s, events }] : [];
    })
    .sort((a, b) => a.n - b.n);
  const seen = new Map<string, AxisSession>();
  for (const s of [...beats.map((b) => b.session), ...ment]) seen.set(s.id, s);
  const sessions = [...seen.values()].sort((a, b) => a.n - b.n);
  return {
    beats,
    undated,
    mentions: ment,
    sessions,
    first: sessions[0]?.n ?? null,
    last: sessions[sessions.length - 1]?.n ?? null,
  };
}

/** The entry's latest session falls in the newest chapter. */
export function activeLately(t: Pick<LoreTimeline, "last">, axis: Axis): boolean {
  const newest = axis.chapters[axis.chapters.length - 1];
  return t.last != null && !!newest && t.last >= newest.from;
}

/** Overlaps the zoomed chapter (or anything, when not zoomed). */
export function inZoom(t: Pick<LoreTimeline, "first" | "last">, d: Domain): boolean {
  if (!d.chapter) return true;
  return t.first != null && t.last != null && t.last >= d.chapter.from && t.first <= d.chapter.to;
}

// ── People ───────────────────────────────────────────────────────────────────
/** Characters affiliated with the entry plus those it names; the Kin first, then by name. */
export function loreMembers(entry: Pick<Lore, "id" | "characterIds">, characters: readonly Character[]): Character[] {
  const named = new Set(entry.characterIds);
  return characters
    .filter((c) => named.has(c.id) || c.affiliations.includes(entry.id))
    .sort((a, b) => Number(b.kind === "party") - Number(a.kind === "party") || a.name.localeCompare(b.name));
}

/** Characters in the events tagged with each lore entry: loreId → character ids. */
export function eventPeopleIndex(events: readonly Pick<CampaignEvent, "characterIds" | "loreIds">[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const e of events)
    for (const id of e.loreIds) {
      const s = m.get(id) ?? new Set<string>();
      for (const c of e.characterIds) s.add(c);
      m.set(id, s);
    }
  return m;
}

/** Is my character part of this entry: named on it, a member, in one of its beats or tagged events? */
export function involves(
  entry: Pick<Lore, "id" | "characterIds" | "facts">,
  characterId: string | null | undefined,
  members: readonly Pick<Character, "id">[],
  eventPeople: Map<string, Set<string>>,
): boolean {
  if (!characterId) return false;
  return (
    entry.characterIds.includes(characterId) ||
    members.some((c) => c.id === characterId) ||
    entry.facts.some((f) => f.characterIds.includes(characterId)) ||
    !!eventPeople.get(entry.id)?.has(characterId)
  );
}

// ── Search ───────────────────────────────────────────────────────────────────
export type LoreMatch = {
  /** The entry should show. */
  shown: boolean;
  /** Title, alias or summary matched (so its beats don't fade). */
  entryHit: boolean;
  /** Beats whose text matched (gold ring). */
  beatIds: Set<string>;
};

export function searchLore(entry: Pick<Lore, "title" | "aliases" | "summary" | "facts">, query: string): LoreMatch {
  const q = fold(query.trim());
  if (!q) return { shown: true, entryHit: false, beatIds: new Set() };
  const entryHit = [entry.title, entry.summary, ...entry.aliases].some((s) => fold(s).includes(q));
  const beatIds = new Set(entry.facts.filter((f) => fold(f.text).includes(q)).map((f) => f.id));
  return { shown: entryHit || beatIds.size > 0, entryHit, beatIds };
}

// ── Ordering ─────────────────────────────────────────────────────────────────
export type LoreOrder = "latest" | "campaign";

/** Latest activity: newest last session first. Campaign order: earliest first session first. Undated last. */
export function sortLanes<T extends { entry: Pick<Lore, "title">; timeline: Pick<LoreTimeline, "first" | "last"> }>(
  lanes: readonly T[],
  order: LoreOrder,
): T[] {
  const byTitle = (a: T, b: T) => a.entry.title.localeCompare(b.entry.title);
  return [...lanes].sort((a, b) => {
    if (order === "campaign") return (a.timeline.first ?? Infinity) - (b.timeline.first ?? Infinity) || byTitle(a, b);
    return (b.timeline.last ?? -Infinity) - (a.timeline.last ?? -Infinity) || byTitle(a, b);
  });
}

// ── Sentences ────────────────────────────────────────────────────────────────
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
export const countWord = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many: string) => `${countWord(n)} ${n === 1 ? one : many}`;

export type GroupCounts = Record<LoreGroupKey, number>;
export function groupCounts(lore: readonly Pick<Lore, "kind">[]): GroupCounts {
  const c: GroupCounts = { thread: 0, mystery: 0, faction: 0, item: 0, other: 0 };
  for (const l of lore) c[loreGroup(l.kind)]++;
  return c;
}

/** "Six threads we follow, five mysteries, twelve factions and fourteen artifacts and finds, all on one timeline. …" */
export function introLine(c: GroupCounts): string {
  const parts = [
    `${plural(c.thread, "thread", "threads")} we follow`,
    plural(c.mystery, "mystery", "mysteries"),
    plural(c.faction, "faction", "factions"),
    plural(c.item, "artifact or find", "artifacts and finds"),
  ];
  if (c.other) parts.push(plural(c.other, "other entry", "other entries"));
  const list = `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${cap(list)}, all on one timeline. Click a chapter to zoom in.`;
}

export function spanLabel(t: Pick<LoreTimeline, "first" | "last">): string {
  if (t.first == null || t.last == null) return "No session yet";
  return t.first === t.last ? `Session ${t.first}` : `Sessions ${t.first}–${t.last}`;
}

/** The lane's meta line: "14 beats · Sessions 10–54", "12 members · Sessions 4–41", "Sessions 41–51". */
export function laneMeta(group: LoreGroupKey, t: LoreTimeline, memberCount: number): string {
  const span = spanLabel(t);
  if (group === "faction") return `${memberCount ? `${memberCount} ${memberCount === 1 ? "member" : "members"}` : "No members recorded"} · ${span}`;
  const n = t.beats.length;
  if (n && (group === "thread" || group === "mystery" || group === "other"))
    return `${n} ${group === "mystery" ? (n === 1 ? "clue" : "clues") : n === 1 ? "beat" : "beats"} · ${span}`;
  return t.first == null ? "Not tagged in any session yet" : span;
}

/** The entry page's meta sentence, by kind. */
export function entryMeta(kind: Lore["kind"], t: LoreTimeline, memberCount: number): string {
  const n = t.beats.length;
  if (t.first == null || t.last == null) {
    const u = t.undated.length;
    return u ? `${u} ${u === 1 ? "beat" : "beats"}, none tied to a session yet` : "Not yet tied to a session.";
  }
  const { first, last } = t;
  switch (kind) {
    case "thread":
      return `${first === last ? `Followed in session ${first}` : `Followed from session ${first} to ${last}`} · ${n} ${n === 1 ? "beat" : "beats"}`;
    case "mystery":
      return `Raised in session ${first}${last > first ? ` · latest clue in session ${last}` : ""} · ${n} ${n === 1 ? "clue" : "clues"}`;
    case "faction":
      return `${first === last ? `In session ${first}` : `Active from session ${first} to ${last}`} · ${memberCount} known ${memberCount === 1 ? "member" : "members"}`;
    default:
      return first === last ? `Appears in session ${first}` : `First appears in session ${first} · last in ${last}`;
  }
}

/** Beat tooltip / aria wording. */
export const CERTAINTY_LABEL: Record<Certainty, string> = { fact: "Fact", rumor: "Rumor", theory: "Theory", vision: "Vision" };

export function beatLabel(b: LoreBeat): string {
  return `Session ${b.session.n}, ${b.fact.certainty}: ${b.fact.text}`;
}

/** The legend row's right end: the hovered session wins, then search, then the lens. */
export function statusLine(o: {
  hover: AxisSession | null;
  query: string;
  shown: number;
  lens: { name: string; count: number } | null;
}): { text: string; tone: "guide" | "lens" | "plain" } | null {
  if (o.hover) return { text: `Session ${o.hover.n} · ${o.hover.title}`, tone: "guide" };
  if (o.query.trim())
    return { text: `${o.shown} ${o.shown === 1 ? "entry matches" : "entries match"}, including the text of every beat`, tone: "plain" };
  if (o.lens) return { text: `${o.lens.name} is part of ${o.lens.count} ${o.lens.count === 1 ? "entry" : "entries"}`, tone: "lens" };
  return null;
}

// ── Back trail between connected entries ─────────────────────────────────────
/** Opening `to` from entry `from`: push `from`; if `to` is already on the trail, cut back to it. */
export function pushTrail(trail: readonly string[], from: string, to: string): string[] {
  const i = trail.indexOf(to);
  if (i >= 0) return trail.slice(0, i);
  return from === to ? [...trail] : [...trail, from];
}

export function parseTrail(state: unknown): string[] {
  const t = (state as { trail?: unknown } | null)?.trail;
  return Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : [];
}

// ── Per-user preferences ─────────────────────────────────────────────────────
export type LorePrefs = { lens: boolean; order: LoreOrder; hidden: LoreGroupKey[]; last: string | null };
export const DEFAULT_LORE_PREFS: LorePrefs = { lens: false, order: "latest", hidden: [], last: null };

export const lorePrefsKey = (campaignId: string | null, userId: string | null) =>
  `unrooted-kin:lore:${campaignId ?? "demo"}:${userId ?? "anon"}`;

export function parseLorePrefs(raw: string | null): LorePrefs {
  try {
    const p = JSON.parse(raw ?? "null") as Partial<LorePrefs> | null;
    if (!p || typeof p !== "object") return { ...DEFAULT_LORE_PREFS };
    return {
      lens: p.lens === true,
      order: p.order === "campaign" ? "campaign" : "latest",
      hidden: Array.isArray(p.hidden) ? p.hidden.filter((k): k is LoreGroupKey => LORE_GROUPS.some((g) => g.key === k)) : [],
      last: typeof p.last === "string" ? p.last : null,
    };
  } catch {
    return { ...DEFAULT_LORE_PREFS };
  }
}
