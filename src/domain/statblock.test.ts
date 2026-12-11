import { describe, expect, it } from "vitest";
import monsters from "@/data/srd/monsters.json";
import { StatBlock, critDice, damageLine, rechargeNames, rollDice, summarizeAction } from "./statblock";

describe("summarizeAction", () => {
  it("reads a melee attack and skips damage that only applies with Advantage", () => {
    const s = summarizeAction("Melee Attack Roll: +4, reach 5 ft. 5 (1d6 + 2) Slashing damage, plus 2 (1d4) Slashing damage if the attack roll had Advantage.");
    expect(s).toEqual({ kind: "attack", toHit: 4, reach: "reach 5 ft.", damage: [{ dice: "1d6+2", type: "slashing" }] });
  });

  it("keeps a second damage type that always applies", () => {
    const s = summarizeAction("Melee Attack Roll: +14, reach 10 ft. 13 (1d10 + 8) Slashing damage plus 5 (2d4) Fire damage.");
    expect(s?.kind === "attack" && damageLine(s.damage)).toBe("1d10+8 slashing + 2d4 fire");
  });

  it("reads melee-or-ranged reach and range", () => {
    const s = summarizeAction("Melee or Ranged Attack Roll: +5, reach 10 ft. or range 30/120 ft. 13 (3d6 + 3) Piercing damage.");
    expect(s).toMatchObject({ kind: "attack", toHit: 5, reach: "reach 10 ft. or range 30/120 ft.", damage: [{ dice: "3d6+3", type: "piercing" }] });
  });

  it("reads a saving throw and the damage on a failure", () => {
    const s = summarizeAction("Dexterity Saving Throw: DC 21, each creature in a 60-foot Cone. Failure: 59 (17d6) Fire damage. Success: Half damage.");
    expect(s).toEqual({ kind: "save", ability: "Dex", dc: 21, area: "each creature in a 60-foot Cone", damage: [{ dice: "17d6", type: "fire" }] });
  });

  it("reads the older wordings and keeps an Advantage note", () => {
    expect(summarizeAction("Melee Attack Roll: +17 to hit, reach 15 ft. 19 (2d8 + 10) Slashing damage.")).toMatchObject({ toHit: 17, reach: "reach 15 ft." });
    expect(summarizeAction("Melee Attack Roll: +9, reach 5 feet. 12 (2d6 + 5) Slashing damage.")).toMatchObject({ toHit: 9, reach: "reach 5 ft." });
    expect(summarizeAction("Melee Attack Roll: +5 (with Advantage if the target is Grappled by the bugbear), reach 10 ft. 12 (2d8 + 3) Piercing damage.")).toMatchObject({
      toHit: 5,
      note: "with Advantage if the target is Grappled by the bugbear",
      damage: [{ dice: "2d8+3", type: "piercing" }],
    });
    expect(summarizeAction("Melee Attack Roll: +4 to hit, reach 5 ft. 1 Piercing damage.")).toMatchObject({ damage: [{ dice: "1", type: "piercing" }] });
  });

  it("finds a save after a sentence of setup", () => {
    expect(summarizeAction("The devil conjures a fiery chain. Dexterity Saving Throw: DC 15, one creature within 60 feet. Failure: 9 (2d4 + 4) Fire damage.")).toMatchObject({ kind: "save", dc: 15, ability: "Dex" });
  });

  it("returns null for actions that are neither", () => {
    expect(summarizeAction("The goblin makes two attacks, using Scimitar or Shortbow in any combination.")).toBeNull();
  });
});

describe("rollDice", () => {
  it("adds the bonus to every die rolled", () => {
    expect(rollDice("2d6+8", () => 3)).toEqual({ total: 14, rolls: [3, 3] });
    expect(rollDice("1d4-1", () => 1)).toEqual({ total: 0, rolls: [1] });
  });

  it("takes flat damage as it is", () => {
    expect(rollDice("1")).toEqual({ total: 1, rolls: [] });
  });

  it("refuses anything that isn't NdM±K", () => {
    expect(rollDice("fire")).toBeNull();
  });

  it("doubles the dice for a critical hit, not the bonus", () => {
    expect(critDice("1d6+2")).toBe("2d6+2");
  });
});

describe("bundled SRD monsters", () => {
  const all = (monsters as unknown[]).map((m) => StatBlock.parse(m));

  it("all match the stat block shape with unique keys", () => {
    expect(all.length).toBeGreaterThan(300);
    expect(new Set(all.map((m) => m.key)).size).toBe(all.length);
  });

  it("summarize nearly every attack and save", () => {
    const actions = all.flatMap((m) => [...m.actions, ...(m.bonus ?? []), ...(m.legendary ?? [])]);
    const looksLikeOne = actions.filter((a) => /^(?:Melee|Ranged|Melee or Ranged) Attack Roll:|Saving Throw: DC/.test(a.desc));
    const read = looksLikeOne.map((a) => summarizeAction(a.desc));
    expect(read.filter((s) => s === null).length).toBeLessThanOrEqual(3);
    expect(read.filter((s) => s?.kind === "attack" && s.damage.length === 0).length).toBeLessThanOrEqual(10);
  });

  it("track the red dragon's Fire Breath as a recharge", () => {
    const dragon = all.find((m) => m.name === "Adult Red Dragon")!;
    expect(rechargeNames(dragon)).toContain("Fire Breath");
    expect(dragon.legendary?.length).toBeGreaterThan(0);
  });
});
