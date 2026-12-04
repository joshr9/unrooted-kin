import type { CampaignData, CampaignEvent, Episode, Location, Note, Visit } from "./schema";

/**
 * all      – the full recorded history
 * through  – cumulative: everything up to and including episode `order`
 * episode  – only that episode's activity (earlier discoveries remain as context)
 */
export type TimelineFilter =
  | { mode: "all" }
  | { mode: "through"; order: number }
  | { mode: "episode"; order: number };

export type Placement = "in" | "out" | "undated";

export type EpisodeOrderIndex = Map<string, number>;

export function indexEpisodes(episodes: readonly Episode[]): EpisodeOrderIndex {
  return new Map(episodes.map((e) => [e.id, e.order]));
}

/** The highest episode order still visible under the filter (Infinity for "all"). */
export function horizon(filter: TimelineFilter): number {
  return filter.mode === "all" ? Number.POSITIVE_INFINITY : filter.order;
}

/**
 * Where a record dated to `episodeId` sits relative to the filter.
 * `null`/unknown episodes are "undated" — e.g. a player note with no historical episode —
 * and callers must show them separately instead of pretending they happened at some point.
 */
export function place(
  episodeId: string | null | undefined,
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): Placement {
  if (!episodeId) return "undated";
  const order = index.get(episodeId);
  if (order === undefined) return "undated";
  if (filter.mode === "all") return "in";
  if (filter.mode === "through") return order <= filter.order ? "in" : "out";
  return order === filter.order ? "in" : "out";
}

/** Like `place`, but "episode" mode also accepts earlier history (used for "known so far"). */
export function knownBy(
  episodeId: string | null | undefined,
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): Placement {
  if (!episodeId) return "undated";
  const order = index.get(episodeId);
  if (order === undefined) return "undated";
  return order <= horizon(filter) ? "in" : "out";
}

export function compareVisits(index: EpisodeOrderIndex) {
  return (a: Visit, b: Visit) =>
    (index.get(a.episodeId) ?? 0) - (index.get(b.episodeId) ?? 0) || a.sequence - b.sequence;
}

/** Visits in chronological order (episode source order, then within-episode sequence). */
export function orderedVisits(visits: readonly Visit[], index: EpisodeOrderIndex): Visit[] {
  return [...visits].sort(compareVisits(index));
}

export function visitsInFilter(
  visits: readonly Visit[],
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): Visit[] {
  return orderedVisits(
    visits.filter((v) => place(v.episodeId, filter, index) === "in"),
    index,
  );
}

export function eventsInFilter(
  events: readonly CampaignEvent[],
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): CampaignEvent[] {
  return events
    .filter((e) => place(e.episodeId, filter, index) === "in")
    .sort(
      (a, b) =>
        (index.get(a.episodeId) ?? 0) - (index.get(b.episodeId) ?? 0) || a.sequence - b.sequence,
    );
}

/** Notes split into those dated within the filter and undated ones (always listed apart). */
export function notesInFilter(
  notes: readonly Note[],
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): { dated: Note[]; undated: Note[] } {
  const dated: Note[] = [];
  const undated: Note[] = [];
  for (const n of notes) {
    const p = place(n.episodeId, filter, index);
    if (p === "in") dated.push(n);
    else if (p === "undated") undated.push(n);
  }
  const byOrder = (a: Note, b: Note) =>
    (index.get(a.episodeId ?? "") ?? 0) - (index.get(b.episodeId ?? "") ?? 0) ||
    a.createdAt.localeCompare(b.createdAt);
  return { dated: dated.sort(byOrder), undated: undated.sort(byOrder) };
}

/** Earliest episode order at which a location enters the record, or null if undated. */
export function firstKnownOrder(
  location: Location,
  data: Pick<CampaignData, "visits" | "events" | "locationChanges">,
  index: EpisodeOrderIndex,
): number | null {
  const orders: number[] = [];
  const push = (id: string | null | undefined) => {
    const o = id ? index.get(id) : undefined;
    if (o !== undefined) orders.push(o);
  };
  push(location.firstEpisodeId);
  for (const v of data.visits) if (v.locationId === location.id) push(v.episodeId);
  for (const e of data.events) if (e.locationId === location.id) push(e.episodeId);
  for (const c of data.locationChanges) if (c.locationId === location.id) push(c.episodeId);
  return orders.length ? Math.min(...orders) : null;
}

export type LocationStatus = {
  /** Should be on the map at all under this filter. */
  known: boolean;
  /** Not tied to any episode (e.g. added by a player without a date). */
  undated: boolean;
  /** Has a recorded visit within the filter's horizon. */
  visited: boolean;
  /** Has activity (visit or event) in the filter itself; for "episode" mode, that episode. */
  active: boolean;
  visitCount: number;
};

export function locationStatus(
  location: Location,
  data: Pick<CampaignData, "visits" | "events" | "locationChanges">,
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
): LocationStatus {
  const first = firstKnownOrder(location, data, index);
  const h = horizon(filter);
  const myVisits = data.visits.filter((v) => v.locationId === location.id);
  const visitedVisits = myVisits.filter((v) => (index.get(v.episodeId) ?? Infinity) <= h);
  const active =
    myVisits.some((v) => place(v.episodeId, filter, index) === "in") ||
    data.events.some((e) => e.locationId === location.id && place(e.episodeId, filter, index) === "in");
  return {
    known: first === null || first <= h,
    undated: first === null,
    visited: visitedVisits.length > 0,
    active,
    visitCount: visitedVisits.length,
  };
}

export function episodeByOrder(episodes: readonly Episode[], order: number): Episode | undefined {
  return episodes.find((e) => e.order === order);
}

export function describeFilter(filter: TimelineFilter, episodes: readonly Episode[]): string {
  if (filter.mode === "all") return "All recorded history";
  const ep = episodeByOrder(episodes, filter.order);
  const label = ep ? ep.label : `#${filter.order}`;
  return filter.mode === "through" ? `Through ${label}` : `Only ${label}`;
}
