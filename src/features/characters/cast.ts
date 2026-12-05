import { useMemo } from "react";
import { useCampaign } from "@/app/data";
import { buildCast } from "@/domain/characters";

/** Where the index was last left (tier and search in its URL), for the profile's back link. */
export const INDEX_URL_KEY = "unrooted-kin:characters:index-url";

/** Everyone, with tiers and where each was first met. Recomputed only when those records change. */
export function useCast() {
  const d = useCampaign();
  return useMemo(
    () => buildCast(d),
    [d.characters, d.episodes, d.events, d.visits, d.locations, d.locationChanges, d.maps],
  );
}
