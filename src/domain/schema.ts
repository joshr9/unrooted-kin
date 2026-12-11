// Campaign domain model. Independent of the map library, React, and Supabase.
// Zod schemas are the single source of truth for runtime validation (imports, seed, storage).
import { z } from "zod";

export const Id = z.string().min(1).max(120);

/** Points at a passage in the original notes. `line` is 1-based in `file`. */
export const SourceRef = z.object({
  file: z.string(),
  episodeId: Id.optional(),
  line: z.number().int().positive().optional(),
  quote: z.string().max(400).optional(),
});
export type SourceRef = z.infer<typeof SourceRef>;

/** Records imported from notes are "source"; anything typed by players is "user". */
export const Origin = z.enum(["source", "user"]);

const base = {
  id: Id,
  origin: Origin.default("user"),
  /** Set when a player edits a source record; re-running the seed then leaves it alone. */
  editedByUser: z.boolean().default(false),
  updatedAt: z.string().optional(),
};

export const Role = z.enum(["owner", "editor", "viewer"]);
export type Role = z.infer<typeof Role>;

export const Campaign = z.object({
  id: Id,
  name: z.string(),
  worldName: z.string(),
  description: z.string().default(""),
});
export type Campaign = z.infer<typeof Campaign>;

export const CampaignMember = z.object({
  campaignId: Id,
  userId: z.string(),
  email: z.string().optional(),
  displayName: z.string().optional(),
  role: Role,
});
export type CampaignMember = z.infer<typeof CampaignMember>;

export const MapDef = z.object({
  ...base,
  name: z.string(),
  kind: z.enum(["world", "local"]),
  /** For local maps: the location that opens this map. */
  parentLocationId: Id.nullable().default(null),
  /** Storage path (Supabase) or asset key (demo) or a public URL. */
  imagePath: z.string().nullable().default(null),
  /** Natural pixel size of the artwork; coordinates are normalized so this only sets aspect ratio. */
  width: z.number().positive().default(2000),
  height: z.number().positive().default(1500),
  /** True when the artwork is a screenshot with printed (non-interactive) pins. */
  hasBakedInPins: z.boolean().default(false),
  artworkNote: z.string().default(""),
});
export type MapDef = z.infer<typeof MapDef>;

/** Normalized position: x,y in [0,1] from the image's top-left corner. */
export const NormPoint = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
export type NormPoint = z.infer<typeof NormPoint>;

export const LocationType = z.enum([
  "city",
  "town",
  "village",
  "district",
  "building",
  "region",
  "wilds",
  "island",
  "landmark",
  "dungeon",
  "waterway",
  "plane",
  "camp",
  "other",
]);
export type LocationType = z.infer<typeof LocationType>;

export const Location = z.object({
  ...base,
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  type: LocationType,
  description: z.string().default(""),
  /** Map the position belongs to. null + null coords = unplaced. */
  mapId: Id.nullable().default(null),
  position: NormPoint.nullable().default(null),
  parentLocationId: Id.nullable().default(null),
  imagePath: z.string().nullable().default(null),
  /** Episode where the location first enters the record (visit or mention). null = undated. */
  firstEpisodeId: Id.nullable().default(null),
  /** Why it is unplaced / where the notes put it, in words. Never coordinates. */
  positionNote: z.string().default(""),
  sourceRefs: z.array(SourceRef).default([]),
});
export type Location = z.infer<typeof Location>;

/** A change to a location that takes effect at an episode (rename, state, move). */
export const LocationChange = z.object({
  ...base,
  locationId: Id,
  episodeId: Id,
  sequence: z.number().int().default(0),
  name: z.string().nullable().default(null),
  state: z.string().nullable().default(null),
  /** New position, if known. */
  position: NormPoint.nullable().default(null),
  /** Position changed but the new one is unknown: show "updated position needed". */
  positionUnknown: z.boolean().default(false),
  /** Position should follow another location (e.g. Skyrend above Fallcrest). */
  anchoredToLocationId: Id.nullable().default(null),
  note: z.string().default(""),
  sourceRefs: z.array(SourceRef).default([]),
});
export type LocationChange = z.infer<typeof LocationChange>;

