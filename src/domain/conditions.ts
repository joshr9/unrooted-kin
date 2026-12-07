// The 2024 conditions and the rules DMs look up mid-fight, in the atlas's own words. Based on the
// System Reference Document 5.2 (2024 rules), © Wizards of the Coast, licensed CC BY 4.0.
// The DM screen shows these in its reference panel and when a condition chip is tapped.

export type RuleEntry = {
  id: string;
  name: string;
  kind: "condition" | "rule";
  /** One line, for a chip's tooltip. */
  gist: string;
  points: string[];
};

export const RULES_SOURCE = "Based on the System Reference Document 5.2 (2024 rules) by Wizards of the Coast, CC BY 4.0.";

export const CONDITIONS: RuleEntry[] = [
  {
    id: "blinded",
    name: "Blinded",
    kind: "condition",
    gist: "Can't see. Attacks against it have Advantage; its attacks have Disadvantage.",
    points: [
      "Can't see, and automatically fails any ability check that needs sight.",
      "Attack rolls against it have Advantage.",
      "Its attack rolls have Disadvantage.",
    ],
  },
  {
    id: "charmed",
    name: "Charmed",
    kind: "condition",
    gist: "Can't attack or harm the charmer, who has Advantage on social checks against it.",
    points: [
      "Can't attack the charmer, or target the charmer with damaging abilities or magical effects.",
      "The charmer has Advantage on ability checks to interact with it socially.",
    ],
  },
  {
    id: "deafened",
    name: "Deafened",
    kind: "condition",
    gist: "Can't hear; fails checks that need hearing.",
    points: ["Can't hear, and automatically fails any ability check that needs hearing."],
  },
  {
    id: "exhaustion",
    name: "Exhaustion",
    kind: "condition",
    gist: "Levels 1–6: −2 per level on every D20 Test, −5 ft Speed per level. Level 6 is death.",
    points: [
      "Cumulative levels. Each time you gain it, add a level; at level 6 you die.",
      "D20 Tests (attacks, ability checks, saves) take a penalty of 2 × your level.",
      "Speed drops by 5 feet × your level.",
      "Finishing a Long Rest removes 1 level; at level 0 the condition ends.",
    ],
  },
  {
    id: "frightened",
    name: "Frightened",
    kind: "condition",
    gist: "Disadvantage on checks and attacks while the source is in sight; can't move closer to it.",
    points: [
      "Disadvantage on ability checks and attack rolls while the source of fear is within line of sight.",
      "Can't willingly move closer to the source of fear.",
    ],
  },
  {
    id: "grappled",
    name: "Grappled",
    kind: "condition",
    gist: "Speed 0. Disadvantage on attacks against anyone but the grappler, who can drag it along.",
    points: [
      "Speed is 0 and can't increase.",
      "Disadvantage on attack rolls against any target other than the grappler.",
      "The grappler can drag or carry it, but each foot moved costs the grappler 1 extra foot, unless it is Tiny or two or more sizes smaller than the grappler.",
      "Escape: an action to make a Strength (Athletics) or Dexterity (Acrobatics) check against the grapple's escape DC.",
      "Ends if the grappler is Incapacitated, or if something moves them out of the grapple's range.",
    ],
  },
  {
    id: "incapacitated",
    name: "Incapacitated",
    kind: "condition",
    gist: "No actions, Bonus Actions or Reactions; Concentration breaks; can't speak.",
    points: [
      "Can't take any action, Bonus Action or Reaction.",
      "Concentration is broken.",
      "Can't speak.",
      "If Incapacitated when rolling Initiative, it rolls with Disadvantage.",
    ],
  },
  {
    id: "invisible",
    name: "Invisible",
    kind: "condition",
    gist: "Advantage on its attacks and Initiative; attacks against it have Disadvantage.",
    points: [
      "Surprise: if Invisible when rolling Initiative, it rolls with Advantage.",
      "Concealed: unaffected by anything that needs its target to be seen, unless the creator can see it. Its gear is concealed too.",
      "Attack rolls against it have Disadvantage, and its attack rolls have Advantage, unless the other creature can somehow see it.",
    ],
  },
  {
    id: "paralyzed",
    name: "Paralyzed",
    kind: "condition",
    gist: "Incapacitated, Speed 0, fails Str and Dex saves. Hits from within 5 ft are Critical Hits.",
    points: [
      "Incapacitated.",
      "Speed is 0 and can't increase.",
      "Automatically fails Strength and Dexterity saving throws.",
      "Attack rolls against it have Advantage.",
      "Any hit by an attacker within 5 feet is a Critical Hit.",
    ],
  },
  {
    id: "petrified",
    name: "Petrified",
    kind: "condition",
    gist: "Turned to stone: Incapacitated, Speed 0, Resistance to all damage, immune to Poisoned.",
    points: [
      "Turned, with its nonmagical gear, into a solid inanimate substance (usually stone). Weight ×10; it stops aging.",
      "Incapacitated, and Speed is 0 and can't increase.",
      "Attack rolls against it have Advantage.",
      "Automatically fails Strength and Dexterity saving throws.",
      "Resistance to all damage, and Immunity to the Poisoned condition.",
    ],
  },
  {
    id: "poisoned",
    name: "Poisoned",
    kind: "condition",
    gist: "Disadvantage on attack rolls and ability checks.",
    points: ["Disadvantage on attack rolls and ability checks."],
  },
  {
    id: "prone",
    name: "Prone",
    kind: "condition",
    gist: "Crawl or spend half Speed to stand. Its attacks have Disadvantage; melee within 5 ft has Advantage against it.",
    points: [
      "Can only crawl, or spend half its Speed (rounded down) to stand up, which ends the condition. Not possible at Speed 0.",
      "Its attack rolls have Disadvantage.",
      "Attack rolls against it have Advantage from within 5 feet, and Disadvantage from farther away.",
    ],
  },
  {
    id: "restrained",
    name: "Restrained",
    kind: "condition",
    gist: "Speed 0. Attacks against it have Advantage; its attacks and Dex saves have Disadvantage.",
    points: [
      "Speed is 0 and can't increase.",
      "Attack rolls against it have Advantage.",
      "Its attack rolls have Disadvantage.",
      "Disadvantage on Dexterity saving throws.",
    ],
  },
  {
    id: "stunned",
    name: "Stunned",
    kind: "condition",
    gist: "Incapacitated, fails Str and Dex saves, attacks against it have Advantage.",
    points: ["Incapacitated.", "Automatically fails Strength and Dexterity saving throws.", "Attack rolls against it have Advantage."],
  },
  {
    id: "unconscious",
    name: "Unconscious",
    kind: "condition",
    gist: "Incapacitated and Prone, drops what it holds. Hits from within 5 ft are Critical Hits.",
    points: [
      "Incapacitated and Prone, and drops whatever it's holding. It stays Prone when this ends.",
      "Speed is 0 and can't increase.",
      "Attack rolls against it have Advantage.",
      "Automatically fails Strength and Dexterity saving throws.",
      "Any hit by an attacker within 5 feet is a Critical Hit.",
      "Unaware of its surroundings.",
    ],
  },
];

