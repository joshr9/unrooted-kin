// Journal logic: chapters, grouping, search, timeline highlighting, the my-character lens,
// previous/next, the party's location and route framing. Pure: no React, no storage.
import { resolveLocation } from "./history";
import type { CampaignData, CampaignEvent, Episode, Lore, NormPoint } from "./schema";
import { indexEpisodes } from "./timeline";

// ── Types ────────────────────────────────────────────────────────────────────
export type ChapterDef = { id: string; title: string; firstId: string; lastId: string; focus: string; editorial: true };

export type Session = {
  id: string;
  episode: Episode;
  /** "Session N": the episode's number in source order. */
  n: number;
  chapterId: string;
  /** Visited places in visit order, de-duplicated. */
  placeIds: string[];
  /** Places named on the session's events (sub-locations included). */
  eventPlaceIds: string[];
  /** Characters in a recorded key moment (event `characterIds`). */
  characterIds: string[];
  /** Lore on its events, plus lore with a beat dated to it. */
  loreIds: string[];
  events: CampaignEvent[];
  /** Full notes as plain text, for search. */
  plain: string;
};

export type ChapterInfo = { chapter: ChapterDef; sessions: Session[]; from: number; to: number };

export type Journal = {
  sessions: Session[];
  byId: Map<string, Session>;
  chapters: ChapterInfo[];
  latest: Session | undefined;
};

export type Sort = "newest" | "oldest";
export type Filters = { placeId?: string | null; characterId?: string | null };

type Data = Pick<CampaignData, "episodes" | "episodeTexts" | "visits" | "events" | "lore">;

// ── Building ─────────────────────────────────────────────────────────────────
export const sessionNumber = (e: Pick<Episode, "number" | "order">) => e.number ?? e.order;

