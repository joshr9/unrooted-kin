// Places named in the notes. Positions come ONLY from labelled pins on the party's
// LegendKeeper map (hover labels read from the screen recording of 2026-12-03); anything
// without a labelled pin stays unplaced. `positionNote` records what the notes say in words.
import type { z } from "zod";
import type { Location as LocationSchema, LocationChange as ChangeSchema } from "@/domain/schema";
import { ref } from "./helpers";

type L = z.input<typeof LocationSchema>;
type C = z.input<typeof ChangeSchema>;

const loc = (
  id: string,
  name: string,
  type: L["type"],
  firstEpisodeId: string,
  description: string,
  extra: Partial<L> = {},
): L => ({
  id,
  name,
  type,
  firstEpisodeId,
  description,
  origin: "source",
  mapId: "map-world",
  ...extra,
});

/**
 * Map-label evidence: each place was identified by its LegendKeeper hover label (screen
 * recording, 2026-12-03), then recalibrated onto the painted atlas (2026-12-04) by fitting the
 * two maps on nine shared cities and checking every pin against the depicted landmark.
 */
export const MAP_SOURCE = "LegendKeeper world map (hover labels, screen recording 2026-12-03)";
const MAP_LABELS: Record<string, { label: string; x: number; y: number }> = {
  glimmerbloom: { label: "Glimmerbloom", x: 0.179, y: 0.109 },
  "moonfall-docks": { label: "Thornmere Docks", x: 0.2738, y: 0.1011 },
  "thornvale-wilds": { label: "Thornveil Wilds", x: 0.2093, y: 0.1542 },
  "moonfall-strait": { label: "Moonfall Straight", x: 0.287, y: 0.207 },
  "falondins-reach": { label: "Falon'din's Reach", x: 0.2623, y: 0.1837 },
  "duskwither-hollow": { label: "Duskwither Hollow", x: 0.1958, y: 0.2599 },
  "moonshade-vineyard": { label: "Moonshade Vineyard", x: 0.1199, y: 0.2477 },
  "forgotten-tomb": { label: "The Forgotten Tomb", x: 0.0923, y: 0.3992 },
  "elder-twist": { label: "Eldertwist", x: 0.3445, y: 0.3667 },
  "the-withers": { label: "The Withers", x: 0.365, y: 0.247 },
  skyrend: { label: "Skyrend", x: 0.5239, y: 0.0791 },
  fallcrest: { label: "Fallcrest", x: 0.517, y: 0.158 },
  "banner-lands": { label: "The Bannerlands", x: 0.6412, y: 0.1119 },
  "steaming-strait": { label: "The Steaming Strait", x: 0.596, y: 0.248 },
  embercradle: { label: "The Embercradle", x: 0.5669, y: 0.3185 },
  pyresong: { label: "Pyresong", x: 0.677, y: 0.253 },
  stormhaven: { label: "Stormhaven", x: 0.8648, y: 0.4528 },
  wavecradle: { label: "Wavecradle", x: 0.4186, y: 0.4617 },
  embermist: { label: "Embermist", x: 0.1758, y: 0.489 },
  "new-dark": { label: "New Dark", x: 0.2607, y: 0.6728 },
  "jeweled-coast": { label: "The Jeweled Coast", x: 0.3641, y: 0.5179 },
  lunaveth: { label: "Lunaveth", x: 0.8091, y: 0.7038 },
  terralith: { label: "Terralith", x: 0.551, y: 0.8443 },
  solarae: { label: "Solarae", x: 0.3572, y: 0.7218 },
};

function withMapPosition(l: L): L {
  const m = MAP_LABELS[l.id];
  if (!m) return l;
  const aliases = new Set(l.aliases ?? []);
  if (m.label !== l.name) aliases.add(m.label);
  return {
    ...l,
    mapId: "map-world",
    position: { x: m.x, y: m.y },
    aliases: [...aliases],
    positionNote: `Placed from the “${m.label}” pin on the LegendKeeper map.${l.positionNote ? ` Notes: ${l.positionNote}` : ""}`,
    sourceRefs: [...(l.sourceRefs ?? []), { file: MAP_SOURCE, quote: m.label }],
  };
}

