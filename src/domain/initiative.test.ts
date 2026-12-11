import { describe, expect, it } from "vitest";
import { searchRules, CONDITIONS } from "./conditions";
import {
  addCondition,
  addLair,
  groupOf,
  addMonsters,
  addParty,
  changeHp,
  applyRolls,
  EMPTY_ENCOUNTER,
  moveTo,
  sortByInitiative,
  endCombat,
  nextTurn,
  parseEncounter,
  pcHp,
  previousTurn,
  remove,
  rollInitiative,
  setInit,
  setRecharge,
  isRechargeUsed,
  spendLegendary,
  start,
  turnOrder,
  type Encounter,
} from "./initiative";

const party = [
  { characterId: "ash", name: "Ash", initBonus: 1, maxHp: 50, ac: 16 },
  { characterId: "luna", name: "Luna", initBonus: 3, maxHp: 30, ac: 14 },
];

function fight(): Encounter {
  let e = addParty(EMPTY_ENCOUNTER, party);
  e = addMonsters(e, { name: "Goblin", count: 2, initBonus: 2, hp: 7, ac: 15 });
  const [g1, g2] = e.combatants.filter((c) => c.kind === "monster");
  e = setInit(e, "pc-ash", 12);
  e = setInit(e, "pc-luna", 18);
  e = setInit(e, g1!.id, 12);
  e = setInit(e, g2!.id, 5);
  return e;
}
const names = (e: Encounter) => turnOrder(e).map((c) => c.name);

