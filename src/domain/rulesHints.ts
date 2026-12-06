// One-line reminders of what the numbers on a stat block are for: the atlas's own short
// wording, not rules text. Shown as hints on the sheet (see Hint in sheetDetails.tsx).

export const STAT_HINTS: Record<string, string> = {
  HP: "Maximum hit points. At 0 you fall unconscious and start making death saves.",
  AC: "Armor Class: an attack roll has to meet or beat this to hit you.",
  Init: "Initiative: added to your d20 when combat starts, to decide turn order.",
  Speed: "How far you can move on your turn, in feet.",
  Prof: "Proficiency bonus: added to anything you're proficient in (attacks, saves, skills, spell DCs).",
  Passive: "Passive Perception: what you notice without rolling. 10 + your Perception bonus.",
  "Spell DC": "Spell save DC: a target resisting your spell rolls a save against this number.",
  "Spell hit": "Added to your d20 when a spell asks for an attack roll.",
};

export const ABILITY_HINTS: Record<string, string> = {
  str: "Strength: lifting, climbing, shoving, and most melee weapon attacks and damage.",
  dex: "Dexterity: agility and reflexes. Ranged and finesse attacks, AC in light armor, initiative.",
  con: "Constitution: health and stamina. Adds to hit points each level and to holding concentration.",
  int: "Intelligence: memory, reasoning and lore.",
  wis: "Wisdom: awareness and insight. Perception and resisting charms.",
  cha: "Charisma: force of personality. Persuading, deceiving, performing.",
};

export const SAVE_HINT = "Saving throw: rolled to resist a spell, trap or effect. A dot means you're proficient.";

export const SKILL_HINTS: Record<string, string> = {
  Acrobatics: "Keeping your footing, tumbling, slipping free of a grapple.",
  "Animal Handling": "Calming, reading or steering an animal.",
  Arcana: "Knowing spells, magic items, planes and arcane symbols.",
  Athletics: "Climbing, jumping, swimming, grappling.",
  Deception: "Lying convincingly, disguises, misdirection.",
  History: "Recalling past events, people, kingdoms and wars.",
  Insight: "Reading someone's intentions, spotting a lie.",
  Intimidation: "Getting your way through threats and presence.",
  Investigation: "Searching for clues and working out how things fit.",
  Medicine: "Stabilizing the dying, diagnosing illness.",
  Nature: "Knowing terrain, plants, animals and weather.",
  Perception: "Spotting, hearing or otherwise noticing something.",
  Performance: "Entertaining with music, dance, acting or story.",
  Persuasion: "Influencing with tact, charm and good faith.",
  Religion: "Knowing gods, rites, holy symbols and the undead.",
  "Sleight of Hand": "Pickpocketing, palming, quick hands.",
  Stealth: "Moving unseen and unheard.",
  Survival: "Tracking, hunting, navigating and finding shelter.",
};

export const TERM_HINTS = {
  concentration: "Concentration: lasts while you focus. Taking damage means a Con save to keep it, and casting another concentration spell ends it.",
  ritual: "Ritual: can be cast 10 minutes slower without using a spell slot.",
  always: "Always prepared: granted by your class or subclass, it doesn't count against your prepared spells.",
  free: "Can be cast this many times without a spell slot, then recharges.",
  attacksPerAction: "Taking the Attack action lets you make this many attacks.",
  slots: "Spell slots of this level. Casting a leveled spell uses one; they come back on a Long Rest.",
  expertise: "Expertise: double proficiency bonus.",
};