const BASE_LOCATIONS: L[] = [
  // ── World-level places the party visited ───────────────────────────────────
  loc("glimmerbloom", "Glimmerbloom", "city", "ep-01",
    "Flower city once ruled by the demigod Floravale through the Heartseed. Where the Kin met, overthrew Floravale, and keep returning to the Mossy Mug.",
    { sourceRefs: [ref("ep-01", 5), ref("ep-06", 59)] }),
  loc("thornvale-wilds", "Thornvale Wilds", "wilds", "ep-01",
    "Woods around Glimmerbloom; home of Luna's abode, Cedric's temple, and the river bank where the ferry to Hell landed.",
    {
      aliases: ["Thornville wilds", "Thronvale Wilds", "Verdant Wilds"],
      sourceRefs: [ref("ep-01", 7), ref("ep-02", 29), ref("ep-22", 340)],
    }),
  loc("moonfall-docks", "Docks on the Moonfall Strait", "landmark", "ep-12",
    "Thornvale's docks, run by dock master Osric; where fish-folk ambushed the Kin and Leo was taken by the sea.",
    { aliases: ["Thornvale docks"], positionNote: "On the Moonfall Strait, reached from Glimmerbloom.", sourceRefs: [ref("ep-12", 138)] }),
  loc("falondins-reach", "Falon'din's Reach", "landmark", "ep-13",
    "A massive bridge the Kin sailed beneath on the way to the Withers.",
    { positionNote: "Between the Moonfall Strait and the Withers (sailed beneath).", sourceRefs: [ref("ep-13", 150)] }),
  loc("the-withers", "The Withers", "island", "ep-13",
    "A lifeless island where brown-cloaked cultists took over an old mansion six months earlier.",
    { aliases: ["the Whithers"], sourceRefs: [ref("ep-13", 150)] }),
  loc("cult-cavern", "Cultist ritual cavern", "dungeon", "ep-13",
    "Cavern with a dais where cultists held Symon to open a portal for a Nezzick. Reached only by a blood-activated teleport crystal.",
    {
      mapId: null,
      positionNote: "Location unknown — reached by teleportation from the Withers mansion. Journey lines break here.",
      sourceRefs: [ref("ep-13", 158), ref("ep-13", 162)],
    }),
  loc("wavecradle", "Wavecradle", "city", "ep-10",
    "A massive, vibrant port city under Aurelian Tideborne's gentle control. Site of the Blooming Tide Cup, the dragonborn murders, Hilda's campaign, and the battle of the bands.",
    { sourceRefs: [ref("ep-10", 118), ref("ep-15", 200)] }),
  loc("umbramarsh", "Umbramarsh", "region", "ep-10",
    "Foggy, mossy marsh of amphibious plants and lizardfolk; Amara lives in the shadow of the Elder Twist here.",
    { aliases: ["UmbraMarsh"], sourceRefs: [ref("ep-10", 110), ref("ep-18", 259)] }),
  loc("duskwither-hollow", "Duskwither Hollow", "town", "ep-19",
    "A very sleepy small town on the four-day walk from the Umbramarsh to Glimmerbloom.",
    { sourceRefs: [ref("ep-19", 285)] }),
  loc("moonshade-vineyard", "Moonshade Vineyard", "landmark", "ep-01",
    "Vineyard and theater where the Kin played roles in a play and fought the real Brooding Phantom.",
    { aliases: ["Moonshade Winery"], sourceRefs: [ref("ep-01", 7), ref("ep-19", 289)] }),
  loc("forgotten-tomb", "The Forgotten Tomb", "dungeon", "ep-10",
    "Pyramid tomb on an island, powered by memory; lair of Tao Zoroth, the Echo Devourer. Entry costs a memory.",
    { sourceRefs: [ref("ep-10", 108), ref("ep-21", 318)] }),
  loc("hell", "Hell", "plane", "ep-22",
    "Reached by Volzan's ferry from a river in the Thornvale Wilds. Only as many souls may leave as entered.",
    {
      mapId: null,
      positionNote: "Another plane — not on the world map. Journey lines break here.",
      sourceRefs: [ref("ep-22", 350)],
    }),
  loc("beacon-of-neroes", "Beacon of Neroes", "landmark", "ep-27",
    "The Kin set sail toward it as a quick stop on the way to Embercradle; the notes don't say they reached it.",
    { sourceRefs: [ref("ep-27", 449)] }),
  loc("embercradle", "Embercradle", "region", "ep-27",
    "Mountainous volcanic land; its docks are where Luna first felt the rage of Zenith's stone.",
    { sourceRefs: [ref("ep-28", 453)] }),
  loc("zenith-volcano", "Zenith's volcano", "dungeon", "ep-28",
    "Mountain north-east of the Embercradle docks; at its heart Luna bargained with Zenith, the deity of rage.",
    { positionNote: "North-east of the Embercradle docks (ep. 27).", sourceRefs: [ref("ep-28", 453), ref("ep-28", 481)] }),
  loc("pyresong", "Pyresong", "city", "ep-27",
    "Venetian lava city of the flame sovereign Solma, built along lava flows; Argent Accord, Gilded Stacks, the Pit, and the Smoking Veil.",
    { sourceRefs: [ref("ep-29", 489), ref("ep-29", 493)] }),
  loc("silver-mine", "The Silver Mine", "dungeon", "ep-31",
    "Mine near Pyresong; home of the Glass Crawler and source of Grimhorn's Glow Crystal.",
    { sourceRefs: [ref("ep-31", 531), ref("ep-32", 548)] }),
  loc("solma-ruins", "Solma's buried ruins", "dungeon", "ep-31",
    "Excavation north of Pyresong behind the mining company's barricade: research rooms, a ring of named chairs, and a black dragon's lair.",
    { positionNote: "North of Pyresong, past a barricade on the north routes (ep. 30, 33).", sourceRefs: [ref("ep-31", 527), ref("ep-33", 603)] }),
  loc("magnus-bait-shack", "Captain Magnus's bait shack", "building", "ep-35",
    "Where the Kin solved riddles, took kraken eggs, and were attacked by the Kraken.",
    { positionNote: "Not stated in the notes.", sourceRefs: [ref("ep-35", 702), ref("ep-36-a", 707)] }),
  loc("seiros-lighthouse", "Seiros lighthouse", "landmark", "ep-34",
    "Storm-wracked tower built to imprison Sovereign Seiros beneath the sea. Leo's patron called the Kin here.",
    { aliases: ["Seiros", "the lighthouse where Seiros resides"], sourceRefs: [ref("ep-36-a", 707), ref("ep-37-a", 739)] }),
  loc("banner-lands", "The Banner Lands", "island", "ep-36-b",
    "Desolate island where spectral legions fought each night for a banner on the central hill.",
    { sourceRefs: [ref("ep-36-b", 765), ref("ep-36-b", 773)] }),
  loc("fallcrest", "Fallcrest", "city", "ep-38",
    "Steppe city of artificers and agriculture beneath Skyrend; home of the Maker Trials.",
    { sourceRefs: [ref("ep-38", 826), ref("ep-38", 828)] }),
  loc("skyrend", "Skyrend", "city", "ep-33",
    "City of decadence and ivory towers held above Fallcrest by a stone in Cadrian's chest; Alith's seat.",
    {
      positionNote: "Suspended above Fallcrest until it fell into the water just outside Fallcrest.",
      // The map pin shows Skyrend in the sky, before its fall.
      sourceRefs: [ref("ep-33", 617), ref("ep-38", 828)],
    }),
  loc("valen-camp", "Lyn's nomad encampment", "camp", "ep-38",
    "Vast nomad camp near Fallcrest where Valen does penance.",
    { positionNote: "Around the bend from where the Kin landed near Fallcrest.", sourceRefs: [ref("ep-38", 836)] }),
  loc("frozen-workshop", "The Frozen Workshop", "dungeon", "ep-39",
    "Workshop frozen in time by a failed chronomancer; source of the heart spring clock.",
    { positionNote: "Not stated in the notes.", sourceRefs: [ref("ep-40", 916), ref("ep-40", 929)] }),
  loc("storm-cave", "Storm cave (Star Iron chasm)", "dungeon", "ep-39",
    "Meteor chasm on the northern coast, north-west of Fallcrest, surrounded by magical storms.",
    { positionNote: "North-west of Fallcrest on the northern coast (ep. 42).", sourceRefs: [ref("ep-41", 941)] }),
  loc("alaris-camp", "Alaris's campfire", "camp", "ep-46",
    "Camp outside Fallcrest where Alaris Duskwhisperer offered the deck of fates.",
    { positionNote: "On the way toward the camp outside Fallcrest (ep. 47).", sourceRefs: [ref("ep-46", 1151)] }),
  loc("jeweled-coast", "The Jeweled Coast", "region", "ep-48",
    "Archipelago of eight islands with tide pools and rainbow sand; shipwreck and smugglers' caches.",
    { aliases: ["the archipelago"], sourceRefs: [ref("ep-48", 1211), ref("ep-48", 1213)] }),
  loc("smoke-wood", "The Smoke Wood", "wilds", "ep-32",
    "Forest of memory, sorrow and flame; domain of the Hollow King.",
    {
      aliases: ["Smokewood", "Smoke Wood"],
      positionNote: "South of Embermist (a temple south of Embermist, ep. 32); New Dark sits on its fringe.",
      sourceRefs: [ref("ep-32", 580), ref("ep-33", 609), ref("ep-48", 1228)],
    }),
  loc("embermist", "Embermist", "city", "ep-10",
    "City built in the ruins of another, ruled by Grace.",
    { aliases: ["EmberMist"], sourceRefs: [ref("ep-10", 106), ref("ep-50", 123)] }),
  loc("new-dark", "New Dark", "village", "ep-53",
    "Smoke-stained village on the fringe of the Smoke Wood, split between the Gallow Roots and the Ember Shards.",
    { positionNote: "Two-hour ride from Embermist, at the edge of the Smoke Wood.", sourceRefs: [ref("ep-53", 425), ref("ep-53", 429)] }),

  loc("moonfall-strait", "The Moonfall Strait", "waterway", "ep-12",
    "Strait beside Thornvale's docks, where the fish-folk attacked.",
    { aliases: ["Moonfall Straight"], sourceRefs: [ref("ep-12", 138)] }),
  loc("steaming-strait", "The Steaming Strait", "waterway", "ep-33",
    "Waterway marked on Solma's old maps; a lost island lies north of it.",
    { aliases: ["Steaming Straight"], sourceRefs: [ref("ep-33", 611)] }),

  // ── Named, never visited ───────────────────────────────────────────────────
  loc("solarae", "Solarae", "city", "ep-21",
    "Amedia's homeland and its academy of magic, where naturally magical people go missing.",
    { aliases: ["Solarea", "Solare"], sourceRefs: [ref("ep-21", 320), ref("ep-53", 405)] }),
  loc("stormhaven", "Stormhaven", "city", "ep-05",
    "Ruled by Vaelstrom the Living Thunder.",
    { sourceRefs: [ref("ep-05", 51), ref("ep-31", 527)] }),
  loc("lunaveth", "Lunaveth", "city", "ep-13",
    "Circled as a “cleansing candidate” on the cultists' map.",
    { sourceRefs: [ref("ep-13", 156), ref("ep-51", 199)] }),
  loc("terralith", "Terralith", "city", "ep-44",
    "“If lost, find yourself in Terralith” — note in a Nezzick book. Reigan is between Terralith and Lunaveth.",
    { sourceRefs: [ref("ep-44", 1056), ref("ep-51", 199)] }),
  loc("steaming-strait-island", "Island north of the Steaming Strait", "island", "ep-33",
    "A sprawling island no longer on modern maps, found on Solma's old maps.",
    { positionNote: "North of the Steaming Strait, north of Solma's ruins.", sourceRefs: [ref("ep-33", 611), ref("ep-34", 632)] }),

  // ── Places within places (shown on local maps when uploaded) ──────────────
  ...(
    [
      ["mossy-mug", "The Mossy Mug", "building", "glimmerbloom", "ep-01", "Orlin's tavern, where the Kin met and keep a table of their own.", [ref("ep-01", 11)]],
      ["bloomkeepers-hall", "Bloomkeeper's Hall", "building", "glimmerbloom", "ep-02", "Research hall where Dr. Brimble experimented on the Heartseed in the basement.", [ref("ep-02", 19), ref("ep-05", 47)]],
      ["verdant-spire", "The Verdant Spire", "building", "glimmerbloom", "ep-05", "Floravale's seat; the Heartseed chamber lay beneath it.", [ref("ep-07", 88)]],
      ["petals-whisper", "Petal's Whisper Apothecary", "building", "glimmerbloom", "ep-02", "Lyra Vaelen's shop.", [ref("ep-02", 17)]],
      ["glimmerbloom-tunnels", "Tunnels beneath Glimmerbloom", "dungeon", "glimmerbloom", "ep-02", "Where the skeleton portal was destroyed and Brimble was held.", [ref("ep-02", 27)]],
      ["lunas-abode", "Luna's abode", "building", "thornvale-wilds", "ep-03", "Luna's home in the wilds with her wolves.", [ref("ep-03", 33)]],
      ["elder-twist", "The Elder Twist", "landmark", "umbramarsh", "ep-17", "Immense glowing tree; Amara is tethered to it.", [ref("ep-17", 252), ref("ep-18", 263)]],
      ["house-of-lost-dreams", "House of Lost Dreams", "building", "hell", "ep-22", "Father's circular pleasure hall.", [ref("ep-22", 356)]],
      ["soul-keepers-hall", "Soul Keepers Hall", "village", "hell", "ep-23", "Stone village of soul messages.", [ref("ep-23", 364)]],
      ["swaying-mast", "The Swaying Mast", "building", "wavecradle", "ep-15", "Pub where the Kin met Sophie Tidesgrace.", [ref("ep-15", 200)]],
      ["coral-braid-cove", "Coral Braid Cove", "landmark", "wavecradle", "ep-17", "Where the first dragonborn body was found.", [ref("ep-17", 236)]],
      ["drowned-district", "The Drowned District", "district", "wavecradle", "ep-17", "Below-sea-level district where a brown cloak hid.", [ref("ep-17", 240)]],
      ["soot-warren", "Soot Warren", "district", "pyresong", "ep-29", "Poorer district at Pyresong's edge.", [ref("ep-29", 491)]],
      ["cinder-crown", "Cinder Crown", "district", "pyresong", "ep-29", "Elite district of obsidian towers; Gilded Stacks and the Pit.", [ref("ep-29", 499)]],
      ["ashfall-row", "Ashfall Row", "district", "pyresong", "ep-29", "Quaint quarter; Symon's home and the Smoking Veil.", [ref("ep-29", 503)]],
      ["smoking-veil", "The Smoking Veil", "building", "pyresong", "ep-30", "Tavern with Nyrix Coalshadow's hidden sub-bar.", [ref("ep-30", 509)]],
      ["the-pit", "The Pit", "dungeon", "pyresong", "ep-30", "Ashen Vale prison where Symon was held.", [ref("ep-30", 513)]],
      ["solma-palace", "Solma's throne room", "building", "pyresong", "ep-34", "Where Solma died.", [ref("ep-34", 642)]],
      ["harthspire", "The Harthspire", "building", "fallcrest", "ep-38", "Tavern with color-changing drinks.", [ref("ep-38", 842)]],
      ["callum-observatory", "Callum's observatory", "building", "fallcrest", "ep-39", "Boarded-up observatory under Skyrend bearing the Hallowed Order sigil.", [ref("ep-39", 888)]],
      ["room-of-names", "The Room of Names", "landmark", "fallcrest", "ep-39", "Underground room carved with the names of Luna's past lives.", [ref("ep-39", 896)]],
      ["skyrend-observatory", "Glass-domed observatory (Cloud Quarter)", "building", "skyrend", "ep-42", "Ruined observatory where Luna regained her first memories at full moon.", [ref("ep-43", 1002), ref("ep-44", 1074)]],
      ["hallowed-hearth", "The Hallowed Hearth", "building", "embermist", "ep-50", "Inn in a cot-lined cathedral; Guttrender was stolen here.", [ref("ep-50", 131), ref("ep-50", 143)]],
      ["crimson-veil", "The Crimson Veil", "building", "embermist", "ep-52", "High-class pleasure house with an onsite doctor.", [ref("ep-52", 309)]],
      ["grace-palace", "Grace's palace", "building", "embermist", "ep-52", "Throne room and dungeon of Embermist's leader.", [ref("ep-52", 353)]],
      ["smoke-wood-houses", "Two houses in the Smoke Wood", "building", "smoke-wood", "ep-49", "Dilapidated homes that held Dorian's parents' possessions and the nightmare chairs.", [ref("ep-49", 13), ref("ep-50", 99)]],
    ] as const
  ).map(([id, name, type, parent, first, description, refs]) =>
    loc(id, name, type, first, description, {
      mapId: null,
      parentLocationId: parent,
      positionNote: "Place within a larger location; position it on that location's local map once one is uploaded.",
      sourceRefs: [...refs],
    }),
  ),
];

