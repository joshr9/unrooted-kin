// Derived, read-only views of campaign data under the current timeline filter.
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { resolveLocation, type ResolvedLocation } from "@/domain/history";
import type { CampaignData, Episode, Location } from "@/domain/schema";
import {
  indexEpisodes,
  locationStatus,
  type EpisodeOrderIndex,
  type LocationStatus,
  type TimelineFilter,
} from "@/domain/timeline";
import { useCampaign } from "./data";

/** Timeline filter lives in the URL (?t=through&ep=ep-24) so views are shareable and survive reload. */
export function useTimeline() {
  const [params, setParams] = useSearchParams();
  const data = useCampaign();
  const episodes = useMemo(() => [...data.episodes].sort((a, b) => a.order - b.order), [data.episodes]);

  const mode = params.get("t");
  const epId = params.get("ep");
  const ep = episodes.find((e) => e.id === epId);
  const filter: TimelineFilter =
    (mode === "through" || mode === "episode") && ep ? { mode, order: ep.order } : { mode: "all" };
  const current: Episode | undefined = filter.mode === "all" ? undefined : ep;

  const setFilter = useCallback(
    (next: { mode: "all" } | { mode: "through" | "episode"; episodeId: string }) => {
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          if (next.mode === "all") {
            n.delete("t");
            n.delete("ep");
          } else {
            n.set("t", next.mode);
            n.set("ep", next.episodeId);
          }
          return n;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { filter, current, episodes, setFilter };
}

export type AtlasLocation = ResolvedLocation & { status: LocationStatus };

export function useAtlas(filter: TimelineFilter) {
  const data = useCampaign();
  return useMemo(() => buildAtlas(data, filter), [data, filter.mode, "order" in filter ? filter.order : 0]);
}

export function buildAtlas(data: CampaignData, filter: TimelineFilter) {
  const index: EpisodeOrderIndex = indexEpisodes(data.episodes);
  const byId = new Map<string, Location>(data.locations.map((l) => [l.id, l]));
  const lookup = (id: string) => byId.get(id);
  const locations = new Map<string, AtlasLocation>();
  for (const loc of data.locations) {
    const resolved = resolveLocation(loc, data.locationChanges, filter, index, lookup);
    locations.set(loc.id, { ...resolved, status: locationStatus(loc, data, filter, index) });
  }
  const episodesById = new Map(data.episodes.map((e) => [e.id, e]));
  const charactersById = new Map(data.characters.map((c) => [c.id, c]));
  const loreById = new Map(data.lore.map((l) => [l.id, l]));
  return { data, filter, index, locations, episodesById, charactersById, loreById, lookup };
}
export type Atlas = ReturnType<typeof buildAtlas>;
