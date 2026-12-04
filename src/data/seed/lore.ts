// Factions, artifacts, mysteries and story threads. Each beat is dated and graded:
// fact (happened at the table), rumor (someone told us), theory (the Kin's guess),
// vision (dream, nightmare, memory-magic). Nightmares are never facts.
import type { z } from "zod";
import type { Lore as LoreSchema } from "@/domain/schema";
import { ref } from "./helpers";

type Lo = z.input<typeof LoreSchema>;
type Beat = NonNullable<Lo["facts"]>[number];

let seq = 0;
const b = (
  episodeId: string,
  line: number,
  text: string,
  certainty: Beat["certainty"] = "fact",
  extra: Partial<Beat> = {},
): Beat => ({ id: `beat-${++seq}`, episodeId, text, certainty, sourceRefs: [ref(episodeId, line)], ...extra });

const l = (id: string, kind: Lo["kind"], title: string, summary: string, extra: Partial<Lo> = {}): Lo => ({
  id,
  kind,
  title,
  summary,
  origin: "source",
  ...extra,
});

export const LORE: Lo[] = [
  // ── Story threads ──────────────────────────────────────────────────────────
  l("thread-dorian-family", "thread", "Dorian's family", "Dorian's missing sister, his vanished parents, and the shadow they left in him.", {
    characterIds: ["dorian", "amara", "remelda", "bruco", "hollow-king"],
    locationIds: ["glimmerbloom", "elder-twist", "silver-mine", "smoke-wood", "embermist"],
    relatedLoreIds: ["mystery-hollow-king"],
    facts: [
      b("ep-01", 9, "Dorian is refused leave to search for Amara, missing for three years.", "fact", { locationId: "glimmerbloom" }),
      b("ep-07", 86, "A device from when Amara disappeared gives Dorian a vision of her.", "vision"),
      b("ep-10", 124, "Dream: a younger Dorian on water chasing a figure; he recalls Amara could talk to magical creatures.", "vision"),
      b("ep-17", 252, "Underveil: Amara is alive and powerful in the Umbramarsh.", "rumor"),
      b("ep-18", 265, "Reunion beneath the Elder Twist. Thorn Wardens took Amara; three witches raised her.", "fact", { locationId: "elder-twist" }),
      b("ep-32", 561, "In the crystal his mother speaks: “I left because I did [love you].”", "vision", { locationId: "silver-mine" }),
      b("ep-32", 566, "His father: the Banes hunted darkness, and it took Dorian's mother.", "vision", { locationId: "silver-mine" }),
      b("ep-32", 570, "Glimpses of Remelda and Bruco fighting the Hollow King before an empty throne.", "vision", { locationId: "silver-mine" }),
      b("ep-40", 920, "The Vivid Vault gives Dorian near certainty about where his family is: the Smoke Wood.", "rumor"),
      b("ep-48", 1225, "His parents' voices: “no, not him” — and a deeper voice: “he will come.”", "vision"),
      b("ep-49", 9, "Dorian recalls King Demarius and his parents' effort to subdue him before they disappeared.", "fact", { locationId: "smoke-wood" }),
      b("ep-49", 25, "A portrait shows the Hollow King embracing his parents; the back reads “we tried to remember you but we couldn't”.", "fact", { locationId: "smoke-wood-houses" }),
      b("ep-49", 77, "Nightmare: the Kin abandon him; the Hollow King says his parents never came home.", "vision", { locationId: "smoke-wood" }),
      b("ep-49", 87, "In battle he sees his mother's and sister's spirits in the enemy sprites.", "vision", { locationId: "smoke-wood" }),
      b("ep-50", 99, "His parents' possessions are in the house; the portrait is now blank.", "fact", { locationId: "smoke-wood-houses" }),
      b("ep-52", 293, "Dorian draws the black shadow out of himself; his hair turns white again.", "fact", { locationId: "embermist" }),
    ],
  }),
  l("thread-luna-past", "thread", "Luna's past", "Who Luna was before: the Hollowed Sky, the star that looked back, and the lives in between.", {
    characterIds: ["luna", "callum", "alith", "cadrian"],
    locationIds: ["elder-twist", "banner-lands", "fallcrest", "skyrend"],
    relatedLoreIds: ["hollowed-sky", "forgotten-banner", "mystery-skyrend"],
    facts: [
      b("ep-19", 281, "The Elder Twist chooses Luna to bring magic to four lands.", "fact", { locationId: "elder-twist" }),
      b("ep-21", 320, "She gives up the memories of her parents to enter the Forgotten Tomb.", "fact", { locationId: "forgotten-tomb" }),
      b("ep-36-b", 769, "Deja vu on the Banner Lands' hill.", "fact", { locationId: "banner-lands" }),
      b("ep-36-b", 783, "The knight's diary: the stars “saw her”; the Archons wanted to destroy her; she was fragmented across timelines.", "fact", { locationId: "banner-lands" }),
      b("ep-37-b", 803, "Callum: protector and friend through her lifetimes, 1500 years ago; things left for her in Skyrend.", "fact", { locationId: "banner-lands" }),
      b("ep-39", 896, "The Room of Names: hundreds of past selves with short obituaries.", "fact", { locationId: "room-of-names" }),
      b("ep-43", 1016, "A play about Lunara, a moon goddess, and the astronomer Cael. The Kin wonder if it's about Luna and Callum.", "theory", { locationId: "skyrend" }),
      b("ep-44", 1080, "Memory: the seeker of the Hollowed Sky sees a star that looks back; Callum and Aelith make her forget; Aelith later kills one of her lives.", "vision", { locationId: "skyrend-observatory" }),
      b("ep-44", 1082, "She communes with the star: “You were the first thing to see me.”", "vision", { locationId: "skyrend-observatory" }),
    ],
  }),
  l("thread-stones", "thread", "The stones and the Dirgian Targe", "Ten demigods hold stones that skew the world; the Targe wants all ten. The Kin are no longer sure they should hand them over.", {
    aliases: ["the stones", "Chaos Emeralds"],
    characterIds: ["underveil", "hilda", "castelle", "grace", "floravale", "aurelian", "zenith", "solma", "alith"],
    locationIds: ["glimmerbloom", "wavecradle", "zenith-volcano", "pyresong", "skyrend", "embermist"],
    relatedLoreIds: ["dirgian-targe", "chaos-emerald", "the-stones"],
    facts: [
      b("ep-10", 102, "A Chaos Emerald is looted from Floravale's office; later identified as a keystone.", "fact", { locationId: "glimmerbloom" }),
      b("ep-17", 248, "Underveil: ten demigods, now nine, manipulate the world through stones; all ten are needed for balance.", "rumor", { locationId: "wavecradle" }),
      b("ep-24", 382, "Hilda: target the stone held by Aurelian.", "fact", { locationId: "wavecradle" }),
      b("ep-27", 447, "Hilda takes the Chaos Emerald and gives the Gem of Seeing.", "fact", { locationId: "wavecradle" }),
      b("ep-28", 481, "Zenith, a deity of rage, agrees to trust Luna — “1 of 10”.", "fact", { locationId: "zenith-volcano" }),
      b("ep-29", 489, "Leo reflects that the Kin have now captured two stones.", "fact"),
      b("ep-33", 617, "A ring of chairs: Skyrend, Neroes, Glimmerbloom, Auriel, Pyresong, and one destroyed.", "fact", { locationId: "solma-ruins" }),
      b("ep-35", 662, "Solma's Chaos Emerald is found in his ribcage and handed to a Targe courier.", "fact", { locationId: "pyresong" }),
      b("ep-44", 1080, "Skyrend was raised by a piece of Dirge pressed into Cadrian's chest.", "vision", { locationId: "skyrend-observatory" }),
      b("ep-46", 1123, "The Kin retrieve the stone from Cadrian.", "fact", { locationId: "skyrend" }),
      b("ep-48", 1207, "The Targe asks to pick up the gem; the Kin propose Solare in two weeks.", "fact"),
      b("ep-53", 409, "Grace wears a stone and asks why the Kin are killing city leaders to collect them.", "fact", { locationId: "grace-palace" }),
      b("ep-53", 413, "Grace knows of the Dirgian Targe.", "fact", { locationId: "grace-palace" }),
      b("ep-53", 433, "The Kin decide to keep their cards close before handing over more stones.", "fact", { locationId: "new-dark" }),
    ],
  }),
  l("thread-guttrender", "thread", "Ash's missing Guttrender", "Ash's rune-powered chain sword, stolen in Embermist.", {
    characterIds: ["ash", "lysander", "alva", "yelrich", "reigan", "grace"],
    locationIds: ["fallcrest", "embermist"],
    relatedLoreIds: ["guttrender", "mystery-ash-contract"],
    facts: [
      b("ep-39", 864, "Ash asks about a chainsaw broadsword in Fallcrest.", "fact", { locationId: "fallcrest" }),
      b("ep-40", 914, "Lysander Halloway helps forge the 7-foot Runechain Cleaver.", "fact", { locationId: "fallcrest" }),
      b("ep-41", 953, "Ash uses “Gü-trender” against rock automatons.", "fact", { locationId: "fallcrest" }),
      b("ep-49", 87, "Guttrender deals the blows that kill the Hollow King.", "fact", { locationId: "smoke-wood" }),
      b("ep-50", 143, "Stolen overnight at the Hallowed Hearth.", "fact", { locationId: "hallowed-hearth" }),
      b("ep-50", 149, "Ash posts a 2000-gold bounty: “chainsword. Find.”", "fact", { locationId: "embermist" }),
      b("ep-51", 171, "A merchant at Yelrich's asks: “you wouldn't be looking for a chain sword?”", "fact", { locationId: "embermist" }),
      b("ep-51", 243, "Even after dying, Ashe insists the search continue.", "fact", { locationId: "embermist" }),
      b("ep-53", 369, "Locate Object fails to detect it. The last assassin doesn't know where it is.", "fact", { locationId: "grace-palace" }),
    ],
  }),
  l("thread-ash-family", "thread", "Ash's family and Nezzick", "The brown-cloaked cult that destroyed Ash's village and took his mother and sister.", {
    characterIds: ["ash", "ha-amuh", "ash-mother", "ash-sister", "nezzick", "symon", "reigan"],
    relatedLoreIds: ["brown-cloaks", "paragon"],
    facts: [
      b("ep-10", 112, "Ash tells the Kin about the cult and his family.", "fact"),
      b("ep-14", 188, "Memory: the raid, a skull-helmed man, his father's last charge.", "vision"),
      b("ep-34", 648, "Ash demands of a brown-cloaked mage what they did with his family.", "fact", { locationId: "pyresong" }),
      b("ep-40", 914, "Proof Nezzick is real.", "fact", { locationId: "fallcrest" }),
      b("ep-44", 1056, "A book: “if lost, find yourself in Terralith”.", "fact", { locationId: "skyrend" }),
      b("ep-48", 1207, "Ash worries his mother and sister are in danger.", "fact"),
      b("ep-49", 61, "Nightmare: his mother and sister among those he can't save.", "vision", { locationId: "smoke-wood" }),
      b("ep-51", 239, "“The only family I really need has been in front of me all along.”", "fact", { locationId: "embermist" }),
    ],
  }),
  l("thread-amedia-family", "thread", "Amedia's family and Solarae", "A father (or fathers) who keep resurfacing, and the academy hunting the naturally magical.", {
    characterIds: ["amedia", "father", "extos", "jorgen", "osric-gorgefather", "soren"],
    locationIds: ["hell", "solarae"],
    identityFlag: "Father (Hell), Extos and Jorgen are all called Amedia's father.",
    facts: [
      b("ep-05", 51, "Emphyrer was her last name.", "fact"),
      b("ep-22", 354, "Osric: his father holds Amedia as a “new prize”.", "fact", { locationId: "hell" }),
      b("ep-24", 376, "Amedia says she is a true daughter of the deceased Father.", "fact"),
      b("ep-37-b", 799, "Extos, “her father”, dies saying “daughter”.", "fact", { locationId: "banner-lands" }),
      b("ep-44", 1052, "Dream of a tower in a city of sand; her father Jorgen is trouble.", "vision"),
      b("ep-46", 1137, "A voice: “they have me in the dungeons under the school”.", "vision"),
      b("ep-52", 361, "“The university is hunting the naturally magical. I doubt I'll see you again.”", "fact", { locationId: "grace-palace" }),
      b("ep-53", 405, "Amedia warns of Solarae's academy, where magical people go missing.", "fact"),
    ],
  }),

  // ── Mysteries ──────────────────────────────────────────────────────────────
  l("mystery-hollow-king", "mystery", "Who was the Hollow King?", "Demarius, a king of the Smoke Wood — and possibly the last king of Seiros.", {
    characterIds: ["hollow-king", "solma", "dorian"],
    locationIds: ["smoke-wood", "seiros-lighthouse"],
    facts: [
      b("ep-32", 580, "Smokewood is where stories of the Hollow King were told.", "rumor"),
      b("ep-34", 636, "Freid: King Damarius is the Hollow King.", "theory"),
      b("ep-35", 668, "Damarius was the latest king of Seiros (sea charts and logs).", "rumor"),
      b("ep-40", 920, "A Smoke Wood king, Solma's confidant, clung to the world's hate after death.", "rumor"),
      b("ep-49", 65, "He names himself Demarius.", "fact"),
    ],
  }),
  l("mystery-seiros", "mystery", "The fall of Seiros", "A tide-blessed naval kingdom that once ruled the sea.", {
    characterIds: ["sovereign", "corealia"],
    locationIds: ["seiros-lighthouse"],
    facts: [
      b("ep-37-a", 735, "Seiros once ruled the sea.", "fact"),
      b("ep-37-a", 749, "Sovereign's memories: the royal ship lost in a storm, the pendant, and Corealia's betrayal.", "vision"),
    ],
  }),
  l("mystery-skyrend", "mystery", "Why Skyrend was raised", "Alith said it shields the world from what Luna saw.", {
    characterIds: ["alith", "cadrian", "luna"],
    locationIds: ["skyrend", "fallcrest"],
    facts: [
      b("ep-44", 1044, "The masked man asks: why was Skyrend built, and how does it stay up?", "rumor"),
      b("ep-44", 1084, "Alith: “to protect us, I'm the shield that protects us all”.", "fact"),
      b("ep-46", 1147, "Cadrian on whether to raise it again: “a question for those left”.", "fact"),
    ],
  }),
  l("mystery-ash-contract", "mystery", "Who wants Ash dead?", "A contract signed by Reigan, head of the Paragon, describing Ash and the Kin.", {
    characterIds: ["reigan", "grace", "ash"],
    relatedLoreIds: ["paragon"],
    facts: [
      b("ep-51", 199, "Signed by Reigan; he is between Terralith and Lunaveth.", "fact"),
      b("ep-53", 385, "Grace's copy describes Ash in depth and mentions the Unrooted Kin.", "fact"),
    ],
  }),
  l("mystery-wren-talan", "mystery", "Wren and Talan", "Two girls from feuding clans in New Dark.", {
    characterIds: ["wren", "talan", "bobby"],
    locationIds: ["new-dark"],
    facts: [
      b("ep-53", 445, "Rumor: the Gallow Roots took Wren, or she ran off.", "rumor"),
      b("ep-53", 465, "Luna suggests it may be love.", "theory"),
      b("ep-53", 477, "Bobby suspects a love entanglement and knows their pond.", "rumor"),
    ],
  }),

  // ── Factions ───────────────────────────────────────────────────────────────
  l("unrooted-kin", "faction", "The Unrooted Kin", "Ash, Amedia, Luna, Leo and Dorian — later Bassius. Named at the Golden Nectar.", { characterIds: ["ash", "amedia", "luna", "leo", "dorian", "bassius"], sourceRefs: [ref("ep-05", 43)] }),
  l("argent-accord", "faction", "The Argent Accord", "Monster hunters' guild. Ranks: Copper, Iron, Silver Fangs.", {
    facts: [
      b("ep-05", 45, "The Kin join as Copper Fangs (E rank)."),
      b("ep-17", 234, "D rank: Iron Fangs."),
      b("ep-31", 533, "Silver Fangs (Pyresong)."),
      b("ep-40", 906, "All the Kin officially Silver Fangs."),
    ],
  }),
  l("dirgian-targe", "faction", "The Dirgian Targe", "People who mean to return the world to a positive state by gathering the stones.", { characterIds: ["underveil", "castelle", "hilda"], relatedLoreIds: ["thread-stones"], sourceRefs: [ref("ep-17", 246)] }),
  l("brown-cloaks", "faction", "The brown cloaks", "Tattooed, brown-cloaked cultists of Nezzick, thousands strong.", { aliases: ["Brown Cloak assassins", "the occultists"], characterIds: ["nezzick", "erasmus", "avalla"], relatedLoreIds: ["paragon", "thread-ash-family"], sourceRefs: [ref("ep-10", 112)] }),
  l("paragon", "faction", "The Paragon", "Led by Reigan; Grace calls their headquarters the center of the cultists.", {
    aliases: ["The Paragons"],
    identityFlag: "Unclear whether the Paragon and the brown cloaks are the same group.",
    characterIds: ["reigan"],
    sourceRefs: [ref("ep-32", 544), ref("ep-51", 199), ref("ep-53", 401)],
  }),
  l("wild-growth", "faction", "The Wild Growth", "Glimmerbloom's resistance, led by Lyra as Thorn Shadow.", { characterIds: ["lyra", "orlin"], sourceRefs: [ref("ep-05", 49), ref("ep-07", 82)] }),
  l("verdant-spiral", "faction", "The Verdant Spiral and the Thorn Wardens", "Floravale's order and its peacekeepers; Dorian was a Thorn Warden.", { characterIds: ["tharos", "dorian", "floravale"], sourceRefs: [ref("ep-01", 9)] }),
  l("circle-untamed-growth", "faction", "Circle of the Untamed Growth", "Rival druids who believe nature should grow unchecked; they wanted Amara's seat.", { sourceRefs: [ref("ep-18", 269)] }),
  l("ashen-vale", "faction", "The Ashen Vale", "Red-caped guards serving Pyresong's emperor.", { characterIds: ["freid", "gravel"], sourceRefs: [ref("ep-29", 493)] }),
  l("hollowed-sky", "faction", "The Hollowed Sky Order", "Explorers, astronomers, scholars and priests watching the stars; fell apart after Luna's death.", { aliases: ["Hallowed Order", "Hollowed Sky"], characterIds: ["callum", "luna", "alith"], sourceRefs: [ref("ep-37-b", 805), ref("ep-44", 1080)] }),
  l("gallow-roots", "faction", "The Gallow Roots", "White-clothed clan of New Dark.", { sourceRefs: [ref("ep-53", 437)] }),
  l("ember-shards", "faction", "The Ember Shards", "Red-clothed clan of New Dark.", { sourceRefs: [ref("ep-53", 437)] }),

  // ── Artifacts & discoveries ────────────────────────────────────────────────
  l("heartseed", "artifact", "The Heartseed", "Source of Floravale's power; Lyra poisoned it with Black Blood. A shard pulsed like a heart.", { aliases: ["heart seed"], sourceRefs: [ref("ep-06", 57), ref("ep-08", 94)] }),
  l("chaos-emerald", "artifact", "Chaos Emeralds", "Stones taken from demigods: Floravale's (a keystone) and Solma's.", { relatedLoreIds: ["thread-stones"], sourceRefs: [ref("ep-10", 102), ref("ep-35", 662)] }),
  l("the-stones", "discovery", "The ten stones", "One per demigod; how the demigods manipulate the world's health and power.", { relatedLoreIds: ["thread-stones"], sourceRefs: [ref("ep-17", 248)] }),
  l("guttrender", "artifact", "Guttrender", "Ash's rune-powered mechanical chain sword.", {
    aliases: ["Gutrender", "Gütrender", "Gü-trender", "Runechain Cleaver"],
    identityFlag: "The notes call the sword forged in ep. 41 the Runechain Cleaver, then Guttrender from ep. 42 on. Probably the same weapon.",
    relatedLoreIds: ["thread-guttrender"],
    sourceRefs: [ref("ep-40", 914), ref("ep-41", 953), ref("ep-50", 143)],
  }),
  l("fates-razor", "artifact", "Fate's Razor", "Longsword folded from the last page of Leo's life-book.", { sourceRefs: [ref("ep-50", 139)] }),
  l("deck-of-fates", "artifact", "The deck of 66 cards", "“A deck that shapes the world.” Carried by Alaris.", { sourceRefs: [ref("ep-46", 1157)] }),
  l("forgotten-banner", "artifact", "The Forgotten Banner", "Unbreakable banner; lets Luna speak with the dead.", { sourceRefs: [ref("ep-37-b", 801)] }),
  l("sending-stones", "artifact", "Sending Stones", "Paired obsidian stones from the Forgotten Tomb; Grace gave another.", { sourceRefs: [ref("ep-21", 328), ref("ep-53", 409)] }),
  l("leaf-elder-twist", "artifact", "Leaf of the Elder Twist", "Given to Luna when the Elder Twist chose her.", { sourceRefs: [ref("ep-19", 281)] }),
  l("gem-of-seeing", "artifact", "Gem of Seeing", "Given by Hilda in exchange for the Chaos Emerald; Luna carries it.", { sourceRefs: [ref("ep-27", 447)] }),
  l("solma-diary", "artifact", "Solma's diary", "Dragon-hide personal account found in the dragon's lair; mentions an Alisanne.", { sourceRefs: [ref("ep-33", 625), ref("ep-34", 632)] }),
  l("brimble-journal", "artifact", "Brimble's journal", "With a cipher about the Heartseed on its back page.", { sourceRefs: [ref("ep-05", 53), ref("ep-06", 73)] }),
  l("plant-experiments", "discovery", "The plant-human experiments", "Plants bleeding real blood, made from Glimmerbloom's old and sick.", { sourceRefs: [ref("ep-01", 7), ref("ep-04", 37), ref("ep-06", 59)] }),
  l("leo-patron", "discovery", "Leo's patron", "The Kraken Sovereign, who called Leo to end his suffering.", { characterIds: ["leo", "sovereign"], sourceRefs: [ref("ep-12", 140), ref("ep-37-a", 741)] }),
];