/**
 * Places labelled on the party's map that the notes haven't mentioned yet. Undated, so they're
 * always "known", but quiet: they show when zoomed in or with "Show every known place".
 */
const MAP_LANDMARKS: [string, string, L["type"], number, number][] = [
  ["windvale", "Windvale", "town", 0.3223, 0.1686],
  ["skybound-shores", "Skybound Shores", "waterway", 0.413, 0.1994],
  ["sacae-plains", "Sacae Plains", "region", 0.4299, 0.0653],
  ["fort-fire", "Fort Fire", "building", 0.4688, 0.2872],
  ["emperors-library", "Emperor's Library", "building", 0.7013, 0.1892],
  ["cindercrest-mines", "The Cindercrest Mines", "dungeon", 0.725, 0.256],
  ["boiling-sea", "The Boiling Sea", "waterway", 0.8163, 0.2217],
  ["muddington", "Muddington", "town", 0.8101, 0.3498],
  ["stormcradle-bay", "Stormcradle Bay", "waterway", 0.8158, 0.5402],
  ["obsidian-current", "The Obsidian Current", "waterway", 0.541, 0.389],
  ["beacon-of-serios", "The Beacon of Serios", "landmark", 0.563, 0.432],
  ["waking-sea", "The Waking Sea", "waterway", 0.0203, 0.3205],
  ["sundering-sea", "Sundering Sea", "waterway", 0.6376, 0.6016],
  ["sea-of-lament", "The Sea of Lament", "waterway", 0.933, 0.8422],
  ["silent-grove", "The Silent Grove", "wilds", 0.7914, 0.8677],
  ["fallow-glen", "Fallow Glen", "village", 0.7231, 0.8826],
  ["dreamdale", "Dreamdale", "village", 0.6791, 0.7382],
  ["reef-of-luminous-wounds", "Reef of Luminous Wounds", "landmark", 0.6238, 0.6811],
  ["silverfall", "Silverfall", "town", 0.593, 0.8054],
  ["bay-of-the-last-light", "Bay of the Last Light", "waterway", 0.3946, 0.8832],
  ["sediment", "Sediment", "town", 0.3894, 0.7759],
  ["duneveil", "The Duneveil", "region", 0.2916, 0.8028],
  ["serenity-glacier", "Serenity Glacier", "landmark", 0.147, 0.9004],
  ["cryothar", "Cryothar", "city", 0.0983, 0.8045],
  ["frozen-bay", "The Frozen Bay", "waterway", 0.1577, 0.7785],
];

