import type { Location, LocationChange, NormPoint } from "./schema";
import { horizon, type EpisodeOrderIndex, type TimelineFilter } from "./timeline";

export type ResolvedLocation = {
  location: Location;
  name: string;
  /** Names it has carried, oldest first, up to the horizon. */
  formerNames: string[];
  state: string | null;
  mapId: string | null;
  position: NormPoint | null;
  /** The location moved (or changed form) but its new position is not recorded. */
  positionNeeded: boolean;
  /** Position follows another location (e.g. "suspended above Fallcrest"). */
  anchoredToLocationId: string | null;
  appliedChanges: LocationChange[];
  /** The record a drag in edit mode should update. */
  positionTarget: { kind: "location"; id: string } | { kind: "change"; id: string } | null;
};

export function sortChanges(changes: readonly LocationChange[], index: EpisodeOrderIndex) {
  return [...changes].sort(
    (a, b) =>
      (index.get(a.episodeId) ?? 0) - (index.get(b.episodeId) ?? 0) || a.sequence - b.sequence,
  );
}

/**
 * Resolve name, state and position of a location as of the filter's horizon.
 * Changes are applied in episode order; later facts never erase earlier ones from history,
 * they only determine what is shown "as of" the selected point in time.
 */
export function resolveLocation(
  location: Location,
  allChanges: readonly LocationChange[],
  filter: TimelineFilter,
  index: EpisodeOrderIndex,
  lookup: (id: string) => Location | undefined = () => undefined,
  depth = 0,
): ResolvedLocation {
  const h = horizon(filter);
  const applied = sortChanges(
    allChanges.filter(
      (c) => c.locationId === location.id && (index.get(c.episodeId) ?? Infinity) <= h,
    ),
    index,
  );

  let name = location.name;
  const formerNames: string[] = [];
  let state: string | null = null;
  let position: NormPoint | null = location.position;
  let positionNeeded = false;
  let anchoredTo: string | null = null;
  let positionTarget: ResolvedLocation["positionTarget"] = { kind: "location", id: location.id };

  for (const c of applied) {
    if (c.name && c.name !== name) {
      formerNames.push(name);
      name = c.name;
    }
    if (c.state !== null) state = c.state;
    if (c.anchoredToLocationId) {
      anchoredTo = c.anchoredToLocationId;
      positionNeeded = false;
      positionTarget = null;
    }
    if (c.position) {
      position = c.position;
      anchoredTo = null;
      positionNeeded = false;
      positionTarget = { kind: "change", id: c.id };
    } else if (c.positionUnknown) {
      position = null;
      anchoredTo = null;
      positionNeeded = true;
      positionTarget = { kind: "change", id: c.id };
    }
  }

  let mapId = location.mapId;
  if (anchoredTo && depth < 4) {
    const anchor = lookup(anchoredTo);
    if (anchor) {
      const r = resolveLocation(anchor, allChanges, filter, index, lookup, depth + 1);
      position = r.position;
      mapId = r.mapId;
    } else {
      position = null;
    }
  }

  return {
    location,
    name,
    formerNames,
    state,
    mapId,
    position,
    positionNeeded,
    anchoredToLocationId: anchoredTo,
    appliedChanges: applied,
    positionTarget,
  };
}