export const Episode = z.object({
  ...base,
  /** Position in source order; drives all timeline logic. */
  order: z.number().int().positive(),
  /** Original label exactly as written ("Episode 36"). Not unique. */
  label: z.string(),
  number: z.number().int().nullable(),
  title: z.string(),
  summary: z.string().default(""),
  sourceFile: z.string(),
  lineStart: z.number().int(),
  lineEnd: z.number().int(),
  flags: z.array(z.string()).default([]),
  /** The session notes this episode was sorted from (so they're only sorted once). */
  fromNotesId: Id.optional(),
  /** When it was sorted from those notes: tonight's memories written before this went into it. */
  sortedAt: z.string().optional(),
  /** The day the table played it (YYYY-MM-DD, local), for episodes sorted from session notes. */
  playedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type Episode = z.infer<typeof Episode>;

/** Full original notes for an episode, preserved verbatim. */
export const EpisodeText = z.object({
  episodeId: Id,
  sourceFile: z.string(),
  lineStart: z.number().int(),
  text: z.string(),
  /** Corrected in the app: re-importing the notes then leaves it alone (src/domain/seedMerge.ts). */
  editedByUser: z.boolean().optional(),
  updatedAt: z.string().optional(),
});
export type EpisodeText = z.infer<typeof EpisodeText>;

/** One recorded stop. Locations can have many visits. */
export const Visit = z.object({
  ...base,
  locationId: Id,
  episodeId: Id,
  /** Order within the episode (1 = first stop). */
  sequence: z.number().int().positive(),
  note: z.string().default(""),
  sourceRefs: z.array(SourceRef).default([]),
});
export type Visit = z.infer<typeof Visit>;

export const EventKind = z.enum(["event", "encounter", "discovery", "battle", "departure"]);
export const Event = z.object({
  ...base,
  episodeId: Id,
  locationId: Id.nullable().default(null),
  sequence: z.number().int().default(0),
  kind: EventKind.default("event"),
  title: z.string(),
  summary: z.string().default(""),
  characterIds: z.array(Id).default([]),
  loreIds: z.array(Id).default([]),
  sourceRefs: z.array(SourceRef).default([]),
});
export type CampaignEvent = z.infer<typeof Event>;

export const Certainty = z.enum(["fact", "rumor", "theory", "vision"]);
export type Certainty = z.infer<typeof Certainty>;

/** A dated statement about a character or lore entry. History is appended, never overwritten. */
export const Fact = z.object({
  id: Id,
  text: z.string(),
  episodeId: Id.nullable().default(null),
  locationId: Id.nullable().default(null),
  certainty: Certainty.default("fact"),
  characterIds: z.array(Id).default([]),
  loreIds: z.array(Id).default([]),
  sourceRefs: z.array(SourceRef).default([]),
});
export type Fact = z.infer<typeof Fact>;

export const Relationship = z.object({
  characterId: Id,
  label: z.string(),
  episodeId: Id.nullable().default(null),
});

/** Something a player's character is after. Resolved goals stay, crossed out. */
export const Goal = z.object({
  id: Id,
  text: z.string().min(1).max(500),
  done: z.boolean().default(false),
});
export type Goal = z.infer<typeof Goal>;

const Score = z.number().int().min(0).max(40);

/** One spell as the table needs it: when, how far, and what it asks of the target. */
export const SheetSpell = z.object({
  name: z.string().max(80),
  level: z.number().int().min(0).max(9),
  /** "class": prepared; "always": always prepared (oath, domain); otherwise where it comes from. */
  source: z.enum(["class", "always", "item", "feat", "race", "background"]),
  time: z.string().max(30),
  range: z.string().max(40),
  duration: z.string().max(40),
  concentration: z.boolean(),
  ritual: z.boolean(),
  /** "attack", "Wis save", or "". */
  roll: z.string().max(20),
  /** Free casts without a slot, e.g. 1 per Long Rest. */
  free: z.object({ uses: z.number().int().min(1).max(99), reset: z.string().max(20) }).nullable(),
});
export type SheetSpell = z.infer<typeof SheetSpell>;

/** The summary of a D&D Beyond character the atlas keeps (see ddbSheet.ts). Null stats are "see the sheet". */
export const SheetStats = z.object({
  name: z.string().max(200),
  species: z.string().max(200).default(""),
  classes: z.array(z.object({ name: z.string().max(100), subclass: z.string().max(100).default(""), level: z.number().int().min(0).max(30) })).max(12),
  level: z.number().int().min(0).max(30),
  abilities: z.object({ str: Score, dex: Score, con: Score, int: Score, wis: Score, cha: Score }),
  maxHp: z.number().int().min(0).max(9999).nullable(),
  ac: z.number().int().min(0).max(60).nullable(),
  speed: z.number().int().min(0).max(500).nullable(),
  proficiency: z.number().int().min(0).max(10),
  avatarUrl: z.string().max(500).nullable(),
  // Combat numbers. Defaults keep stats saved before these existed readable.
  saves: z.array(z.object({ ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]), mod: z.number().int(), prof: z.boolean() })).max(6).default([]),
  skills: z
    .array(z.object({ name: z.string().max(40), ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]), mod: z.number().int(), prof: z.enum(["none", "half", "proficient", "expertise"]) }))
    .max(18)
    .default([]),
  initiative: z.number().int().nullable().default(null),
  passivePerception: z.number().int().nullable().default(null),
  /** One entry per spellcasting class: "Paladin · Cha · DC 16 · +8". */
  spellcasting: z.array(z.object({ className: z.string().max(100), ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]), dc: z.number().int(), attack: z.number().int() })).max(6).default([]),
  /** Slots per spell level (1st first), for a single spellcasting class; empty when unknown. */
  spellSlots: z.array(z.number().int().min(0).max(9)).max(9).default([]),
  /** Class and subclass features up to the character's level, bookkeeping entries left out. */
  features: z.array(z.object({ name: z.string().max(80), level: z.number().int().min(0).max(30) })).max(40).default([]),
  /** Attacks with the Attack action (Extra Attack makes it 2). */
  attacksPerAction: z.number().int().min(1).max(5).default(1),
  /** Equipped weapons: "+10", "1d4+7 piercing", "5 ft. · thrown 20/60". */
  attacks: z
    .array(z.object({ name: z.string().max(80), toHit: z.number().int(), damage: z.string().max(60), range: z.string().max(40), properties: z.array(z.string().max(30)).max(10) }))
    .max(20)
    .default([]),
  /** Actions, bonus actions, reactions and other abilities, with their uses. */
  actions: z
    .array(z.object({ name: z.string().max(80), kind: z.enum(["action", "bonus", "reaction", "other"]), uses: z.number().int().min(0).max(999).nullable(), reset: z.string().max(20) }))
    .max(50)
    .default([]),
  spells: z.array(SheetSpell).max(100).default([]),
});
export type SheetStats = z.infer<typeof SheetStats>;

