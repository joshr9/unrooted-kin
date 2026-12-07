// The DM's initiative tracker: pure state and moves. Kept on the DM's device (see the DM screen),
// never shared, so monster HP and AC stay his. Party HP comes live from D&D Beyond; the DM can
// set it by hand, and that holds until the sheet changes again.

export type TrackedCondition = {
  name: string;
  /** Exhaustion level. */
  level?: number;
  /** Rounds left; counts down at the end of this combatant's turn and drops at 0. Null: until removed. */
  rounds: number | null;
};

export type Combatant = {
  id: string;
  name: string;
  kind: "pc" | "monster";
  /** The Kin character this is (pc only). */
  characterId?: string;
  init: number | null;
  initBonus: number | null;
  /** Monsters: tracked here. PCs: a hand-set value (see pcHp); null follows the sheet. */
  hp: number | null;
  maxHp: number | null;
  ac: number | null;
  /** PCs: the sheet's HP when the DM set `hp`; once the sheet moves on, the sheet wins again. */
  hpFromSheet?: number | null;
  conditions: TrackedCondition[];
};

export type Encounter = {
  combatants: Combatant[];
  /** 0 before combat starts. */
  round: number;
  /** Whose turn it is. */
  turnId: string | null;
};

export const EMPTY_ENCOUNTER: Encounter = { combatants: [], round: 0, turnId: null };