describe("initiative tracker", () => {
  it("adds the party once, and numbers a group of monsters", () => {
    let e = addParty(addParty(EMPTY_ENCOUNTER, party), party);
    expect(e.combatants).toHaveLength(2);
    e = addMonsters(e, { name: "Goblin", count: 2, initBonus: 2, hp: 7, ac: 15 });
    e = addMonsters(e, { name: "Goblin", count: 1, initBonus: 2, hp: 7, ac: 15 });
    e = addMonsters(e, { name: "Ogre", count: 1, initBonus: -1, hp: 59, ac: 11 });
    expect(e.combatants.map((c) => c.name)).toEqual(["Ash", "Luna", "Goblin 1", "Goblin 2", "Goblin 3", "Ogre"]);
  });

  it("orders by roll, then bonus; unrolled last", () => {
    const e = addMonsters(fight(), { name: "Wolf", count: 1, initBonus: 2, hp: 11, ac: 13 });
    expect(names(e)).toEqual(["Luna", "Goblin 1", "Ash", "Goblin 2", "Wolf"]);
  });

  it("takes the DM's dragged order, keeps it through new rolls, and can go back to sorting", () => {
    let e = start(fight());
    e = moveTo(e, "pc-ash", 0);
    expect(names(e)).toEqual(["Ash", "Luna", "Goblin 1", "Goblin 2"]);
    e = setInit(e, "pc-luna", 1);
    expect(names(e)).toEqual(["Ash", "Luna", "Goblin 1", "Goblin 2"]);
    e = addMonsters(e, { name: "Wolf", count: 1, initBonus: 2, hp: 11, ac: 13 });
    e = moveTo(e, turnOrder(e).at(-1)!.id, 2);
    expect(names(e)).toEqual(["Ash", "Luna", "Wolf", "Goblin 1", "Goblin 2"]);
    expect(e.turnId).toBe("pc-luna"); // dragging never changes whose turn it is
    expect(names(sortByInitiative(e))).toEqual(["Goblin 1", "Ash", "Goblin 2", "Luna", "Wolf"]);
  });

  it("drags without any rolls at all", () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addMonsters(e, { name: "Ogre", count: 1, initBonus: null, hp: 59, ac: 11 });
    e = moveTo(e, turnOrder(e)[2]!.id, 1);
    e = start(e);
    expect(names(e)).toEqual(["Luna", "Ogre", "Ash"]);
    expect(e.turnId).toBe("pc-luna");
    expect(parseEncounter(JSON.stringify(e))).toEqual(e);
  });

  it("entered rolls start the fight in order, over any dragged order", () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addMonsters(e, { name: "Ogre", count: 1, initBonus: -1, hp: 59, ac: 11 });
    e = moveTo(e, "pc-ash", 0);
    const ogre = e.combatants.find((c) => c.kind === "monster")!.id;
    e = applyRolls(e, { "pc-ash": 7, "pc-luna": 18, [ogre]: 12 });
    expect(names(e)).toEqual(["Luna", "Ogre", "Ash"]);
    expect([e.round, e.turnId, e.order]).toEqual([1, "pc-luna", undefined]);
  });

  it("a newcomer mid-fight slots in by roll and the turn stays put", () => {
    let e = start(fight()); // Luna 18, Goblin 1 12, Ash 12, Goblin 2 5
    e = moveTo(e, "pc-ash", 1); // DM settled the tie by hand: Luna, Ash, Goblin 1, Goblin 2
    e = nextTurn(e);
    e = addMonsters(e, { name: "Wolf", count: 1, initBonus: 2, hp: 11, ac: 13 });
    const wolf = e.combatants.find((c) => c.name === "Wolf")!.id;
    e = applyRolls(e, { [wolf]: 9 });
    expect(names(e)).toEqual(["Luna", "Ash", "Goblin 1", "Wolf", "Goblin 2"]);
    expect([e.round, e.turnId]).toEqual([1, "pc-ash"]);
  });

  it("monsters added together form one group; a later batch is its own", () => {
    let e = addMonsters(EMPTY_ENCOUNTER, { name: "Goblin", count: 3, initBonus: 2, hp: 7, ac: 15 });
    e = addMonsters(e, { name: "Goblin", count: 1, initBonus: 2, hp: 7, ac: 15 });
    e = addMonsters(e, { name: "Ogre", count: 1, initBonus: -1, hp: 59, ac: 11 });
    const [g1, , , g4, ogre] = e.combatants;
    expect(groupOf(e, g1!).map((c) => c.name)).toEqual(["Goblin 1", "Goblin 2", "Goblin 3"]);
    expect(groupOf(e, g4!).map((c) => c.name)).toEqual(["Goblin 4"]);
    expect(groupOf(e, ogre!).map((c) => c.name)).toEqual(["Ogre"]);
  });

  it("a lair action takes count 20 and loses ties", () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addLair(e);
    e = applyRolls(e, { "pc-ash": 20, "pc-luna": 21 });
    expect(names(e)).toEqual(["Luna", "Ash", "Lair action"]);
    const lair = e.combatants.find((c) => c.kind === "lair")!;
    expect([lair.init, lair.hp, lair.ac]).toEqual([20, null, null]);
  });

  it("a lair action added mid-fight slots in at 20, even in a dragged order", () => {
    let e = start(fight()); // Luna 18, Goblin 1 12, Ash 12, Goblin 2 5
    e = moveTo(e, "pc-ash", 1);
    e = addLair(e, "Ceiling collapses");
    expect(names(e)).toEqual(["Ceiling collapses", "Luna", "Ash", "Goblin 1", "Goblin 2"]);
    expect(e.turnId).toBe("pc-luna");
  });

  it("rolls for monsters only, d20 + bonus", () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addMonsters(e, { name: "Goblin", count: 1, initBonus: 2, hp: 7, ac: 15 });
    e = rollInitiative(e, (c) => c.kind === "monster", () => 10);
    expect(e.combatants.map((c) => c.init)).toEqual([null, null, 12]);
  });

  it("goes round the table and counts rounds", () => {
    let e = start(fight());
    expect([e.round, e.turnId]).toEqual([1, "pc-luna"]);
    for (let i = 0; i < 4; i++) e = nextTurn(e);
    expect([e.round, e.turnId]).toEqual([2, "pc-luna"]);
    e = previousTurn(e);
    expect(e.round).toBe(1);
    expect(turnOrder(e).find((c) => c.id === e.turnId)!.name).toBe("Goblin 2");
  });

  it("skips a defeated monster's turn until it's healed; a downed hero still gets theirs", () => {
    let e = start(fight()); // Luna 18, Goblin 1 12, Ash 12, Goblin 2 5
    const [g1, g2] = e.combatants.filter((c) => c.kind === "monster");
    e = changeHp(e, g1!.id, 99);
    e = nextTurn(e);
    expect(e.turnId).toBe("pc-ash");
    e = previousTurn(e);
    expect(e.turnId).toBe("pc-luna");
    e = changeHp(e, g2!.id, 99);
    e = changeHp(e, "pc-ash", 99, 50); // Ash drops: still rolls death saves on their turn
    e = nextTurn(nextTurn(e));
    expect([e.round, e.turnId]).toEqual([2, "pc-luna"]);
    e = changeHp(e, g1!.id, -3); // healed: back in the order
    expect(nextTurn(e).turnId).toBe(g1!.id);
  });

  it("counts conditions down at the end of the creature's own turn", () => {
    let e = start(fight());
    e = addCondition(e, "pc-luna", { name: "Frightened", rounds: 1 });
    e = addCondition(e, "pc-luna", { name: "Prone", rounds: null });
    e = nextTurn(e);
    expect(e.combatants.find((c) => c.id === "pc-luna")!.conditions.map((c) => c.name)).toEqual(["Prone"]);
  });

  it("keeps the turn when someone who isn't up leaves, and passes it on when they are", () => {
    let e = start(fight());
    const g1 = turnOrder(e)[1]!.id;
    e = remove(e, g1);
    expect(e.turnId).toBe("pc-luna");
    e = remove(e, "pc-luna");
    expect(e.turnId).toBe("pc-ash");
  });

  it("tracks monster HP between 0 and max", () => {
    let e = fight();
    const g = e.combatants.find((c) => c.kind === "monster")!.id;
    e = changeHp(e, g, 5);
    e = changeHp(e, g, -20);
    expect(e.combatants.find((c) => c.id === g)!.hp).toBe(7);
    e = changeHp(e, g, 99);
    expect(e.combatants.find((c) => c.id === g)!.hp).toBe(0);
  });

  it("party HP follows the sheet, a hand-set value holds until the sheet changes", () => {
    let e = fight();
    const ash = () => e.combatants.find((c) => c.id === "pc-ash")!;
    expect(pcHp(ash(), 50)).toBe(50);
    e = changeHp(e, "pc-ash", 12, 50);
    expect(pcHp(ash(), 50)).toBe(38); // the sheet hasn't caught up yet
    expect(pcHp(ash(), 40)).toBe(40); // the player updated D&D Beyond: the sheet wins
  });

  it("ends the fight with an empty tracker", () => {
    expect(endCombat(start(fight()))).toEqual(EMPTY_ENCOUNTER);
  });

  it("a saved tracker before a fight keeps its monsters but not idle party rows", () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addMonsters(e, { name: "Ogre", count: 1, initBonus: -1, hp: 59, ac: 11 });
    expect(parseEncounter(JSON.stringify(e)).combatants.map((c) => c.name)).toEqual(["Ogre"]);
  });

  it("survives a reload, and a broken save starts empty", () => {
    const e = start(fight());
    expect(parseEncounter(JSON.stringify(e))).toEqual(e);
    expect(parseEncounter("{oops")).toEqual(EMPTY_ENCOUNTER);
    expect(parseEncounter(null)).toEqual(EMPTY_ENCOUNTER);
  });
});