/** A Kin character's D&D Beyond sheet: the link, and the last stats pulled from it. */
export const CharacterSheet = z.object({
  url: z.string().max(300),
  ddbId: z.string().regex(/^\d{1,12}$/),
  stats: SheetStats.nullable().default(null),
  fetchedAt: z.string().nullable().default(null),
  /** SHEET_VERSION of the code that read `stats`; null for sheets saved before versions existed. */
  version: z.number().int().nullable().default(null),
});
export type CharacterSheet = z.infer<typeof CharacterSheet>;

export const Character = z.object({
  ...base,
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  kind: z.enum(["party", "npc", "deity", "creature"]),
  /** Travels with the Kin (Meep, Fenrir): shown among The Kin on the Characters page. */
  companion: z.boolean().default(false),
  portraitPath: z.string().nullable().default(null),
  description: z.string().default(""),
  affiliations: z.array(Id).default([]),
  relationships: z.array(Relationship).default([]),
  /** Non-empty when the identity is uncertain (possible duplicate, conflicting details). */
  identityFlag: z.string().default(""),
  notes: z.string().default(""),
  /** Written by the player who plays this character: who they are, in the player's voice. */
  ownWords: z.string().max(20000).default(""),
  /** The player's own list of what the character is chasing. */
  goals: z.array(Goal).max(50).default([]),
  /** The player's D&D Beyond sheet, linked and (when public) summarized. */
  sheet: CharacterSheet.nullable().default(null),
  facts: z.array(Fact).default([]),
  sourceRefs: z.array(SourceRef).default([]),
});
export type Character = z.infer<typeof Character>;

export const LoreKind = z.enum(["faction", "artifact", "mystery", "discovery", "thread", "deity", "place-lore"]);
export type LoreKind = z.infer<typeof LoreKind>;