export const TABLE_RULES: RuleEntry[] = [
  {
    id: "concentration",
    name: "Concentration",
    kind: "rule",
    gist: "Taking damage: Con save, DC 10 or half the damage (max 30).",
    points: [
      "Taking damage: a Constitution save, DC 10 or half the damage taken (whichever is higher), up to DC 30. Fail and the spell ends.",
      "Ends early on becoming Incapacitated or dying, or when casting another Concentration spell.",
      "Only one Concentration effect at a time.",
    ],
  },
  {
    id: "cover",
    name: "Cover",
    kind: "rule",
    gist: "Half +2 AC and Dex saves, three-quarters +5, total can't be targeted directly.",
    points: [
      "Half cover: +2 to AC and Dexterity saving throws.",
      "Three-quarters cover: +5 to AC and Dexterity saving throws.",
      "Total cover: can't be targeted directly by an attack or spell.",
      "Only the most protective cover counts; degrees don't add up.",
    ],
  },
  {
    id: "death-saves",
    name: "Death saving throws",
    kind: "rule",
    gist: "At 0 HP: d20 each turn, 10+ succeeds. Three successes stabilize, three failures die.",
    points: [
      "At the start of each turn at 0 HP, roll a d20 with no modifiers: 10 or higher is a success, 9 or lower a failure.",
      "Three successes: Stable. Three failures: dead. The counts reset on regaining any HP or becoming Stable.",
      "A 1 counts as two failures. A 20 means you regain 1 HP.",
      "Taking damage at 0 HP is a failure; a Critical Hit is two. Damage equal to or above your HP maximum kills outright.",
      "Stabilizing someone: the Help action with a DC 10 Wisdom (Medicine) check. A Stable creature regains 1 HP after 1d4 hours.",
    ],
  },
  {
    id: "grapple-shove",
    name: "Grapple and Shove",
    kind: "rule",
    gist: "Unarmed Strike options. Target saves (Str or Dex) against 8 + Str mod + Proficiency Bonus.",
    points: [
      "Both replace the damage of an Unarmed Strike. The target must be no more than one size larger and within reach.",
      "The target makes a Strength or Dexterity save (its choice) against DC 8 + your Strength modifier + Proficiency Bonus.",
      "Grapple: on a failed save it has the Grappled condition. You need a free hand.",
      "Shove: on a failed save you push it 5 feet away or knock it Prone.",
    ],
  },
  {
    id: "hide",
    name: "Hide",
    kind: "rule",
    gist: "Action: DC 15 Dex (Stealth) while out of sight. Success gives the Invisible condition.",
    points: [
      "Needs to be Heavily Obscured or behind Three-Quarters or Total Cover, and out of any enemy's line of sight.",
      "DC 15 Dexterity (Stealth) check. On a success you have the Invisible condition; note the total, which is the DC to find you.",
      "Ends when you make a sound louder than a whisper, an enemy finds you, or you make an attack roll or cast a spell with a Verbal component.",
    ],
  },
  {
    id: "initiative",
    name: "Initiative and surprise",
    kind: "rule",
    gist: "Dexterity check. Surprised creatures roll Initiative with Disadvantage.",
    points: [
      "Everyone makes a Dexterity check; turns go from highest to lowest.",
      "Surprised: Disadvantage on the Initiative roll.",
      "Ties: the DM decides among monsters, the players among their characters, and the DM between a monster and a character.",
    ],
  },
];

export const RULE_ENTRIES: RuleEntry[] = [...CONDITIONS, ...TABLE_RULES];

export const conditionNamed = (name: string) => CONDITIONS.find((c) => c.name.toLowerCase() === name.toLowerCase());

/** Entries matching a search, conditions first. Matches name, gist and the rules text. */
export function searchRules(query: string): RuleEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return RULE_ENTRIES;
  const inName = RULE_ENTRIES.filter((e) => e.name.toLowerCase().includes(q));
  const inText = RULE_ENTRIES.filter((e) => !inName.includes(e) && [e.gist, ...e.points].some((p) => p.toLowerCase().includes(q)));
  return [...inName, ...inText];
}
