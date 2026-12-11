// The DM's initiative tracker: pure state and moves. Kept on the DM's device (see the DM screen);
// players get only names, the order and conditions (domain/tableTurns), so monster HP and AC stay
// his. Party HP comes live from D&D Beyond; the DM can set it by hand, and that holds until the
// sheet changes again.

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
  /** "lair": a lair action, a turn marker on its own count (20, losing ties) with no HP or AC. */
  kind: "pc" | "monster" | "lair";
  /** The Kin character this is (pc only). */
  characterId?: string;
  /** Monsters added together (Goblin ×3) share one initiative roll by default. */
  groupId?: string;
  init: number | null;
  initBonus: number | null;
  /** Monsters: tracked here. PCs: a hand-set value (see pcHp); null follows the sheet. */
  hp: number | null;
  maxHp: number | null;
  ac: number | null;
  /** PCs: the sheet's HP when the DM set `hp`; once the sheet moves on, the sheet wins again. */
  hpFromSheet?: number | null;
  conditions: TrackedCondition[];
  /** Monsters: the stat block shown in its card ("srd:goblin-warrior"); absent for a typed-in monster. */
  statblock?: string;
  /** Monsters: recharge abilities used (by name) and legendary actions spent this round. */
  spent?: { recharge?: string[]; legendary?: number };
};

export type Encounter = {
  combatants: Combatant[];
  /** 0 before combat starts. */
  round: number;
  /** Whose turn it is. */
  turnId: string | null;
  /** Set once the DM drags someone: the turn order as he arranged it. Absent: sorted by roll. */
  order?: string[];
  /** Party members who dropped to 0 HP during this fight (combatant ids), for the saved record. */
  downed?: string[];
};

export const EMPTY_ENCOUNTER: Encounter = { combatants: [], round: 0, turnId: null };

/** Turn order: as the DM dragged it, else by roll. Anyone not yet placed follows, by roll. */
export function turnOrder(e: Encounter): Combatant[] {
  const byRoll = sortByRoll(e.combatants);
  if (!e.order) return byRoll;
  const byId = new Map(e.combatants.map((c) => [c.id, c]));
  const placed = e.order.flatMap((id) => byId.get(id) ?? []);
  const placedIds = new Set(placed.map((c) => c.id));
  return [...placed, ...byRoll.filter((c) => !placedIds.has(c.id))];
}

