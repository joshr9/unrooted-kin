// Characters from the notes. No portraits are supplied, so none are set.
// Clear spelling variants are aliases. Uncertain identities carry `identityFlag`
// and a matching review question instead of being silently merged.
import type { z } from "zod";
import type { Character as CharacterSchema } from "@/domain/schema";
import { ref } from "./helpers";

type Ch = z.input<typeof CharacterSchema>;
type FactIn = NonNullable<Ch["facts"]>[number];

const c = (id: string, name: string, kind: Ch["kind"], description: string, extra: Partial<Ch> = {}): Ch => ({
  id,
  name,
  kind,
  description,
  origin: "source",
  ...extra,
});

let factSeq = 0;
/** A dated fact; later facts never overwrite earlier ones. */
const f = (
  episodeId: string,
  line: number,
  text: string,
  extra: Partial<FactIn> = {},
): FactIn => ({ id: `fact-${++factSeq}`, episodeId, text, sourceRefs: [ref(episodeId, line)], ...extra });

export const CHARACTERS: Ch[] = [
  // ── The Unrooted Kin ───────────────────────────────────────────────────────
  c("ash", "Ash", "party", "Red-scaled dragonborn barbarian raised by dwarves, last of his tribe, hunting the brown-cloaked cult that took his mother and sister.", {
    aliases: ["Ashe"],
    affiliations: ["unrooted-kin", "argent-accord"],
    relationships: [
      { characterId: "symon", label: "Friend; the wizard helping him search" },
      { characterId: "ha-amuh", label: "Father (died in the raid)" },
      { characterId: "ash-mother", label: "Mother (taken)" },
      { characterId: "ash-sister", label: "Sister (taken)" },
      { characterId: "yeti", label: "Dwarf who took him in" },
    ],
    facts: [
      f("ep-10", 112, "Tells the Kin a cult of brown cloaks made him the last of his tribe."),
      f("ep-14", 188, "In his memory, his father pushed a blue substance into his wound and charged him to find his mother and sister."),
      f("ep-40", 914, "Forges the 7-foot Runechain Cleaver with Lysander Halloway.", { loreIds: ["guttrender"] }),
      f("ep-47", 1177, "Deck of fates: walking speed +10 ft, immune to acid, a level of exhaustion; scales take a neon-green tint."),
      f("ep-50", 143, "Guttrender is stolen at the Hallowed Hearth.", { loreIds: ["guttrender"] }),
      f("ep-51", 195, "Killed by Brown Cloak assassins; Luna revives him with Revivify.", { characterIds: ["luna"] }),
    ],
    sourceRefs: [ref("ep-01", 5)],
  }),
  c("amedia", "Amedia", "party", "Tiefling sorcerer, later bard, from Solarae; Luna's best friend.", {
    aliases: ["Har'Val", "Willow", "Amedia Emphyrer"],
    affiliations: ["unrooted-kin", "argent-accord"],
    relationships: [
      { characterId: "valen", label: "Love interest; killed her while possessed" },
      { characterId: "osric-gorgefather", label: "Half-brother who gave her his soul" },
      { characterId: "luna", label: "Best friend" },
      { characterId: "jorgen", label: "Father (named in ep. 45)" },
    ],
    notes: "Emphyrer is recorded as her former last name (ep. 5).",
    facts: [
      f("ep-05", 51, "Emphyrer is her former last name; she asks Lyra to look into it in Stormhaven quietly."),
      f("ep-21", 332, "Dies in the Forgotten Tomb at a possessed Valen's hand, after defeating Tao Zoroth."),
      f("ep-23", 370, "Revived when Osric gives her his soul; gains the power of the bard."),
      f("ep-24", 376, "Says she is a true daughter of the deceased Father."),
      f("ep-47", 1169, "Deck of fates: a Dire Wolf for 16 days, then permanently bark-skinned (“tree wolf”)."),
      f("ep-48", 1203, "Transforms into a pink-maned cherry-wood unicorn."),
      f("ep-50", 153, "A 3500-gold ritual restores her tiefling form."),
    ],
    sourceRefs: [ref("ep-01", 5)],
  }),
  c("luna", "Luna", "party", "White-haired, antlered druid with wolves; a fragment of the Hollowed Sky's seeker who first saw past the stars.", {
    aliases: ["Emu'Nah"],
    affiliations: ["unrooted-kin", "argent-accord", "hollowed-sky"],
    relationships: [
      { characterId: "fenrir", label: "Familiar" },
      { characterId: "callum", label: "Protector across her lives" },
      { characterId: "amedia", label: "Best friend" },
      { characterId: "bassius", label: "Gave her a galaxy rose" },
    ],
    facts: [
      f("ep-10", 122, "The Heartseed's spirit gives her a seed: she can speak with plants."),
      f("ep-19", 281, "Chosen by the Elder Twist to bring magic to four lands."),
      f("ep-28", 481, "Gains fire resistance after the pact with Zenith."),
      f("ep-37-b", 801, "Attunes to the Forgotten Banner and can speak with the dead."),
      f("ep-44", 1080, "Remembers being the seeker of the Hollowed Sky, made to forget; lived ~900 years of lives as others.", { certainty: "vision" }),
      f("ep-44", 1082, "Gains the spell Starsight."),
      f("ep-47", 1179, "Deck of fates: telepathy with any creature within 90 feet."),
    ],
    sourceRefs: [ref("ep-01", 7)],
  }),
  c("leo", "Leo Rayewood", "party", "Greatsword fighter turned warlock of the sea; voracious reader of smut.", {
    aliases: ["Leo", "Dy'Agg"],
    affiliations: ["unrooted-kin", "argent-accord"],
    relationships: [{ characterId: "sovereign", label: "Patron" }],
    facts: [
      f("ep-12", 140, "Dragged into the sea; chooses to become a warlock rather than die.", { loreIds: ["leo-patron"] }),
      f("ep-37-a", 753, "Frees Sovereign rather than switch his patron to Corealia.", { loreIds: ["leo-patron"] }),
      f("ep-46", 1163, "Deck of fates: Map, Ooze, Stairway — receives a Nine Lives Stealer greatsword."),
      f("ep-50", 139, "Attunes to the last page of his life-book; it becomes the longsword Fate's Razor.", { loreIds: ["fates-razor"] }),
    ],
    sourceRefs: [ref("ep-01", 7)],
  }),
  c("dorian", "Dorian", "party", "Tall paladin, once a Thorn Warden, searching for his sister and the truth about his parents and the Hollow King.", {
    aliases: ["Gilo Bor", "Dorian Bane"],
    affiliations: ["unrooted-kin", "argent-accord", "verdant-spiral"],
    relationships: [
      { characterId: "amara", label: "Sister" },
      { characterId: "remelda", label: "Mother (named in ep. 31)" },
      { characterId: "bruco", label: "Father (named in ep. 31)" },
    ],
    notes: "Surname inferred from “The Banes hunted darkness” (ep. 31); not stated outright.",
    identityFlag: "Surname “Bane” is inferred from ep. 31, not stated as his name.",
    facts: [
      f("ep-01", 9, "Thorn Warden; denied leave to search for his sister Amara, missing three years."),
      f("ep-01", 9, "Long white locks.", { certainty: "fact" }),
      f("ep-33", 601, "Cuts his hair to above his shoulders and throws the ponytail into the forge."),
      f("ep-47", 1173, "Petrified by the deck; restored by Valen and given black bat wings."),
      f("ep-52", 293, "Casts out the darkness within him; hair turns back to white.", { loreIds: ["thread-dorian-family"] }),
      f("ep-52", 301, "No longer multiclass — a level 10 Paladin."),
    ],
    sourceRefs: [ref("ep-01", 9)],
  }),
  c("bassius", "Djoe Bassius", "party", "Rock-gnome DJ and artificer on his first world tour; creator of Meep, winner of the Maker Trials.", {
    aliases: ["Bassius", "Djoe"],
    affiliations: ["unrooted-kin"],
    relationships: [{ characterId: "meep", label: "Creator" }, { characterId: "luna", label: "Has a crush on her (per Luna)" }],
    facts: [
      f("ep-35", 672, "Plays the Pyresong amphitheater; defuses a bomb with Luna."),
      f("ep-41", 963, "Brings Meep, the first homunculus, to life."),
      f("ep-42", 977, "Wins the Maker Trials and ascends to Skyrend."),
      f("ep-47", 1183, "Deck of fates: all ability scores +1, one inch taller."),
    ],
    sourceRefs: [ref("ep-35", 672)],
  }),
  c("meep", "Meep", "creature", "Bassius's homunculus: purple cosmic moss over a Star Iron dragon body, a clockwork heart, butterfly-sized wings. Telepathically linked to Bassius.", {
    aliases: ["the Meeper"],
    companion: true,
    facts: [f("ep-41", 965, "Animated."), f("ep-49", 69, "Frees Bassius in the nightmare."), f("ep-50", 135, "Brought back to life by Bassius's artifice.")],
    sourceRefs: [ref("ep-41", 965)],
  }),
  c("fenrir", "Fenrir", "creature", "Luna's wolf familiar.", { companion: true, sourceRefs: [ref("ep-04", 37)] }),
  c("symon", "Symon Severith", "npc", "Ash's wizard friend: slight, British-accented, Harry Potter meets Indiana Jones. Researcher.", {
    aliases: ["Symon", "Simon"],
    relationships: [{ characterId: "ash", label: "Friend" }],
    facts: [f("ep-13", 164, "Rescued from the cultists' dais."), f("ep-30", 519, "Freed from the Pit.")],
    sourceRefs: [ref("ep-14", 176)],
  }),

  // ── Glimmerbloom ───────────────────────────────────────────────────────────
  c("orlin", "Orlin", "npc", "Bartender of the Mossy Mug; “O” of the resistance; later on Glimmerbloom's council.", { affiliations: ["wild-growth"], sourceRefs: [ref("ep-01", 11), ref("ep-02", 27), ref("ep-20", 308)] }),
  c("lyra", "Lyra Vaelen", "npc", "Purple tiefling apothecary born in Glimmerbloom; secretly Thorn Shadow, leader of the resistance; later Council Woman.", { aliases: ["Lyra", "Thorn Shadow"], affiliations: ["wild-growth"], sourceRefs: [ref("ep-02", 17), ref("ep-05", 49), ref("ep-20", 308)] }),
  c("allyria", "Allyria", "npc", "Elf researcher fired from the Bloomkeeper's Hall; later runs Freebloom Hall. Created the plant Hock.", { aliases: ["Allyriah"], sourceRefs: [ref("ep-02", 19), ref("ep-10", 110), ref("ep-20", 306)] }),
  c("brimble", "Dr. Brimble", "npc", "Bloomkeeper's Hall scientist experimenting on people with the Heartseed for Floravale. Killed by the Kin.", { sourceRefs: [ref("ep-05", 47), ref("ep-06", 59)] }),
  c("floravale", "Floravale", "deity", "Demigod ruler of Glimmerbloom whose power came from the Heartseed. Killed; reappears among the foes of the past in ep. 38.", { aliases: ["Floravelle"], affiliations: ["verdant-spiral"], sourceRefs: [ref("ep-06", 59), ref("ep-10", 118), ref("ep-37-b", 795)] }),
  c("quinneth", "Quinneth", "npc", "Attacked the city center alongside Floravale.", { sourceRefs: [ref("ep-08", 94)] }),
  c("lyric", "Lyric", "creature", "Pixie guarding the Heartseed chamber.", { sourceRefs: [ref("ep-08", 94)] }),
  c("tharos", "Tharos", "npc", "Leader of the Thorn Wardens who refused Dorian's leave.", {
    aliases: ["Thanos"],
    affiliations: ["verdant-spiral"],
    identityFlag: "Ep. 1 names the Warden leader Tharos; ep. 5 says “we killed Thanos”. Probably the same person, but the killing itself isn't in the notes.",
    sourceRefs: [ref("ep-01", 9), ref("ep-05", 49)],
  }),
  c("abagail", "Abagail", "npc", "Human bartender at the Mossy Mug.", { sourceRefs: [ref("ep-02", 17)] }),
  c("gretta", "Gretta", "npc", "Argent Accord assistant in Glimmerbloom.", { aliases: ["Greta"], affiliations: ["argent-accord"], sourceRefs: [ref("ep-06", 63), ref("ep-10", 106), ref("ep-20", 298)] }),
  c("stella", "Stella", "npc", "Little wizard girl beaten in the Accord trial.", { sourceRefs: [ref("ep-05", 43)] }),
  c("roberto", "Roberto", "npc", "Merchant; runs the Blossom Bizarre and joins Glimmerbloom's new board for commerce.", { sourceRefs: [ref("ep-10", 106), ref("ep-12", 132)] }),
  c("dusk", "Dusk", "npc", "Gnome enchanter at Glowstone Trinkets.", { sourceRefs: [ref("ep-12", 134)] }),
  c("sugar-fist", "Sugar Fist", "npc", "Buff dwarven woman running Bakeries and Bruises.", { sourceRefs: [ref("ep-06", 67)] }),
  c("cedric", "Cedric", "npc", "Firbolg at a temple in the Thornvale Wilds.", { sourceRefs: [ref("ep-12", 136)] }),
  c("rosalinde", "Rosalinde", "npc", "The Argent Accord's alchemist and tattooer at Ink & Ether.", { affiliations: ["argent-accord"], sourceRefs: [ref("ep-20", 302)] }),
  c("amara", "Amara", "npc", "Dorian's sister, taken by Thorn Wardens as a teen, raised by three witches, tethered to the Elder Twist. Later teaches in Glimmerbloom.", {
    relationships: [{ characterId: "dorian", label: "Brother" }],
    facts: [
      f("ep-01", 9, "Missing for three years (per Dorian)."),
      f("ep-17", 252, "Underveil says she is alive and powerful in the Umbramarsh.", { certainty: "rumor" }),
      f("ep-18", 263, "Found beneath the Elder Twist."),
      f("ep-22", 344, "Thriving in Glimmerbloom as a teacher."),
    ],
    identityFlag: "Ep. 1 says missing 3 years; ep. 17 says Dorian's hair has grown for 10 years and she left the Elder Twist 10 years ago.",
    sourceRefs: [ref("ep-01", 9), ref("ep-18", 265)],
  }),
  c("valen", "Valen", "npc", "Argent Accord champion haunted by the Forgotten Tomb; killed Amedia while possessed; later does penance with Lyn's nomads.", {
    aliases: ["Veylan"],
    affiliations: ["argent-accord"],
    relationships: [{ characterId: "amedia", label: "Love interest" }, { characterId: "sera-dine", label: "Squadmate who died saving him" }],
    identityFlag: "“Veylan” (ep. 4) is very likely Valen, but the notes never say so.",
    facts: [
      f("ep-10", 108, "Asks Amedia, off the record, to help find Sera Dine."),
      f("ep-21", 332, "Possessed, kills Amedia."),
      f("ep-38", 848, "Admits it was his hand; doing penance."),
      f("ep-47", 1193, "Restores Dorian with Greater Restoration."),
    ],
    sourceRefs: [ref("ep-04", 39), ref("ep-07", 86)],
  }),
  c("sera-dine", "Sera Dine", "npc", "Valen's squadmate who died saving him in the Forgotten Tomb; had a cracked emerald like his.", { sourceRefs: [ref("ep-10", 108)] }),
  c("osric-dockmaster", "Osric (dock master)", "npc", "Dock master of Thornvale on the Moonfall Strait; Ash paid him to watch for news. Father of Maelle.", {
    identityFlag: "Shares a name with Osric Gorgefather (Hell, ep. 21). Treated as different people.",
    sourceRefs: [ref("ep-10", 112), ref("ep-12", 138)],
  }),
  c("maelle", "Maelle", "npc", "Osric's daughter, a ship captain who sailed the Kin to the Withers and Wavecradle.", { sourceRefs: [ref("ep-13", 144), ref("ep-15", 196)] }),
  c("ha-amuh", "Ha'Amuh", "npc", "Ash's father, killed in the brown-cloak raid.", { sourceRefs: [ref("ep-14", 182), ref("ep-14", 188)] }),
  c("ash-mother", "Ash's mother", "npc", "Taken by the brown cloaks. Unnamed in the notes.", { sourceRefs: [ref("ep-14", 188)] }),
  c("ash-sister", "Ash's sister", "npc", "Taken by the brown cloaks. Unnamed in the notes.", { sourceRefs: [ref("ep-14", 188)] }),
  c("yeti", "Yeti", "npc", "Dwarf who took the young Ash in.", { sourceRefs: [ref("ep-14", 190)] }),

  // ── Wavecradle ─────────────────────────────────────────────────────────────
  c("sophie", "Sophie Tidesgrace", "npc", "Young sailor; captained “Kinnected by the Tide”.", { sourceRefs: [ref("ep-15", 200)] }),
  c("aurelian", "Aurelian Tideborne", "npc", "Royal of Wavecradle with a stone and a gentle form of control; cringey lute player; lost the battle of the bands to the Kin.", {
    aliases: ["Aurelian Tideborn", "the salt born"],
    facts: [
      f("ep-10", 118, "Lyra names the salt-born leader of Wavecradle as a god that needs killing.", { certainty: "rumor" }),
      f("ep-15", 204, "Presents the Blooming Tide Cup."),
      f("ep-24", 382, "Possesses a stone the Dirgian Targe wants.", { loreIds: ["the-stones"] }),
      f("ep-26", 423, "Heals Luna and Ash, invites Amedia to a party."),
      f("ep-26", 442, "Loses the battle of the bands and offers the Kin their prize."),
    ],
    sourceRefs: [ref("ep-15", 204)],
  }),
  c("hilda", "Hilda Honeyspin", "npc", "Small halfling campaign manager for the Kin, working for the Dirgian Targe.", { affiliations: ["dirgian-targe"], sourceRefs: [ref("ep-24", 382), ref("ep-27", 447)] }),
  c("jarreth", "Jarreth Vey", "npc", "Older human man who guided the Kin through the Festival of the Drowned tournament.", { sourceRefs: [ref("ep-25", 411)] }),
  c("nev", "Nev Lacewing", "npc", "Copper dragonborn enforcer; her name was on the killers' list.", { sourceRefs: [ref("ep-17", 236), ref("ep-18", 257)] }),
  c("underveil", "Magistrate Kastille Underveil", "npc", "Rich magistrate who knew everything about the Kin and introduced the Dirgian Targe.", {
    aliases: ["Underveil"],
    affiliations: ["dirgian-targe"],
    identityFlag: "Possibly the same person as Castelle, “leader of the Dirgian Targe” (ep. 34) — similar name, not confirmed.",
    sourceRefs: [ref("ep-17", 236), ref("ep-17", 246)],
  }),
  c("castelle", "Castelle", "npc", "Leader of the Dirgian Targe; sent a shadow raven in ep. 34.", {
    affiliations: ["dirgian-targe"],
    identityFlag: "Possibly Kastille Underveil (spelling variant?). Not merged.",
    sourceRefs: [ref("ep-35", 666)],
  }),
  c("joren-bladethorn", "Captain Joren Bladethorn", "npc", "Argent Accord captain of the Rank Battle; “Blade”.", { aliases: ["Blade"], affiliations: ["argent-accord"], sourceRefs: [ref("ep-16", 222), ref("ep-17", 234)] }),
  c("lyndie", "Lyndie", "npc", "Accord weaponry shopkeeper who sold Amedia the Staff of Sundering.", { sourceRefs: [ref("ep-16", 218)] }),
  c("ink", "Ink", "npc", "Accord receptionist in Wavecradle.", { sourceRefs: [ref("ep-16", 216)] }),
  c("korra", "Korra", "npc", "Half-orc wizard at Staves & Babes who identified items.", { sourceRefs: [ref("ep-16", 229)] }),
  c("fenn-halfling", "Fenn (charter captain)", "npc", "Old halfling who chartered the boat to the Umbramarsh.", {
    identityFlag: "Shares a name with Fenn the dwarf blacksmith (ep. 19). Treated as different people.",
    sourceRefs: [ref("ep-18", 259)],
  }),
  c("fenn-smith", "Fenn (blacksmith)", "npc", "Dwarf blacksmith at Glimmerbloom's Forge, with Famm.", {
    identityFlag: "Shares a name with Fenn the halfling captain (ep. 17).",
    sourceRefs: [ref("ep-20", 310)],
  }),

  // ── Forgotten Tomb & Hell ──────────────────────────────────────────────────
  c("tao-zoroth", "Tao Zoroth", "creature", "The Echo Devourer, a legendary nightmare in the Forgotten Tomb.", { aliases: ["the Echo Devourer"], sourceRefs: [ref("ep-21", 330)] }),
  c("osric-gorgefather", "Osric Gorgefather", "npc", "Confident tiefling son of Father; gave Amedia his soul and took Hell's throne.", {
    relationships: [{ characterId: "father", label: "Son" }, { characterId: "amedia", label: "Half-sister" }],
    identityFlag: "Shares a name with Osric the dock master. Treated as different people.",
    sourceRefs: [ref("ep-22", 350), ref("ep-23", 370)],
  }),
  c("volzan", "Volzan", "npc", "Ferryman to Hell.", { sourceRefs: [ref("ep-22", 350)] }),
  c("aspen", "Aspen", "npc", "Dwarf door-keeper in Hell.", { sourceRefs: [ref("ep-22", 354)] }),
  c("melinda", "Melinda", "npc", "Elven woman in the House of Lost Dreams who didn't toast Father.", { sourceRefs: [ref("ep-22", 356)] }),
  c("father", "Father", "deity", "Omnipresent ruler of Hell; Osric's father and, per Amedia, hers. Killed by Dorian.", {
    identityFlag: "Amedia's father is also called Extos (ep. 38) and Jorgen (ep. 45). Whether these are the same is unresolved.",
    sourceRefs: [ref("ep-22", 358), ref("ep-23", 368), ref("ep-24", 376)],
  }),
  c("garreth", "Garreth", "npc", "Osric's sorcerer sibling.", { sourceRefs: [ref("ep-23", 362)] }),
  c("faline", "Faline", "npc", "Osric's sibling, an archer without innate magic.", { sourceRefs: [ref("ep-23", 364)] }),
  c("boris", "Boris", "npc", "Osric's feral tiefling sibling.", { sourceRefs: [ref("ep-23", 364)] }),

  // ── Embercradle & Pyresong ─────────────────────────────────────────────────
  c("zenith", "Zenith", "deity", "Deity of rage within the Embercradle volcano; agreed to trust Luna.", { sourceRefs: [ref("ep-28", 455), ref("ep-28", 481)] }),
  c("solma", "Solma", "deity", "The flame sovereign of Pyresong, in armor of eternal flame. Killed by the Kin; returns among the foes of the past.", {
    affiliations: ["ashen-vale"],
    facts: [
      f("ep-31", 527, "Nyrix thinks he is plotting with or against Vaelstrom.", { certainty: "rumor" }),
      f("ep-34", 632, "Freid believes a force is controlling him and he is preparing for war.", { certainty: "theory" }),
      f("ep-34", 656, "Killed by Amedia's icicle javelin."),
      f("ep-37-b", 797, "Reappears among the foes of the past and self-destructs."),
    ],
    sourceRefs: [ref("ep-29", 493)],
  }),
  c("nyrix", "Nyrix Coalshadow", "npc", "One-horned, charcoal tiefling boss of the Smoking Veil's sub-bar; Symon's research associate.", { sourceRefs: [ref("ep-30", 511), ref("ep-31", 527)] }),
  c("seraphi", "Seraphi", "npc", "Human librarian-type at Pyresong's Argent Accord; shared leads on Kalis's sabotage.", { affiliations: ["argent-accord"], sourceRefs: [ref("ep-29", 495), ref("ep-33", 589)] }),
  c("kalis", "Kalis Brant", "npc", "150-year-old dwarf at the Pyresong Accord, suspected of secretly taking Ashen Vale requests.", { affiliations: ["argent-accord"], sourceRefs: [ref("ep-29", 495), ref("ep-33", 589)] }),
  c("crag", "Crag", "npc", "Dark green half-orc forgemaster of the Pyresong Accord; made the Kin's armor and Odin's Fury.", { affiliations: ["argent-accord"], sourceRefs: [ref("ep-29", 497), ref("ep-33", 591)] }),
  c("grimhorn", "Grimhorn", "npc", "Gnome running the mining company; hired the Kin for Glow Crystal.", { sourceRefs: [ref("ep-32", 539)] }),
  c("freid", "Freid", "npc", "Ashen Vale guard who helped the Kin infiltrate Solma's palace; partner of Gravel.", { aliases: ["Fried", "FreId"], affiliations: ["ashen-vale"], sourceRefs: [ref("ep-34", 632), ref("ep-34", 642)] }),
  c("gravel", "Gravel", "npc", "Ashen Vale guard; Freid's love.", { affiliations: ["ashen-vale"], sourceRefs: [ref("ep-34", 642)] }),
  c("erasmus", "Erasmus", "npc", "Brown-cloaked wizard who escaped when Solma died; likely made the bomb for his wife Avalla.", { affiliations: ["brown-cloaks"], sourceRefs: [ref("ep-34", 656), ref("ep-35", 698)] }),
  c("avalla", "Avalla", "npc", "Brown-cloaked mage Ash killed in Solma's throne room.", { affiliations: ["brown-cloaks"], sourceRefs: [ref("ep-35", 698)] }),
  c("vaelstrom", "Vaelstrom the Living Thunder", "deity", "Ruler of Stormhaven.", { sourceRefs: [ref("ep-31", 527)] }),

  // ── Seiros & Banner Lands ──────────────────────────────────────────────────
  c("sovereign", "Sovereign Seiros", "deity", "Heir of the tide-blessed Seiros family, turned into a black-and-gold Kraken and chained to the sea floor by his sister. Leo's patron.", { aliases: ["Sovreign", "the Tideborne Sovereign"], sourceRefs: [ref("ep-36-a", 713), ref("ep-37-a", 749)] }),
  c("corealia", "Corealia Seiros", "deity", "Sovereign's sister; a white-and-emerald Kraken who ravaged Seiros's fleets. Destroyed.", { aliases: ["Coraleia", "Corealia"], sourceRefs: [ref("ep-37-a", 733), ref("ep-37-a", 759)] }),
  c("callum", "Sir Callum Vale", "npc", "Last and first knight of the Hollowed Sky Order; protected Luna across her lives. Held the banner in death.", {
    affiliations: ["hollowed-sky"],
    sourceRefs: [ref("ep-37-b", 801), ref("ep-44", 1080)],
  }),
  c("extos", "Extos", "npc", "Named as Amedia's father among the foes of the past; killed by Luna. Last word: “daughter”.", {
    identityFlag: "May be the same as Father (Hell) — he appears among foes the Kin already fought. Not merged.",
    sourceRefs: [ref("ep-37-b", 793), ref("ep-37-b", 799)],
  }),
  c("forgotten-one", "The Forgotten One", "creature", "Called “Amedia's murderer” among the foes of the past; Bassius blew its head off.", {
    identityFlag: "Possibly Tao Zoroth (the creature present at Amedia's death). Not merged.",
    sourceRefs: [ref("ep-37-b", 793)],
  }),

  // ── Fallcrest & Skyrend ────────────────────────────────────────────────────
  c("lyn", "Lyn", "npc", "Regal nomad leader adorned in stones; leads the encampment near Fallcrest.", { sourceRefs: [ref("ep-38", 836)] }),
  c("tomas", "Tomas", "npc", "Artificer guild member who explained the Maker Trials and fixed Meep's scribe.", { sourceRefs: [ref("ep-39", 872), ref("ep-41", 963)] }),
  c("gremelda", "Gremelda", "npc", "Elf judge assigned to Bassius in the Maker Trials.", { sourceRefs: [ref("ep-40", 927)] }),
  c("squishheart", "Mayor Falladin Squishheart", "npc", "Beloved mayor of Fallcrest.", { aliases: ["Falladin SquishHeart", "Squisheart"], sourceRefs: [ref("ep-40", 925), ref("ep-46", 1145)] }),
  c("lysander", "Lysander Halloway", "npc", "Dwarf of the Hornet's Nest who helped forge the Runechain Cleaver.", { sourceRefs: [ref("ep-40", 914)] }),
  c("alith", "Alith", "deity", "Aasimar demi-goddess of Skyrend, patron of seekers and inventors. Raised Skyrend with Cadrian and a stone; killed Luna in one of her lives. Killed by the Kin.", {
    aliases: ["Aelith", "Alito"],
    affiliations: ["hollowed-sky"],
    facts: [
      f("ep-38", 828, "Described as a woman who fashions herself an angel."),
      f("ep-42", 993, "Befriends Luna in the cloud gardens."),
      f("ep-44", 1080, "In Luna's vision, sat at the Hollowed Sky's table and pressed a stone into Cadrian's chest to raise Skyrend.", { certainty: "vision" }),
      f("ep-45", 1112, "Killed; Dorian deals the final blow."),
    ],
    sourceRefs: [ref("ep-38", 828), ref("ep-42", 989)],
  }),
  c("handel", "Handel", "npc", "Aasimar, First Wing of the Queen. Killed by Ash.", { sourceRefs: [ref("ep-42", 983), ref("ep-44", 1090)] }),
  c("violet", "Violet Harringcord", "npc", "Actress who played Lunara; Alith's lover per Amedia's read.", { sourceRefs: [ref("ep-43", 1014), ref("ep-46", 1125)] }),
  c("cadrian", "Cadrian", "npc", "Maker whose chest held the stone keeping Skyrend aloft; died after its fall.", {
    aliases: ["Kadrian Vox", "Cadiran"],
    identityFlag: "Kadrian Vox, Fallcrest's gnomish founder (ep. 39), and Cadrian, “a young dwarf” in Luna's vision (ep. 45), are probably the same maker — the species differs.",
    sourceRefs: [ref("ep-38", 846), ref("ep-44", 1080), ref("ep-46", 1120)],
  }),
  c("alaris", "Alaris Duskwhisperer", "npc", "Blonde elven bard who knows the Kin's story and carried the deck of fates; vanished.", { sourceRefs: [ref("ep-46", 1151), ref("ep-46", 1157)] }),

  // ── Smoke Wood & Embermist ─────────────────────────────────────────────────
  c("hollow-king", "The Hollow King", "deity", "Faceless, antlered shadow king of the Smoke Wood who feeds on fear. Named himself Demarius “in life”. Killed by the Kin.", {
    aliases: ["Demarius", "King Damarius", "Hollowed King"],
    facts: [
      f("ep-32", 570, "Dorian sees his parents confront him in an ancient chamber.", { certainty: "vision" }),
      f("ep-34", 636, "Freid believes King Damarius is the Hollow King.", { certainty: "theory" }),
      f("ep-35", 668, "Research says Damarius was the latest king of Seiros.", { certainty: "rumor" }),
      f("ep-40", 920, "A Smoke Wood king, confidant to Solma, became a force clinging to the world's hate.", { certainty: "rumor" }),
      f("ep-49", 65, "Tells Amedia: “Demarius, in life, if you must call me something.”"),
      f("ep-49", 87, "Dissipates into ash after Ash's final blow."),
    ],
    sourceRefs: [ref("ep-49", 25)],
  }),
  c("remelda", "Remelda", "npc", "Dorian's mother; the ink-and-shadow woman in his vision.", { sourceRefs: [ref("ep-32", 566), ref("ep-32", 570)] }),
  c("bruco", "Bruco", "npc", "Dorian's father, who confronted the Hollow King.", { sourceRefs: [ref("ep-32", 570)] }),
  c("alva", "Alva", "npc", "One-armed, tattooed bartender of the Hallowed Hearth.", { sourceRefs: [ref("ep-50", 131)] }),
  c("luthus", "Luthus", "npc", "Market contact who told Bassius about Grace and Yelrich.", { sourceRefs: [ref("ep-50", 145)] }),
  c("yelrich", "Yelrich", "npc", "Mercantile fence in Embermist.", { sourceRefs: [ref("ep-50", 145), ref("ep-51", 171)] }),
  c("grace", "Grace", "npc", "Leader of Embermist, robed in white with golden hair; wears a stone and knows of the Dirgian Targe.", { sourceRefs: [ref("ep-50", 145), ref("ep-52", 353), ref("ep-53", 409)] }),
  c("frederick", "Frederick", "npc", "Grace's scar-mouthed man who buried the assassin alive.", { sourceRefs: [ref("ep-53", 385), ref("ep-53", 397)] }),
  c("shottoa", "Shottoa", "npc", "Halfling healer at the Crimson Veil (Shaw-Toe-Ah).", { sourceRefs: [ref("ep-52", 317)] }),
  c("soren", "Soren Graves", "npc", "Potion maker with a Potion of Longevity; connected to Amedia's father in Solarea.", { sourceRefs: [ref("ep-52", 341), ref("ep-52", 349)] }),
  c("reigan", "Reigan", "npc", "Head of the Paragon; signed the contract on Ash.", { affiliations: ["paragon"], sourceRefs: [ref("ep-51", 199), ref("ep-53", 401)] }),
  c("jorgen", "Jorgen", "npc", "Amedia's father at the college in Solarae.", {
    identityFlag: "Amedia's father is also called Father (Hell) and Extos. Unresolved.",
    sourceRefs: [ref("ep-44", 1052), ref("ep-52", 337)],
  }),
  c("wren", "Wren", "npc", "Gallow Root girl in New Dark, a cleric's daughter, sneaking off with Talan.", { affiliations: ["gallow-roots"], sourceRefs: [ref("ep-53", 445), ref("ep-53", 461)] }),
  c("talan", "Talan", "npc", "Ember Shard girl in New Dark working the local store with Wren.", { affiliations: ["ember-shards"], sourceRefs: [ref("ep-53", 449), ref("ep-53", 465)] }),
  c("bobby", "Bobby", "npc", "Waiter in New Dark who suspects a love entanglement.", { sourceRefs: [ref("ep-53", 469), ref("ep-53", 477)] }),
  c("nezzick", "Nezzick", "deity", "God of the brown-cloaked cult; appears to them as an angel. Ember-coal eyes in a black mass.", {
    aliases: ["Nezick", "Nezzek", "Nezzik"],
    affiliations: ["brown-cloaks"],
    facts: [
      f("ep-13", 164, "A giant black arm reaches through the cultists' portal."),
      f("ep-14", 192, "Ash: to the cult it appears like an angel.", { certainty: "rumor" }),
      f("ep-21", 326, "Ash's worst nightmare in the tomb's void.", { certainty: "vision" }),
      f("ep-40", 914, "Divination at the Ascendant Shrine shows it is real: “Filth, this veil will fall soon.”"),
    ],
    sourceRefs: [ref("ep-14", 192)],
  }),
];
