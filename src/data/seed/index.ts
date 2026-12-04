import { CampaignData, type CampaignData as CampaignDataT } from "@/domain/schema";
import { CHARACTERS } from "./characters";
import { EPISODE_META } from "./episodes.meta";
import GENERATED from "./episodes.generated.json";
import { EVENTS, VISITS } from "./journey";
import { LOCATION_CHANGES, LOCATIONS } from "./locations";
import { LORE } from "./lore";
import { QUESTIONS } from "./questions";

export const SEED_CAMPAIGN_ID = "dirge";
export const SEED_VERSION = 1;

type Generated = {
  id: string;
  order: number;
  label: string;
  number: number;
  sourceFile: string;
  lineStart: number;
  lineEnd: number;
  flags: string[];
  text: string;
};

/** The structured dataset built from the source notes. Validated with the same schema as imports. */
export function buildSeed(): CampaignDataT {
  const generated = GENERATED as Generated[];
  return CampaignData.parse({
    campaign: {
      id: SEED_CAMPAIGN_ID,
      name: "Unrooted Kin",
      worldName: "Dirge",
      description: "Campaign atlas for the world of Dirge.",
    },
    maps: [
      {
        id: "map-world",
        origin: "source",
        name: "Dirge",
        kind: "world",
        imagePath: "/maps/dirge-atlas.jpg",
        width: 1448,
        height: 1086,
        hasBakedInPins: false,
        artworkNote:
          "Painted atlas of Dirge (2026-12-04). Place positions were identified on the party's LegendKeeper map and recalibrated onto this artwork.",
      },
    ],
    locations: LOCATIONS,
    locationChanges: LOCATION_CHANGES,
    episodes: generated.map((g) => ({
      id: g.id,
      origin: "source",
      order: g.order,
      label: g.label,
      number: g.number,
      title: EPISODE_META[g.id]?.title ?? g.label,
      summary: EPISODE_META[g.id]?.summary ?? "",
      sourceFile: g.sourceFile,
      lineStart: g.lineStart,
      lineEnd: g.lineEnd,
      flags: g.flags,
    })),
    episodeTexts: generated.map((g) => ({
      episodeId: g.id,
      sourceFile: g.sourceFile,
      lineStart: g.lineStart,
      text: g.text,
    })),
    visits: VISITS,
    events: EVENTS,
    characters: CHARACTERS,
    lore: LORE,
    notes: [],
    importQuestions: QUESTIONS,
  });
}
