// What changes during play on a D&D Beyond sheet: hit points taken, temporary HP, death saves and
// conditions. Pulled every few seconds for the DM screen (/api/ddb/:id?live=1) and never stored:
// the sheet stays the one place a character's HP lives.

export type LiveSheet = {
  /** Current hit points (max − damage taken), never below 0. Null when max HP isn't known. */
  hp: number | null;
  maxHp: number | null;
  temp: number;
  deathSaves: { successes: number; failures: number; stable: boolean };
  /** Condition names as the 2024 rules spell them; Exhaustion carries its level. */
  conditions: { name: string; level?: number }[];
};

/** D&D Beyond's condition ids (alphabetical, as their sheet lists them). */
const CONDITION_BY_ID: Record<number, string> = {
  1: "Blinded",
  2: "Charmed",
  3: "Deafened",
  4: "Exhaustion",
  5: "Frightened",
  6: "Grappled",
  7: "Incapacitated",
  8: "Invisible",
  9: "Paralyzed",
  10: "Petrified",
  11: "Poisoned",
  12: "Prone",
  13: "Restrained",
  14: "Stunned",
  15: "Unconscious",
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** `maxHp` comes from the stat block (statsFromDdb), which works out bonuses and overrides. */
export function liveFromDdb(raw: unknown, maxHp: number | null): LiveSheet | null {
  const top = obj(raw);
  const c = obj(top?.data) ?? top;
  if (!c) return null;
  const removed = Math.max(0, num(c.removedHitPoints) ?? 0);
  const ds = obj(c.deathSaves);
  const conditions = (Array.isArray(c.conditions) ? c.conditions : []).flatMap((x) => {
    const o = obj(x);
    const name = CONDITION_BY_ID[num(o?.id) ?? -1];
    if (!name) return [];
    const level = num(o?.level);
    return [name === "Exhaustion" && level ? { name, level: clamp(level, 1, 6) } : { name }];
  });
  return {
    hp: maxHp === null ? null : clamp(maxHp - removed, 0, maxHp),
    maxHp,
    temp: Math.max(0, num(c.temporaryHitPoints) ?? 0),
    deathSaves: {
      successes: clamp(num(ds?.successCount) ?? 0, 0, 3),
      failures: clamp(num(ds?.failCount) ?? 0, 0, 3),
      stable: ds?.isStabilized === true,
    },
    conditions,
  };
}
