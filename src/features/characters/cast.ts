import { useMemo } from "react";
import { useCampaign } from "@/app/data";
import { buildCast } from "@/domain/characters";

/** Everyone, with tiers and where each was first met. Recomputed only when those records change. */
export function useCast() {
  const d = useCampaign();
  return useMemo(
    () => buildCast(d),
    [d.characters, d.episodes, d.events, d.visits, d.locations, d.locationChanges, d.maps],
  );
}