/** Regions the notes tie to pinned places (positions inferred, and said so). */
const INFERRED: Record<string, { x: number; y: number; note: string }> = {
  umbramarsh: { x: 0.32, y: 0.323, note: "Placed on the island of the Eldertwist pin: the notes put the Elder Twist in the Umbramarsh." },
  "smoke-wood": { x: 0.25, y: 0.58, note: "Placed across the great dark forest: the notes put New Dark on its fringe and Embermist beside it, and both pins sit in that forest." },
};

export const LOCATIONS: L[] = [
  ...BASE_LOCATIONS.map(withMapPosition).map((l) => {
    const inf = INFERRED[l.id];
    return inf ? { ...l, mapId: "map-world", position: { x: inf.x, y: inf.y }, positionNote: inf.note } : l;
  }),
  ...MAP_LANDMARKS.map(([id, name, type, x, y]): L => ({
    id,
    name,
    type,
    origin: "source",
    firstEpisodeId: null,
    description: "Named on the party's map; the notes haven't mentioned it yet.",
    mapId: "map-world",
    position: { x, y },
    positionNote: `From the “${name}” pin on the LegendKeeper map.`,
    sourceRefs: [{ file: MAP_SOURCE, quote: name }],
  })),
];

/** Historical changes. Nothing here invents coordinates. */
export const LOCATION_CHANGES: C[] = [
  {
    id: "chg-verdant-spire-collapse", locationId: "verdant-spire", episodeId: "ep-08", origin: "source",
    state: "Heartseed chamber collapsed", note: "The tree and dungeon fell as the Kin ran.",
    sourceRefs: [ref("ep-08", 94)],
  },
  {
    id: "chg-glimmerbloom-free", locationId: "glimmerbloom", episodeId: "ep-20", origin: "source",
    state: "Natural again, rebuilding under a council", note: "Glimmerbloom feels natural rather than magical; Lyra and Orlin sit on the council.",
    sourceRefs: [ref("ep-20", 298), ref("ep-20", 308)],
  },
  {
    id: "chg-freebloom-hall", locationId: "bloomkeepers-hall", episodeId: "ep-20", origin: "source",
    name: "Freebloom Hall", state: "Open to anyone who wants to learn", note: "Allyria describes the former Bloomkeeper's Hall as the Freebloom Hall.",
    sourceRefs: [ref("ep-20", 306)],
  },
  {
    id: "chg-forgotten-tomb-sinks", locationId: "forgotten-tomb", episodeId: "ep-22", origin: "source",
    state: "Sank into the sea", note: "As the Kin sailed away the tomb sank into the sea.",
    sourceRefs: [ref("ep-22", 340, "as they sail away the forgotten tomb sinks into the sea")],
  },
  {
    id: "chg-zenith-calm", locationId: "zenith-volcano", episodeId: "ep-28", origin: "source",
    state: "Equalized", note: "Zenith agrees to trust Luna and the volcano equalizes.",
    sourceRefs: [ref("ep-28", 481)],
  },
  {
    id: "chg-dandi-lands", locationId: "banner-lands", episodeId: "ep-37-b", origin: "source",
    name: "Dandi-Lands", state: "Covered in Lunar Lilies; the nightly war has ended",
    note: "“No longer is this place the Banner Lands, but Dandi-Lands.”",
    sourceRefs: [ref("ep-37-b", 805)],
  },
  {
    id: "chg-skyrend-suspended", locationId: "skyrend", episodeId: "ep-38", origin: "source",
    state: "Suspended above Fallcrest",
    note: "“Skyrend is always positioned above Fallcrest.”",
    sourceRefs: [ref("ep-38", 828, "Skyrend is always positioned above Fallcrest")],
  },
  {
    id: "chg-skyrend-falls", locationId: "skyrend", episodeId: "ep-45", origin: "source", sequence: 1,
    name: "Skyland", state: "Fell into the water outside Fallcrest",
    // Where it came down was confirmed by the party (2026-12-04): in the water just off Fallcrest.
    position: { x: 0.579, y: 0.105 },
    note: "With the stone torn from Cadrian, Skyrend fell into the water just outside Fallcrest; Feather Fall saved its people. “Skyrend is now Skyland.”",
    sourceRefs: [ref("ep-45", 1106), ref("ep-45", 1116, "Skyrend is now Skyland"), { file: "Party correction (2026-12-04)", quote: "Skyrend fell in the water outside of Fallcrest" }],
  },
  {
    id: "chg-skyland-sinking", locationId: "skyrend", episodeId: "ep-46", origin: "source",
    state: "Sinking off Fallcrest; evacuated to the city",
    note: "The splash settles and the city begins to sink; Sovereign can't move it to shore near Fallcrest in time.",
    sourceRefs: [ref("ep-46", 1120), ref("ep-46", 1123)],
  },
];