/** Notes as plain text: escaped spaces, markdown emphasis and runs of blank lines removed. */
export function plainText(text: string): string {
  return text
    .replace(/\\\s*\n/g, "\n")
    .replace(/&#x20;|&#xA0;|&nbsp;/gi, " ")
    .replace(/\\([^\s])/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
}

const uniq = <T,>(xs: Iterable<T>) => [...new Set(xs)];

/**
 * Assign each episode (by order) to a chapter. A chapter starts at its first id and runs until
 * the next chapter starts; anything after the last start belongs to the last chapter.
 */
export function chapterStarts(chapters: readonly ChapterDef[], episodes: readonly Pick<Episode, "id" | "order">[]) {
  const order = new Map(episodes.map((e) => [e.id, e.order]));
  const starts: { chapter: ChapterDef; start: number }[] = [];
  let prevEnd = 0;
  for (const c of chapters) {
    // A deleted first episode: the chapter starts just after the previous one's last.
    const start = order.get(c.firstId) ?? prevEnd + 0.5;
    starts.push({ chapter: c, start });
    prevEnd = order.get(c.lastId) ?? start;
  }
  return starts;
}

export function chapterOf(starts: ReturnType<typeof chapterStarts>, order: number): ChapterDef | undefined {
  let found = starts[0]?.chapter;
  for (const s of starts) if (s.start <= order) found = s.chapter;
  return found;
}

export function buildJournal(data: Data, chapters: readonly ChapterDef[]): Journal {
  const eps = [...data.episodes].sort((a, b) => a.order - b.order);
  const starts = chapterStarts(chapters, eps);
  const texts = new Map(data.episodeTexts.map((t) => [t.episodeId, t.text]));
  const visitsBy = new Map<string, typeof data.visits>();
  for (const v of data.visits) visitsBy.set(v.episodeId, [...(visitsBy.get(v.episodeId) ?? []), v]);
  const eventsBy = new Map<string, CampaignEvent[]>();
  for (const e of data.events) eventsBy.set(e.episodeId, [...(eventsBy.get(e.episodeId) ?? []), e]);
  const loreBeats = new Map<string, Set<string>>();
  for (const l of data.lore)
    for (const f of l.facts) if (f.episodeId) loreBeats.set(f.episodeId, (loreBeats.get(f.episodeId) ?? new Set()).add(l.id));

  const sessions: Session[] = eps.map((ep) => {
    const visits = [...(visitsBy.get(ep.id) ?? [])].sort((a, b) => a.sequence - b.sequence);
    const events = [...(eventsBy.get(ep.id) ?? [])].sort((a, b) => a.sequence - b.sequence);
    return {
      id: ep.id,
      episode: ep,
      n: sessionNumber(ep),
      chapterId: chapterOf(starts, ep.order)?.id ?? "",
      placeIds: uniq(visits.map((v) => v.locationId)),
      eventPlaceIds: uniq(events.flatMap((e) => (e.locationId ? [e.locationId] : []))),
      characterIds: uniq(events.flatMap((e) => e.characterIds)),
      loreIds: uniq([...events.flatMap((e) => e.loreIds), ...(loreBeats.get(ep.id) ?? [])]),
      events,
      plain: plainText(texts.get(ep.id) ?? ""),
    };
  });
  const infos: ChapterInfo[] = chapters
    .map((chapter) => {
      const ss = sessions.filter((s) => s.chapterId === chapter.id);
      return { chapter, sessions: ss, from: ss[0]?.n ?? 0, to: ss[ss.length - 1]?.n ?? 0 };
    })
    .filter((c) => c.sessions.length > 0);
  return { sessions, byId: new Map(sessions.map((s) => [s.id, s])), chapters: infos, latest: sessions[sessions.length - 1] };
}

// ── Facts about one session ──────────────────────────────────────────────────
/** "EPISODE 19" on session 18: the heading as written, when it isn't "Episode N". */
export function headingNote(e: Pick<Episode, "label" | "number" | "order">): string | null {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return norm(e.label) === norm(`Episode ${sessionNumber(e)}`) ? null : e.label;
}

/** Open review questions that name this episode. */
export function dataNotes(questions: CampaignData["importQuestions"], episodeId: string) {
  return questions.filter((q) => q.status === "open" && q.relatedIds.includes(episodeId));
}

/** Previous and next in campaign order, whatever the list's sort. */
export function prevNext(j: Journal, id: string) {
  const i = j.sessions.findIndex((s) => s.id === id);
  return { prev: i > 0 ? j.sessions[i - 1] : undefined, next: i >= 0 ? j.sessions[i + 1] : undefined };
}

/** Where the party is now: the last stop (highest sequence) of the latest episode. */
export function partyLocation(data: Pick<CampaignData, "episodes" | "visits">): string | null {
  const latest = [...data.episodes].sort((a, b) => b.order - a.order)[0];
  if (!latest) return null;
  const last = data.visits.filter((v) => v.episodeId === latest.id).sort((a, b) => b.sequence - a.sequence)[0];
  return last?.locationId ?? null;
}

// ── Filters and the lens ─────────────────────────────────────────────────────
export function matchesFilters(s: Session, f: Filters): boolean {
  if (f.placeId && !s.placeIds.includes(f.placeId) && !s.eventPlaceIds.includes(f.placeId)) return false;
  if (f.characterId && !s.characterIds.includes(f.characterId)) return false;
  return true;
}

export const isFiltering = (f: Filters) => !!(f.placeId || f.characterId);

/** Sessions where the character is in a recorded key moment. */
export function lensSessions(j: Journal, characterId: string | null | undefined): Set<string> {
  if (!characterId) return new Set();
  return new Set(j.sessions.filter((s) => s.characterIds.includes(characterId)).map((s) => s.id));
}

export const eventInvolves = (e: Pick<CampaignEvent, "characterIds">, characterId: string | null | undefined) =>
  !!characterId && e.characterIds.includes(characterId);

// ── Grouping ─────────────────────────────────────────────────────────────────
const ordered = <T,>(xs: T[], sort: Sort) => (sort === "newest" ? [...xs].reverse() : xs);

export type ChapterGroup = { chapter: ChapterDef; all: Session[]; rows: Session[]; from: number; to: number; current: boolean };

/** Chapters, newest first by default. With filters, empty chapters drop out. */
export function groupByChapter(j: Journal, sort: Sort, f: Filters = {}): ChapterGroup[] {
  const filtering = isFiltering(f);
  return ordered(j.chapters, sort)
    .map((c) => ({
      chapter: c.chapter,
      all: c.sessions,
      rows: ordered(c.sessions.filter((s) => matchesFilters(s, f)), sort),
      from: c.from,
      to: c.to,
      current: c.chapter.id === j.latest?.chapterId,
    }))
    .filter((g) => !filtering || g.rows.length > 0);
}

export type LocationGroup = { locationId: string; all: Session[]; rows: Session[]; first: number; last: number; current: boolean };

/** One group per visited place, most recent visit first. A session appears under every place it visits. */
export function groupByLocation(j: Journal, sort: Sort, f: Filters = {}, current: string | null = null) {
  const by = new Map<string, Session[]>();
  let appearances = 0;
  for (const s of j.sessions)
    for (const id of s.placeIds) {
      by.set(id, [...(by.get(id) ?? []), s]);
      appearances++;
    }
  const groups: LocationGroup[] = [];
  for (const [locationId, all] of by) {
    if (f.placeId && f.placeId !== locationId) continue;
    const rows = ordered(all.filter((s) => matchesFilters(s, f)), sort);
    if (!rows.length) continue;
    groups.push({ locationId, all, rows, first: all[0]!.n, last: all[all.length - 1]!.n, current: locationId === current });
  }
  groups.sort((a, b) => (sort === "newest" ? b.last - a.last || b.first - a.first : a.first - b.first || a.last - b.last));
  return { groups, sessions: j.sessions.length, appearances };
}

export type ThreadBeat = { id: string; text: string; certainty: Lore["facts"][number]["certainty"]; session: Session };
export type ThreadGroup = { lore: Lore; beats: ThreadBeat[]; first: number; last: number; sessionIds: Set<string> };

export const isThread = (l: Pick<Lore, "kind">) => l.kind === "thread" || l.kind === "mystery";

/** Every thread and mystery with its dated beats, latest activity first. */
export function groupThreads(j: Journal, lore: readonly Lore[], sort: Sort): ThreadGroup[] {
  const out = lore.filter(isThread).map((l) => {
    const beats = l.facts
      .flatMap((f) => {
        const session = f.episodeId ? j.byId.get(f.episodeId) : undefined;
        return session ? [{ id: f.id, text: f.text, certainty: f.certainty, session }] : [];
      })
      .sort((a, b) => a.session.episode.order - b.session.episode.order);
    return {
      lore: l,
      beats: ordered(beats, sort),
      first: beats[0]?.session.n ?? 0,
      last: beats[beats.length - 1]?.session.n ?? 0,
      sessionIds: new Set(beats.map((b) => b.session.id)),
    };
  });
  return out.sort((a, b) => (sort === "newest" ? b.last - a.last : a.first - b.first) || a.lore.title.localeCompare(b.lore.title));
}

// ── Search ───────────────────────────────────────────────────────────────────
/** Lower-case and strip accents, one character at a time so indexes still line up. */
export function fold(s: string): string {
  let out = "";
  for (const ch of s) {
    const f = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
    // Keep one UTF-16 unit per unit (astral characters pass through unchanged).
    out += ch.length === 1 ? (f[0] ?? ch) : ch;
  }
  return out;
}

type Named = { name?: string; title?: string; aliases: string[] };

/**
 * The words to look for: the query itself plus, when it is a known name or alias of a
 * character, place or lore entry, every other name for it (Ashe → Ash).
 */
export function searchTerms(query: string, entities: readonly Named[]): string[] {
  const q = fold(query.trim());
  if (!q) return [];
  const terms = new Set([q]);
  for (const e of entities) {
    const names = [e.name ?? e.title ?? "", ...e.aliases].filter(Boolean);
    if (names.some((n) => fold(n) === q)) for (const n of names) terms.add(fold(n));
  }
  // Longest first, so "the forgotten tomb" wins over "tomb" in an excerpt.
  return [...terms].sort((a, b) => b.length - a.length);
}

export type Excerpt = { before: string; hit: string; after: string; field: "title" | "summary" | "notes" };
export type SearchResult = { session: Session; excerpt: Excerpt; mentions: number };

/** Next match that starts a word ("ash" finds "Ash" and "Ashen", not "washed"). */
function indexAtWord(f: string, t: string, from = 0): number {
  for (let i = f.indexOf(t, from); i >= 0; i = f.indexOf(t, i + 1)) if (i === 0 || !/[\p{L}\p{N}]/u.test(f[i - 1]!)) return i;
  return -1;
}

function firstHit(text: string, terms: readonly string[]) {
  const f = fold(text);
  let best: { at: number; len: number } | null = null;
  for (const t of terms) {
    const at = indexAtWord(f, t);
    if (at >= 0 && (!best || at < best.at)) best = { at, len: t.length };
  }
  return best;
}

export function countMentions(text: string, terms: readonly string[]): number {
  const f = fold(text);
  // Count non-overlapping hits; longer terms first so "ashe" isn't counted twice as "ash".
  const taken: [number, number][] = [];
  for (const t of terms) {
    for (let i = indexAtWord(f, t); i >= 0; i = indexAtWord(f, t, i + t.length)) {
      if (!taken.some(([a, b]) => i < b && i + t.length > a)) taken.push([i, i + t.length]);
    }
  }
  return taken.length;
}

/** A short passage around the first match: title, then summary, then the notes. */
export function excerptFor(s: Session, terms: readonly string[], before = 70, after = 110): Excerpt | null {
  const fields: [Excerpt["field"], string][] = [
    ["title", s.episode.title],
    ["summary", s.episode.summary],
    ["notes", s.plain],
  ];
  for (const [field, raw] of fields) {
    const text = raw.replace(/\s+/g, " ");
    const hit = firstHit(text, terms);
    if (!hit) continue;
    const a = Math.max(0, hit.at - before);
    const b = Math.min(text.length, hit.at + hit.len + after);
    return {
      field,
      before: (a > 0 ? "…" : "") + text.slice(a, hit.at),
      hit: text.slice(hit.at, hit.at + hit.len),
      after: text.slice(hit.at + hit.len, b) + (b < text.length ? "…" : ""),
    };
  }
  return null;
}

/** Flat results across titles, summaries and full notes, in list order. */
export function searchSessions(j: Journal, terms: readonly string[], sort: Sort, f: Filters = {}): SearchResult[] {
  if (!terms.length) return [];
  return ordered(j.sessions, sort).flatMap((session) => {
    if (!matchesFilters(session, f)) return [];
    const excerpt = excerptFor(session, terms);
    return excerpt ? [{ session, excerpt, mentions: countMentions(session.plain, terms) }] : [];
  });
}

// ── Timeline ─────────────────────────────────────────────────────────────────
export type Highlight = {
  mode: "search" | "character" | "thread" | "lens" | "none";
  ids: Set<string> | null;
  hint: string;
  /** Whose colour lights the timeline (character filter or my-character lens). */
  toneCharacterId: string | null;
};

/**
 * What the timeline lights, in priority order: search/filters → focused thread → my-character lens.
 * Filtering by a character (without a text search) lights the timeline in that character's colour.
 */
export function timelineHighlight(
  j: Journal,
  o: {
    narrowing: Set<string> | null;
    /** Set when the narrowing comes only from filters and one of them is a character. */
    character?: { id: string; name: string; placeName?: string | null } | null;
    thread?: { title: string; beats: number; sessionIds: Set<string> } | null;
    lens?: { id: string; name: string; sessionIds: Set<string> } | null;
  },
): Highlight {
  const total = j.sessions.length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (o.narrowing && o.character) {
    const n = o.narrowing.size;
    return {
      mode: "character",
      ids: o.narrowing,
      toneCharacterId: o.character.id,
      hint: o.character.placeName
        ? `${o.character.name} at ${o.character.placeName}: ${n} of ${total} sessions`
        : `${o.character.name} is in the recorded key moments of ${n} of ${total} sessions`,
    };
  }
  if (o.narrowing)
    return { mode: "search", ids: o.narrowing, toneCharacterId: null, hint: `${o.narrowing.size} of ${total} sessions ${o.narrowing.size === 1 ? "matches" : "match"}` };
  if (o.thread)
    return {
      mode: "thread",
      ids: o.thread.sessionIds,
      toneCharacterId: null,
      hint: `${o.thread.title}: ${plural(o.thread.beats, "beat")} across ${plural(o.thread.sessionIds.size, "session")}`,
    };
  if (o.lens)
    return {
      mode: "lens",
      ids: o.lens.sessionIds,
      toneCharacterId: o.lens.id,
      hint: `${o.lens.name} is in the recorded key moments of ${o.lens.sessionIds.size} of ${total} sessions`,
    };
  return { mode: "none", ids: null, toneCharacterId: null, hint: "Click any mark to open that session · the outlined mark is the latest" };
}

/** "tone": lit in a character's colour; "hit": lit in gold. */
export type TickState = "default" | "selected" | "hit" | "tone" | "dim";

export function tickState(id: string, selectedId: string | undefined, h: Highlight): TickState {
  if (id === selectedId) return "selected";
  if (!h.ids) return "default";
  if (!h.ids.has(id)) return "dim";
  return h.toneCharacterId ? "tone" : "hit";
}

// ── Map framing ──────────────────────────────────────────────────────────────
/** Height ÷ width of the atlas image (1448×1086). */
export const ATLAS_RATIO = 1086 / 1448;

/** Positions of places as the notes had them at that session (Skyrend moves when it falls). */
export function positionsAsOf(data: Pick<CampaignData, "episodes" | "locations" | "locationChanges">, order: number) {
  const index = indexEpisodes(data.episodes);
  const byId = new Map(data.locations.map((l) => [l.id, l]));
  const cache = new Map<string, NormPoint | null>();
  return (id: string): NormPoint | null => {
    if (cache.has(id)) return cache.get(id)!;
    const loc = byId.get(id);
    const p = loc ? resolveLocation(loc, data.locationChanges, { mode: "through", order }, index, (x) => byId.get(x)).position : null;
    cache.set(id, p);
    return p;
  };
}

/**
 * Background position for a crop of the atlas at zoom `z` (background-size z×100% width)
 * centred on `pos`, in a box of the given width÷height. Clamped to the image edges.
 */
export function cropPosition(pos: NormPoint | null | undefined, z: number, aspect: number, ratio = ATLAS_RATIO): string {
  if (!pos) return "50% 50%";
  const r = (z * ratio) * aspect;
  const cx = z === 1 ? 50 : Math.max(0, Math.min(100, ((pos.x * z - 0.5) / (z - 1)) * 100));
  const cy = r === 1 ? 50 : Math.max(0, Math.min(100, ((pos.y * r - 0.5) / (r - 1)) * 100));
  return `${cx.toFixed(1)}% ${cy.toFixed(1)}%`;
}

export type Frame = {
  zoom: number;
  backgroundSize: string;
  backgroundPosition: string;
  /** Where a point lands in the frame, in % of its width and height. */
  at: (p: NormPoint) => { left: number; top: number };
  inView: (a: { left: number; top: number }) => boolean;
};

/** Frame a set of points in a box of the given width÷height; zoom clamped 1.3–3.4. */
export function frameRoute(points: readonly NormPoint[], aspect: number, ratio = ATLAS_RATIO): Frame {
  const pts = points.length ? points : [{ x: 0.5, y: 0.5 }];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const sx = Math.max(...xs) - Math.min(...xs);
  const sy = Math.max(...ys) - Math.min(...ys);
  const k = ratio * aspect; // image height in frame heights, at zoom 1
  const zoom = Math.max(1.3, Math.min(3.4, 0.7 / Math.max(sx, 0.01), 0.7 / (k * Math.max(sy, 0.01))));
  const r = k * zoom;
  const ox = Math.max(0, Math.min(zoom - 1, cx * zoom - 0.5));
  const oy = Math.max(0, Math.min(r - 1, cy * r - 0.5));
  return {
    zoom,
    backgroundSize: `${(zoom * 100).toFixed(1)}% auto`,
    backgroundPosition: `${((ox / (zoom - 1)) * 100).toFixed(1)}% ${(r > 1 ? (oy / (r - 1)) * 100 : 50).toFixed(1)}%`,
    at: (p) => ({ left: (p.x * zoom - ox) * 100, top: (p.y * r - oy) * 100 }),
    inView: (a) => a.left > 2 && a.left < 98 && a.top > 4 && a.top < 96,
  };
}

/** A session's route: its places with a map position, numbered in visit order, and how many have none. */
export function sessionRoute(s: Pick<Session, "placeIds">, positionOf: (id: string) => NormPoint | null) {
  const mapped = s.placeIds.flatMap((id) => {
    const pos = positionOf(id);
    return pos ? [{ id, pos }] : [];
  });
  return { mapped: mapped.map((m, i) => ({ ...m, i: i + 1 })), unmapped: s.placeIds.length - mapped.length };
}

export function routeCaption(mapped: number, unmapped: number, partyShown: boolean, chapterTitle: string): string {
  if (!mapped)
    return unmapped
      ? `${unmapped} place${unmapped === 1 ? " in this session isn’t" : "s in this session aren’t"} on the map yet; showing ${chapterTitle}.`
      : `No place recorded for this session; showing ${chapterTitle}.`;
  let s = "Route in the order the notes describe it";
  if (unmapped) s += ` · ${unmapped} place${unmapped === 1 ? " isn’t" : "s aren’t"} on the map yet`;
  if (partyShown) s += " · ◆ where the party is now";
  return s;
}

// ── Saved settings ───────────────────────────────────────────────────────────
export type Grouping = "chapters" | "locations" | "threads";
export type JournalPrefs = { group: Grouping; sort: Sort; open: string[] | null; lens: boolean; sel: string | null };

export const DEFAULT_PREFS: JournalPrefs = { group: "chapters", sort: "newest", open: null, lens: false, sel: null };

export const prefsKey = (campaignId: string | null, userId: string | null) =>
  `unrooted-kin:journal:${campaignId ?? "none"}:${userId ?? "local"}`;

/** Read saved settings, ignoring anything malformed. */
export function parsePrefs(raw: string | null): JournalPrefs {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") v = parsed as Record<string, unknown>;
  } catch {
    // Corrupt: start fresh.
  }
  return {
    group: v.group === "locations" || v.group === "threads" ? v.group : "chapters",
    sort: v.sort === "oldest" ? "oldest" : "newest",
    open: Array.isArray(v.open) ? v.open.filter((x): x is string => typeof x === "string") : null,
    lens: v.lens === true,
    sel: typeof v.sel === "string" ? v.sel : null,
  };
}
