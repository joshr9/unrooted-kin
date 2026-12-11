// Monster stat blocks for the DM screen's tracker cards. The bundled ones are the free SRD 5.2
// monsters (src/data/srd); the DM's own (pasted from his books) will share this shape.
// Actions keep their full text; summarizeAction reads the 2024 wording ("Melee Attack Roll: +4,
// reach 5 ft. 5 (1d6 + 2) Slashing damage.") into the one-liner the card shows and rolls.
import { z } from "zod";

export const StatAction = z.object({
  name: z.string(),
  desc: z.string(),
  /** Recharge on a d6 roll of this or higher ("Recharge 5–6" is 5). */
  recharge: z.number().int().min(1).max(6).optional(),
  perDay: z.number().int().positive().optional(),
  perRest: z.boolean().optional(),
  /** Legendary actions that cost more than one. */
  cost: z.number().int().positive().optional(),
});
export type StatAction = z.infer<typeof StatAction>;

const Named = z.object({ name: z.string(), desc: z.string() });

export const StatBlock = z.object({
  key: z.string(),
  name: z.string(),
  /** "Small fey, chaotic neutral" */
  meta: z.string().default(""),
  cr: z.string(),
  ac: z.number(),
  hp: z.number(),
  hitDice: z.string().optional(),
  init: z.number(),
  speed: z.string().default(""),
  /** Str, Dex, Con, Int, Wis, Cha scores. */
  abilities: z.array(z.number()).length(6),
  saves: z.string().optional(),
  skills: z.string().optional(),
  vulnerable: z.string().optional(),
  resist: z.string().optional(),
  immune: z.string().optional(),
  senses: z.string().optional(),
  languages: z.string().optional(),
  traits: z.array(Named).optional(),
  actions: z.array(StatAction).default([]),
  bonus: z.array(StatAction).optional(),
  reactions: z.array(StatAction).optional(),
  legendary: z.array(StatAction).optional(),
});
export type StatBlock = z.infer<typeof StatBlock>;

/** Legendary actions per round. SRD 5.2 monsters with any have 3 (4 in their lair). */
export const LEGENDARY_PER_ROUND = 3;

export const ABILITY_NAMES = ["Str", "Dex", "Con", "Int", "Wis", "Cha"] as const;
export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Every action with a recharge, by name: what the card tracks as used or ready. */
export const rechargeNames = (s: StatBlock) =>
  [...s.actions, ...(s.bonus ?? []), ...(s.reactions ?? [])].filter((a) => a.recharge).map((a) => a.name);

export type Damage = { dice: string; type: string };

export type ActionSummary =
  | { kind: "attack"; toHit: number; reach: string; damage: Damage[]; /** "with Advantage if the target is Grappled…" */ note?: string }
  | { kind: "save"; ability: string; dc: number; area: string; damage: Damage[] };

const ABILITY_SHORT: Record<string, string> = {
  Strength: "Str",
  Dexterity: "Dex",
  Constitution: "Con",
  Intelligence: "Int",
  Wisdom: "Wis",
  Charisma: "Cha",
};

/** "5 (1d6 + 2) Slashing damage", skipping extras that only apply sometimes ("…if the attack roll had Advantage"). */
function damages(text: string): Damage[] {
  const out: Damage[] = [];
  for (const m of text.matchAll(/\d+ \((\d+d\d+(?:\s*[+−-]\s*\d+)?)\) ([A-Za-z]+) damage(\s+if\b)?/g)) {
    if (m[3]) continue;
    out.push({ dice: m[1]!.replace(/\s+/g, "").replace("−", "-"), type: m[2]!.toLowerCase() });
  }
  // Flat damage with no dice: "1 Piercing damage".
  const flat = out.length === 0 && /^\s*(\d+) ([A-Za-z]+) damage/.exec(text);
  if (flat) out.push({ dice: flat[1]!, type: flat[2]!.toLowerCase() });
  return out;
}

/** The attack or save in an action's text, or null for anything else (Multiattack, Spellcasting…). */
export function summarizeAction(desc: string): ActionSummary | null {
  // "+5", "+17 to hit", "+5 (with Advantage if…)"; "reach 5 ft." or "reach 5 feet."
  const attack = /^(?:Melee or Ranged|Melee|Ranged) Attack Roll: ([+−-]\d+)(?: to hit)?(?: \(([^)]*)\))?, (.+? (?:ft\.|feet\.?))(?= \d| [A-Z]|$)(.*)$/s.exec(desc);
  if (attack) {
    const reach = attack[3]!.replace(/ feet\.?/g, " ft.");
    return { kind: "attack", toHit: Number.parseInt(attack[1]!.replace("−", "-"), 10), reach, damage: damages(attack[4]!), ...(attack[2] ? { note: attack[2] } : {}) };
  }
  // A save can follow a sentence of setup ("The bulette jumps… Dexterity Saving Throw: DC 15, …").
  const save = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+), ([^.]*)\.(.*)$/s.exec(desc);
  if (save) {
    const failure = /Failure:(.*?)(?:Success:|$)/s.exec(save[4]!)?.[1] ?? save[4]!;
    return { kind: "save", ability: ABILITY_SHORT[save[1]!]!, dc: Number.parseInt(save[2]!, 10), area: save[3]!.trim(), damage: damages(failure) };
  }
  return null;
}

export const damageLine = (d: Damage[]) => d.map((x) => `${x.dice} ${x.type}`).join(" + ");

export type DiceRoll = { total: number; rolls: number[] };

/** "2d6+8" → the rolls and their total; a flat "1" is just 1. Null for anything else. */
export function rollDice(expr: string, die: (sides: number) => number = (s) => 1 + Math.floor(Math.random() * s)): DiceRoll | null {
  if (/^\d+$/.test(expr.trim())) return { total: Number(expr.trim()), rolls: [] };
  const m = /^(\d{1,2})d(\d{1,3})(?:([+-])(\d+))?$/.exec(expr.replace(/\s+/g, ""));
  if (!m) return null;
  const rolls = Array.from({ length: Number(m[1]) }, () => die(Number(m[2])));
  const bonus = m[4] ? (m[3] === "-" ? -1 : 1) * Number(m[4]) : 0;
  return { total: rolls.reduce((a, b) => a + b, 0) + bonus, rolls };
}

/** Doubles the dice of a damage expression, for a critical hit: "1d6+2" → "2d6+2". */
export const critDice = (expr: string) => expr.replace(/^(\d+)d/, (_, n: string) => `${Number(n) * 2}d`);