/** Turn order: highest initiative first; ties by bonus, then name. Not yet rolled go last. */
export function turnOrder(e: Encounter): Combatant[] {
  return [...e.combatants].sort(
    (a, b) =>
      (a.init === null ? 1 : 0) - (b.init === null ? 1 : 0) ||
      (b.init ?? 0) - (a.init ?? 0) ||
      (b.initBonus ?? 0) - (a.initBonus ?? 0) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

const update = (e: Encounter, id: string, f: (c: Combatant) => Combatant): Encounter => ({
  ...e,
  combatants: e.combatants.map((c) => (c.id === id ? f(c) : c)),
});

let seq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export type PartyMember = { characterId: string; name: string; initBonus: number | null; maxHp: number | null; ac: number | null };

/** Adds the party members who aren't in the fight yet. */
export function addParty(e: Encounter, party: PartyMember[]): Encounter {
  const present = new Set(e.combatants.map((c) => c.characterId).filter(Boolean));
  const joining = party
    .filter((p) => !present.has(p.characterId))
    .map((p): Combatant => ({ id: `pc-${p.characterId}`, kind: "pc", characterId: p.characterId, name: p.name, init: null, initBonus: p.initBonus, hp: null, maxHp: p.maxHp, ac: p.ac, conditions: [] }));
  return { ...e, combatants: [...e.combatants, ...joining] };
}

export type MonsterInput = { name: string; count: number; initBonus: number | null; hp: number | null; ac: number | null };

/** Adds one or more of a monster. Several get numbered: "Goblin 1", "Goblin 2"… */
export function addMonsters(e: Encounter, m: MonsterInput): Encounter {
  const name = m.name.trim() || "Monster";
  const count = Math.min(20, Math.max(1, Math.floor(m.count)));
  const taken = e.combatants.filter((c) => c.kind === "monster" && (c.name === name || c.name.startsWith(`${name} `))).length;
  const added = Array.from({ length: count }, (_, i): Combatant => ({
    id: newId("m"),
    kind: "monster",
    name: count === 1 && taken === 0 ? name : `${name} ${taken + i + 1}`,
    init: null,
    initBonus: m.initBonus,
    hp: m.hp,
    maxHp: m.hp,
    ac: m.ac,
    conditions: [],
  }));
  return { ...e, combatants: [...e.combatants, ...added] };
}

export const setInit = (e: Encounter, id: string, init: number | null) => update(e, id, (c) => ({ ...c, init }));

/** d20 + bonus for everyone not yet rolled who matches `who` (the DM rolls for monsters). */
export function rollInitiative(e: Encounter, who: (c: Combatant) => boolean, d20: () => number = () => 1 + Math.floor(Math.random() * 20)): Encounter {
  return { ...e, combatants: e.combatants.map((c) => (c.init === null && who(c) ? { ...c, init: d20() + (c.initBonus ?? 0) } : c)) };
}

export function remove(e: Encounter, id: string): Encounter {
  const order = turnOrder(e);
  let turnId = e.turnId;
  if (turnId === id) {
    const i = order.findIndex((c) => c.id === id);
    const rest = order.filter((c) => c.id !== id);
    turnId = rest.length ? rest[i % rest.length]!.id : null;
  }
  return { ...e, combatants: e.combatants.filter((c) => c.id !== id), turnId };
}

export function start(e: Encounter): Encounter {
  const first = turnOrder(e)[0];
  return first ? { ...e, round: 1, turnId: first.id } : e;
}

/** Ends the current turn (counting down its conditions) and passes to the next; wraps to a new round. */
export function nextTurn(e: Encounter): Encounter {
  if (!e.turnId) return start(e);
  const order = turnOrder(e);
  const i = order.findIndex((c) => c.id === e.turnId);
  const ended = update(e, e.turnId, (c) => ({
    ...c,
    conditions: c.conditions.flatMap((k) => (k.rounds === null ? [k] : k.rounds > 1 ? [{ ...k, rounds: k.rounds - 1 }] : [])),
  }));
  const wraps = i === order.length - 1;
  return { ...ended, turnId: order[(i + 1) % order.length]!.id, round: e.round + (wraps ? 1 : 0) };
}

/** Back one turn, for a misclick. Conditions aren't restored. */
export function previousTurn(e: Encounter): Encounter {
  if (!e.turnId) return e;
  const order = turnOrder(e);
  const i = order.findIndex((c) => c.id === e.turnId);
  if (i === 0 && e.round <= 1) return e;
  return { ...e, turnId: order[(i - 1 + order.length) % order.length]!.id, round: e.round - (i === 0 ? 1 : 0) };
}

/** The HP to show for a party member: the DM's number until the sheet changes, then the sheet's. */
export function pcHp(c: Combatant, sheetHp: number | null): number | null {
  if (c.hp !== null && c.hpFromSheet === sheetHp) return c.hp;
  return sheetHp ?? c.hp;
}

/** Damage (positive) or healing (negative). For a PC, `sheetHp` is the live value it starts from. */
export function changeHp(e: Encounter, id: string, amount: number, sheetHp: number | null = null): Encounter {
  return update(e, id, (c) => {
    const current = c.kind === "pc" ? pcHp(c, sheetHp) : c.hp;
    if (current === null) return c;
    const max = c.maxHp ?? Number.POSITIVE_INFINITY;
    const hp = Math.min(max, Math.max(0, current - amount));
    return c.kind === "pc" ? { ...c, hp, hpFromSheet: sheetHp } : { ...c, hp };
  });
}

export function addCondition(e: Encounter, id: string, k: TrackedCondition): Encounter {
  return update(e, id, (c) => ({ ...c, conditions: [...c.conditions.filter((x) => x.name !== k.name), k] }));
}

export const removeCondition = (e: Encounter, id: string, name: string) =>
  update(e, id, (c) => ({ ...c, conditions: c.conditions.filter((x) => x.name !== name) }));

/** Ends the fight: monsters leave, the party stays for the next one with fresh rolls. */
export function endCombat(e: Encounter): Encounter {
  return {
    combatants: e.combatants.filter((c) => c.kind === "pc").map((c) => ({ ...c, init: null, conditions: [], hp: null, hpFromSheet: undefined })),
    round: 0,
    turnId: null,
  };
}

/** A stored encounter, or an empty one if it's missing or unreadable. */
export function parseEncounter(raw: string | null): Encounter {
  if (!raw) return EMPTY_ENCOUNTER;
  try {
    const e = JSON.parse(raw) as Encounter;
    if (!Array.isArray(e.combatants) || typeof e.round !== "number") return EMPTY_ENCOUNTER;
    return { combatants: e.combatants.filter((c) => c && typeof c.id === "string" && typeof c.name === "string"), round: e.round, turnId: e.turnId ?? null };
  } catch {
    return EMPTY_ENCOUNTER;
  }
}