export const Lore = z.object({
  ...base,
  kind: LoreKind,
  title: z.string(),
  aliases: z.array(z.string()).default([]),
  summary: z.string().default(""),
  /** Dated beats. For threads these are the steps followed across episodes and places. */
  facts: z.array(Fact).default([]),
  relatedLoreIds: z.array(Id).default([]),
  characterIds: z.array(Id).default([]),
  locationIds: z.array(Id).default([]),
  identityFlag: z.string().default(""),
  sourceRefs: z.array(SourceRef).default([]),
});
export type Lore = z.infer<typeof Lore>;

/** A fight the DM saved from the initiative tracker: who the party faced and how it went. */
export const FightSummary = z.object({
  /** Enemies by name, with how many there were and how many were brought to 0 HP. */
  foes: z.array(z.object({ name: z.string().min(1).max(120), count: z.number().int().positive(), defeated: z.number().int().min(0) })).default([]),
  /** Lair actions, by the name the DM gave them. */
  lairs: z.array(z.string().max(120)).default([]),
  rounds: z.number().int().min(0),
  /** The party members who fought, and those who dropped to 0 HP at some point. */
  characterIds: z.array(Id).default([]),
  downedIds: z.array(Id).default([]),
  /** The DM's one line on how it ended ("They fled into the marsh"). */
  outcome: z.string().max(500).default(""),
});
export type FightSummary = z.infer<typeof FightSummary>;

/** Player-added memory. episodeId null = no historical episode (shown as "undated"). */
export const Note = z.object({
  ...base,
  /** A memory (a quick jot), the note taker's running notes for a whole session, a saved fight, or the DM's goal for tonight. */
  kind: z.enum(["memory", "session", "fight", "goal"]).default("memory"),
  /** Fights only. The body holds the same fight as one readable line. */
  fight: FightSummary.optional(),
  /** Session notes only: still being written, or the note taker pressed "Done for tonight". */
  status: z.enum(["writing", "done"]).default("writing"),
  /** Session notes can run long (a busy night is 10–20k characters). */
  body: z.string().min(1).max(200000),
  authorName: z.string().default(""),
  authorId: z.string().nullable().default(null),
  /** The character the author plays, stamped by the database when the memory is written. */
  authorCharacterId: Id.nullable().default(null),
  locationId: Id.nullable().default(null),
  episodeId: Id.nullable().default(null),
  characterId: Id.nullable().default(null),
  loreId: Id.nullable().default(null),
  /** Only its author sees it (enforced by the database once shared). */
  private: z.boolean().default(false),
  createdAt: z.string(),
});
export type Note = z.infer<typeof Note>;

export const ImportQuestion = z.object({
  ...base,
  topic: z.enum(["numbering", "identity", "spelling", "location", "continuity", "missing"]),
  title: z.string(),
  detail: z.string(),
  sourceRefs: z.array(SourceRef).default([]),
  relatedIds: z.array(Id).default([]),
  status: z.enum(["open", "resolved", "dismissed"]).default("open"),
  resolution: z.string().default(""),
});
export type ImportQuestion = z.infer<typeof ImportQuestion>;

/** Everything a campaign contains, keyed by collection. */
export const CampaignData = z.object({
  campaign: Campaign,
  maps: z.array(MapDef),
  locations: z.array(Location),
  locationChanges: z.array(LocationChange),
  episodes: z.array(Episode),
  episodeTexts: z.array(EpisodeText),
  visits: z.array(Visit),
  events: z.array(Event),
  characters: z.array(Character),
  lore: z.array(Lore),
  notes: z.array(Note),
  importQuestions: z.array(ImportQuestion),
});
export type CampaignData = z.infer<typeof CampaignData>;

export type CollectionKey = Exclude<keyof CampaignData, "campaign">;
export const COLLECTIONS: CollectionKey[] = [
  "maps",
  "locations",
  "locationChanges",
  "episodes",
  "episodeTexts",
  "visits",
  "events",
  "characters",
  "lore",
  "notes",
  "importQuestions",
];

/** Collections whose records carry `id`. episodeTexts are keyed by episodeId. */
export const keyOf = (collection: CollectionKey, record: Record<string, unknown>): string =>
  String(collection === "episodeTexts" ? record.episodeId : record.id);
