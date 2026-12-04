import type { NormPoint, Visit } from "./schema";
import type { EpisodeOrderIndex } from "./timeline";
import { orderedVisits } from "./timeline";

export type RouteSegment = {
  id: string;
  from: NormPoint;
  to: NormPoint;
  fromVisit: Visit;
  toVisit: Visit;
  /** Episode order of the arrival; used to fade older legs. */
  arrivalOrder: number;
};

export type RouteBreak = {
  /** The stop that could not be drawn (unplaced, position unknown, on another map). */
  visit: Visit;
  reason: "unplaced" | "position-needed" | "other-map";
};

/**
 * Journey legs between consecutive recorded stops.
 *
 * These are NOT roads or sailing tracks — just "next recorded stop". A leg is drawn only
 * when both stops are placed on this map AND no unplaced/unknown stop lies between them.
 * Consecutive visits to the same location collapse (no zero-length legs).
 */
export function journeySegments(
  visits: readonly Visit[],
  positionOf: (
    locationId: string,
    episodeId: string,
  ) => { position: NormPoint | null; onThisMap: boolean; positionNeeded: boolean },
  index: EpisodeOrderIndex,
): { segments: RouteSegment[]; breaks: RouteBreak[] } {
  const segments: RouteSegment[] = [];
  const breaks: RouteBreak[] = [];
  let prev: { visit: Visit; point: NormPoint } | null = null;

  for (const visit of orderedVisits(visits, index)) {
    const p = positionOf(visit.locationId, visit.episodeId);
    if (!p.onThisMap || !p.position) {
      breaks.push({
        visit,
        reason: !p.onThisMap ? "other-map" : p.positionNeeded ? "position-needed" : "unplaced",
      });
      prev = null; // never bridge across an unknown stop
      continue;
    }
    if (prev && prev.visit.locationId === visit.locationId) {
      prev = { visit, point: p.position };
      continue;
    }
    if (prev) {
      segments.push({
        id: `${prev.visit.id}->${visit.id}`,
        from: prev.point,
        to: p.position,
        fromVisit: prev.visit,
        toVisit: visit,
        arrivalOrder: index.get(visit.episodeId) ?? 0,
      });
    }
    prev = { visit, point: p.position };
  }
  return { segments, breaks };
}