describe("monster cards", () => {
  const dragonFight = () => {
    let e = addParty(EMPTY_ENCOUNTER, party);
    e = addMonsters(e, { name: "Adult Red Dragon", count: 1, initBonus: 12, hp: 256, ac: 19, statblock: "srd:adult-red-dragon" });
    e = setInit(e, "pc-ash", 12);
    e = setInit(e, "pc-luna", 18);
    const dragon = e.combatants.find((c) => c.kind === "monster")!;
    return { e: start(setInit(e, dragon.id, 20)), id: dragon.id };
  };

  it("gives every monster added together the same stat block", () => {
    const e = addMonsters(EMPTY_ENCOUNTER, { name: "Goblin", count: 3, initBonus: 2, hp: 10, ac: 15, statblock: "srd:goblin-warrior" });
    expect(e.combatants.map((c) => c.statblock)).toEqual(["srd:goblin-warrior", "srd:goblin-warrior", "srd:goblin-warrior"]);
    expect(addMonsters(EMPTY_ENCOUNTER, { name: "Thing", count: 1, initBonus: null, hp: null, ac: null }).combatants[0]).not.toHaveProperty("statblock");
  });

  it("marks a recharge used and ready again", () => {
    const { e, id } = dragonFight();
    const used = setRecharge(e, id, "Fire Breath", true);
    expect(isRechargeUsed(used.combatants.find((c) => c.id === id)!, "Fire Breath")).toBe(true);
    expect(isRechargeUsed(setRecharge(used, id, "Fire Breath", false).combatants.find((c) => c.id === id)!, "Fire Breath")).toBe(false);
  });

  it("keeps legendary actions between 0 and the max, and gives them back on the monster's turn", () => {
    const { e, id } = dragonFight();
    let x = spendLegendary(e, id, 5, 3);
    expect(x.combatants.find((c) => c.id === id)!.spent?.legendary).toBe(3);
    x = nextTurn(x); // Luna
    expect(x.combatants.find((c) => c.id === id)!.spent?.legendary).toBe(3);
    x = nextTurn(nextTurn(x)); // Ash, then the dragon again
    expect(x.turnId).toBe(id);
    expect(x.combatants.find((c) => c.id === id)!.spent?.legendary).toBe(0);
    expect(spendLegendary(x, id, -1, 3).combatants.find((c) => c.id === id)!.spent?.legendary).toBe(0);
  });

  it("keeps the card and what was spent through a reload", () => {
    const { e, id } = dragonFight();
    const back = parseEncounter(JSON.stringify(setRecharge(e, id, "Fire Breath", true)));
    expect(back.combatants.find((c) => c.id === id)).toMatchObject({ statblock: "srd:adult-red-dragon", spent: { recharge: ["Fire Breath"] } });
  });
});

describe("conditions reference", () => {
  it("has the fifteen 2024 conditions", () => {
    expect(CONDITIONS).toHaveLength(15);
    expect(new Set(CONDITIONS.map((c) => c.id)).size).toBe(15);
  });

  it("finds by name first, then by what the rule says", () => {
    expect(searchRules("prone")[0]!.name).toBe("Prone");
    expect(searchRules("critical hit").map((r) => r.name)).toEqual(expect.arrayContaining(["Paralyzed", "Unconscious"]));
    expect(searchRules("").length).toBeGreaterThan(15);
  });
});