/** Highest initiative first; ties by bonus, then name. Not yet rolled go last. */
function sortByRoll(list: Combatant[]): Combatant[] {
  return [...list].sort(
    (a, b) =>
      (a.init === null ? 1 : 0) - (b.init === null ? 1 : 0) ||
      (b.init ?? 0) - (a.init ?? 0) ||
      (a.kind === "lair" ? 1 : 0) - (b.kind === "lair" ? 1 : 0) ||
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

export type MonsterInput = { name: string; count: number; initBonus: number | null; hp: number | null; ac: number | null; statblock?: string };

/** Adds one or more of a monster. Several get numbered: "Goblin 1", "Goblin 2"… */
export function addMonsters(e: Encounter, m: MonsterInput): Encounter {
  const name = m.name.trim() || "Monster";
  const count = Math.min(20, Math.max(1, Math.floor(m.count)));
  const taken = e.combatants.filter((c) => c.kind === "monster" && (c.name === name || c.name.startsWith(`${name} `))).length;
  const groupId = newId("g");
  const added = Array.from({ length: count }, (_, i): Combatant => ({
    id: newId("m"),
    kind: "monster",
    groupId,
    name: count === 1 && taken === 0 ? name : `${name} ${taken + i + 1}`,
    init: null,
    initBonus: m.initBonus,
    hp: m.hp,
    maxHp: m.hp,
    ac: m.ac,
    conditions: [],
    ...(m.statblock ? { statblock: m.statblock } : {}),
  }));
  return { ...e, combatants: [...e.combatants, ...added] };
}

export const setInit = (e: Encounter, id: string, init: number | null) => update(e, id, (c) => ({ ...c, init }));

/** Everyone sharing `c`'s roll: its group, or just itself. */
export const groupOf = (e: Pick<Encounter, "combatants">, c: Combatant) =>
  c.groupId ? e.combatants.filter((x) => x.groupId === c.groupId) : [c];

/** A lair action on initiative count 20 (losing ties), or wherever the DM runs it. Mid-fight it slots in by count. */
export function addLair(e: Encounter, name = "Lair action", count = 20): Encounter {
  const lair: Combatant = { id: newId("lair"), kind: "lair", name: name.trim() || "Lair action", init: null, initBonus: null, hp: null, maxHp: null, ac: null, conditions: [] };
  const withLair = { ...e, combatants: [...e.combatants, lair] };
  return e.round > 0 ? applyRolls(withLair, { [lair.id]: count }) : setInit(withLair, lair.id, count);
}

export const rename = (e: Encounter, id: string, name: string) => update(e, id, (c) => ({ ...c, name }));

/** Drag and drop: puts `id` at position `to` of the turn order, which from then on is the DM's. */
export function moveTo(e: Encounter, id: string, to: number): Encounter {
  const ids = turnOrder(e).map((c) => c.id);
  const from = ids.indexOf(id);
  if (from < 0) return e;
  ids.splice(from, 1);
  ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
  return { ...e, order: ids };
}

/** A d20 roll plus bonus. */
export const rollD20 = (bonus: number | null, d20: () => number = () => 1 + Math.floor(Math.random() * 20)) => d20() + (bonus ?? 0);

/**
 * The rolls entered in the "Roll initiative!" panel. Before the fight: numbers win over any
 * dragged order, and combat starts with the highest roll. During it: each newcomer slots in by
 * roll, ahead of the first combatant who rolled lower, and the turn stays where it was.
 */
export function applyRolls(e: Encounter, rolls: Record<string, number>): Encounter {
  const withRolls = { ...e, combatants: e.combatants.map((c) => (c.id in rolls ? { ...c, init: rolls[c.id]! } : c)) };
  if (e.round === 0) return start(sortByInitiative(withRolls));
  if (!withRolls.order) return withRolls;
  let ids = turnOrder(withRolls).map((c) => c.id).filter((id) => !(id in rolls));
  const byId = new Map(withRolls.combatants.map((c) => [c.id, c]));
  for (const id of Object.keys(rolls).sort((a, b) => rolls[b]! - rolls[a]!)) {
    if (!byId.has(id)) continue;
    const at = ids.findIndex((x) => {
      const init = byId.get(x)!.init;
      return init !== null && init < rolls[id]!;
    });
    ids = at < 0 ? [...ids, id] : [...ids.slice(0, at), id, ...ids.slice(at)];
  }
  return { ...withRolls, order: ids };
}

/** Back to sorting by roll, dropping the dragged order. */
export function sortByInitiative(e: Encounter): Encounter {
  const { order: _, ...rest } = e;
  return rest;
}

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
  return { ...e, combatants: e.combatants.filter((c) => c.id !== id), turnId, ...(e.order ? { order: e.order.filter((x) => x !== id) } : {}) };
}

/** A monster at 0 HP is out of the fight: its turns are skipped until it's healed. */
export const isDefeated = (c: Pick<Combatant, "kind" | "hp">) => c.kind === "monster" && c.hp === 0;

/** Steps from index `i` by `dir` past defeated monsters: the index landed on and rounds crossed. */
function step(order: Combatant[], i: number, dir: 1 | -1) {
  const n = order.length;
  let j = i;
  let wraps = 0;
  for (let k = 0; k < n; k++) {
    const next = (j + dir + n) % n;
    if (dir === 1 ? next <= j : next >= j) wraps += 1;
    j = next;
    if (!isDefeated(order[j]!)) return { j, wraps };
  }
  // Everyone left is down: plain step, so the DM can still move the turn.
  const j1 = (i + dir + n) % n;
  return { j: j1, wraps: (dir === 1 ? j1 <= i : j1 >= i) ? 1 : 0 };
}

export function start(e: Encounter): Encounter {
  const order = turnOrder(e);
  const first = order.find((c) => !isDefeated(c)) ?? order[0];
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
  const { j, wraps } = step(order, i, 1);
  const turnId = order[j]!.id;
  // Legendary actions come back at the start of the monster's own turn.
  const fresh = update(ended, turnId, (c) => (c.spent?.legendary ? { ...c, spent: { ...c.spent, legendary: 0 } } : c));
  return { ...fresh, turnId, round: e.round + wraps };
}

/** Back one turn, for a misclick. Conditions aren't restored. */
export function previousTurn(e: Encounter): Encounter {
  if (!e.turnId) return e;
  const order = turnOrder(e);
  const i = order.findIndex((c) => c.id === e.turnId);
  const { j, wraps } = step(order, i, -1);
  if (wraps && e.round <= 1) return e;
  return { ...e, turnId: order[j]!.id, round: e.round - wraps };
}

/** The HP to show for a party member: the DM's number until the sheet changes, then the sheet's. */
export function pcHp(c: Combatant, sheetHp: number | null): number | null {
  if (c.hp !== null && c.hpFromSheet === sheetHp) return c.hp;
  return sheetHp ?? c.hp;
}

/** Damage (positive) or healing (negative). For a PC, `sheetHp` is the live value it starts from. */
export function changeHp(e: Encounter, id: string, amount: number, sheetHp: number | null = null): Encounter {
  const next = update(e, id, (c) => {
    const current = c.kind === "pc" ? pcHp(c, sheetHp) : c.hp;
    if (current === null) return c;
    const max = c.maxHp ?? Number.POSITIVE_INFINITY;
    const hp = Math.min(max, Math.max(0, current - amount));
    return c.kind === "pc" ? { ...c, hp, hpFromSheet: sheetHp } : { ...c, hp };
  });
  const c = next.combatants.find((x) => x.id === id);
  return c?.kind === "pc" && c.hp === 0 ? markDowned(next, [id]) : next;
}

/** Remembers that these party members hit 0 HP. Returns the same encounter if nothing is new. */
export function markDowned(e: Encounter, ids: string[]): Encounter {
  const fresh = ids.filter((id) => !e.downed?.includes(id) && e.combatants.some((c) => c.id === id && c.kind === "pc"));
  return fresh.length ? { ...e, downed: [...(e.downed ?? []), ...fresh] } : e;
}

export function addCondition(e: Encounter, id: string, k: TrackedCondition): Encounter {
  return update(e, id, (c) => ({ ...c, conditions: [...c.conditions.filter((x) => x.name !== k.name), k] }));
}

export const removeCondition = (e: Encounter, id: string, name: string) =>
  update(e, id, (c) => ({ ...c, conditions: c.conditions.filter((x) => x.name !== name) }));

/** Marks a recharge ability used, or ready again (after a recharge roll or by hand). */
export function setRecharge(e: Encounter, id: string, name: string, used: boolean): Encounter {
  return update(e, id, (c) => {
    const rest = (c.spent?.recharge ?? []).filter((n) => n !== name);
    return { ...c, spent: { ...c.spent, recharge: used ? [...rest, name] : rest } };
  });
}

export const isRechargeUsed = (c: Combatant, name: string) => c.spent?.recharge?.includes(name) ?? false;

/** Spends (positive) or gives back (negative) legendary actions, between 0 and `max`. */
export function spendLegendary(e: Encounter, id: string, by: number, max: number): Encounter {
  return update(e, id, (c) => ({ ...c, spent: { ...c.spent, legendary: Math.max(0, Math.min(max, (c.spent?.legendary ?? 0) + by)) } }));
}

/** Ends the fight and clears the tracker for next time. The party rejoins at the next roll. */
export const endCombat = (_e: Encounter): Encounter => EMPTY_ENCOUNTER;

/** A stored encounter, or an empty one if it's missing or unreadable. */
export function parseEncounter(raw: string | null): Encounter {
  if (!raw) return EMPTY_ENCOUNTER;
  try {
    const e = JSON.parse(raw) as Encounter;
    if (!Array.isArray(e.combatants) || typeof e.round !== "number") return EMPTY_ENCOUNTER;
    return {
      // Before a fight only monsters wait in the tracker: the party joins when initiative is rolled.
      combatants: e.combatants.filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && (e.round > 0 || c.kind !== "pc")),
      round: e.round,
      turnId: e.turnId ?? null,
      ...(Array.isArray(e.order) ? { order: e.order.filter((id) => typeof id === "string") } : {}),
      ...(e.round > 0 && Array.isArray(e.downed) ? { downed: e.downed.filter((id) => typeof id === "string") } : {}),
    };
  } catch {
    return EMPTY_ENCOUNTER;
  }
}
