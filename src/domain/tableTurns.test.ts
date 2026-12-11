import { describe, expect, it } from "vitest";
import type { Combatant, Encounter } from "./initiative";
import { readSharedTurns, shareTurns, STALE_MINUTES, turnView } from "./tableTurns";

const c = (id: string, init: number, over: Partial<Combatant> = {}): Combatant => ({
  id,
  name: id,
  kind: "monster",
  init,
  initBonus: 0,
  hp: 7,
  maxHp: 7,
  ac: 15,
  conditions: [],
  ...over,
});

const fight: Encounter = {
  round: 2,
  turnId: "goblin",
  combatants: [
    c("pc-luna", 18, { kind: "pc", characterId: "luna", name: "Luna", hp: null, conditions: [{ name: "Prone", rounds: null }] }),
    c("goblin", 15, { name: "Goblin" }),
    c("pc-orin", 9, { kind: "pc", characterId: "orin", name: "Orin", hp: null }),
  ],
};

describe("shareTurns", () => {
  it("shares nothing before round 1", () => {
    expect(shareTurns({ ...fight, round: 0 })).toBeNull();
  });

  it("shares the order, names and conditions, never HP, AC or rolls", () => {
    const t = shareTurns(fight)!;
    expect(t.order.map((x) => x.id)).toEqual(["pc-luna", "goblin", "pc-orin"]);
    expect(t.order[0]!.conditions).toEqual([{ name: "Prone", rounds: null }]);
    const text = JSON.stringify(t);
    for (const key of ['"hp"', '"maxHp"', '"ac"', '"init"', '"initBonus"']) expect(text).not.toContain(key);
  });

  it("never shares a monster's stat block or what it has spent", () => {
    const withCard: Encounter = {
      ...fight,
      combatants: fight.combatants.map((x) => (x.id === "goblin" ? { ...x, statblock: "srd:goblin-warrior", spent: { recharge: ["Fire Breath"], legendary: 2 } } : x)),
    };
    const text = JSON.stringify(shareTurns(withCard));
    for (const key of ["statblock", "srd:", "spent", "Fire Breath", "legendary"]) expect(text).not.toContain(key);
  });

  it("follows the DM's dragged order", () => {
    expect(shareTurns({ ...fight, order: ["pc-orin", "goblin", "pc-luna"] })!.order.map((x) => x.id)).toEqual(["pc-orin", "goblin", "pc-luna"]);
  });
});

describe("readSharedTurns", () => {
  const now = new Date("2026-12-07T21:00:00Z");
  const state = shareTurns(fight);

  it("reads a fresh share", () => {
    expect(readSharedTurns(state, "2026-12-07T20:59:00Z", now)?.round).toBe(2);
  });

  it("drops empty, unreadable and stale shares", () => {
    expect(readSharedTurns(null, "2026-12-07T20:59:00Z", now)).toBeNull();
    expect(readSharedTurns({ round: "two" }, "2026-12-07T20:59:00Z", now)).toBeNull();
    const old = new Date(now.getTime() - (STALE_MINUTES + 1) * 60_000).toISOString();
    expect(readSharedTurns(state, old, now)).toBeNull();
  });
});

describe("turnView", () => {
  const t = shareTurns(fight)!;

  it("counts the turns until mine, wrapping into the next round", () => {
    expect(turnView(t, "orin")).toMatchObject({ untilMine: 1, current: { id: "goblin" }, next: { id: "pc-orin" } });
    expect(turnView(t, "luna").untilMine).toBe(2);
    expect(turnView({ ...t, turnId: "pc-luna" }, "luna").untilMine).toBe(0);
  });

  it("has no place for someone outside the fight", () => {
    expect(turnView(t, "kestrel")).toMatchObject({ untilMine: null, me: null });
    expect(turnView(t, null).untilMine).toBeNull();
  });

  it("marks a fallen monster without its HP, and skips it for Next and You're up next", () => {
    const dead = shareTurns({ ...fight, turnId: "pc-luna", combatants: fight.combatants.map((x) => (x.id === "goblin" ? { ...x, hp: 0 } : x)) })!;
    expect(dead.order.find((x) => x.id === "goblin")!.defeated).toBe(true);
    expect(dead.order.find((x) => x.id === "pc-orin")!.defeated).toBeUndefined();
    expect(JSON.stringify(dead)).not.toContain('"hp"');
    expect(turnView(dead, "orin")).toMatchObject({ next: { id: "pc-orin" }, untilMine: 1 });
  });
});
