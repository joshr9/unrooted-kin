import { describe, expect, it } from "vitest";
import { fightLine, fightsForEpisode, foesFaced, summarizeFight } from "./fights";
import { addLair, addMonsters, addParty, changeHp, EMPTY_ENCOUNTER, markDowned, parseEncounter, start, type Encounter } from "./initiative";

const party = [
  { characterId: "ash", name: "Ash", initBonus: 1, maxHp: 50, ac: 16 },
  { characterId: "luna", name: "Luna", initBonus: 3, maxHp: 30, ac: 14 },
];

function fight(): Encounter {
  let e = addParty(EMPTY_ENCOUNTER, party);
  e = addMonsters(e, { name: "Goblin", count: 2, initBonus: 2, hp: 7, ac: 15 });
  e = addMonsters(e, { name: "Goblin", count: 1, initBonus: 2, hp: 7, ac: 15 });
  e = addMonsters(e, { name: "Ogre", count: 1, initBonus: -1, hp: 59, ac: 11 });
  e = addLair(e, "Ceiling collapses");
  return { ...start(e), round: 4 };
}
const names: Record<string, string> = { ash: "Ash", luna: "Luna" };

describe("saved fights", () => {
  it("sums up the tracker: foes by name, who fell, who went down", () => {
    let e = fight();
    const [g1, g2] = e.combatants.filter((c) => c.kind === "monster");
    e = changeHp(e, g1!.id, 99);
    e = changeHp(e, g2!.id, 99);
    e = changeHp(e, "pc-luna", 40, 30); // Luna drops…
    e = changeHp(e, "pc-luna", -5, 0); // …and is healed back up
    const f = summarizeFight(e, (c) => c.hp);
    expect(f.foes).toEqual([
      { name: "Goblin", count: 3, defeated: 2 },
      { name: "Ogre", count: 1, defeated: 0 },
    ]);
    expect([f.lairs, f.rounds, f.characterIds, f.downedIds]).toEqual([["Ceiling collapses"], 4, ["ash", "luna"], ["luna"]]);
    expect(fightLine({ ...f, outcome: "The ogre fled." }, (id) => names[id]!)).toBe(
      "Goblin ×3 (2 defeated), Ogre · Lair: Ceiling collapses · 4 rounds · Luna went down. The ogre fled.",
    );
  });

  it("counts a party member at 0 on the sheet as down, and remembers it through a reload", () => {
    let e = markDowned(fight(), ["pc-ash"]);
    expect(markDowned(e, ["pc-ash"])).toBe(e);
    e = parseEncounter(JSON.stringify(e));
    const f = summarizeFight(e, (c) => (c.characterId === "luna" ? 0 : c.hp));
    expect(f.downedIds).toEqual(["ash", "luna"]);
    expect(fightLine(f, (id) => names[id]!)).toContain("Ash and Luna went down");
  });

  it("finds a session's fights: pinned to it, or saved while its notes were written", () => {
    const notes = [
      { id: "notes-1", kind: "session" as const, episodeId: null, createdAt: "2026-12-05T19:00:00Z", updatedAt: "2026-12-05T23:40:00Z" },
      { id: "f-late", kind: "fight" as const, episodeId: null, createdAt: "2026-12-06T00:30:00Z" },
      { id: "f-early", kind: "fight" as const, episodeId: null, createdAt: "2026-12-05T20:10:00Z" },
      { id: "f-other-night", kind: "fight" as const, episodeId: null, createdAt: "2026-12-12T20:10:00Z" },
      { id: "f-pinned", kind: "fight" as const, episodeId: "ep-60", createdAt: "2026-12-05T20:00:00Z" },
      { id: "memory", kind: "memory" as const, episodeId: null, createdAt: "2026-12-05T20:00:00Z" },
    ];
    expect(fightsForEpisode({ id: "ep-55", fromNotesId: "notes-1" }, notes).map((n) => n.id)).toEqual(["f-early", "f-late"]);
    expect(fightsForEpisode({ id: "ep-60" }, notes).map((n) => n.id)).toEqual(["f-pinned"]);
  });

  it("gathers every foe across fights, newest first, with the sessions they were fought in", () => {
    const fightNote = (id: string, createdAt: string, foes: { name: string; count: number; defeated: number }[], episodeId: string | null = null) => ({
      id, kind: "fight" as const, episodeId, createdAt, fight: { foes, lairs: [], rounds: 2, characterIds: [], downedIds: [], outcome: "" },
    });
    const notes = [
      { id: "notes-1", kind: "session" as const, episodeId: null, createdAt: "2026-12-05T19:00:00Z", updatedAt: "2026-12-05T23:00:00Z" },
      fightNote("a", "2026-12-05T20:00:00Z", [{ name: "Goblin", count: 3, defeated: 3 }]),
      fightNote("b", "2026-12-05T21:00:00Z", [{ name: "goblin", count: 2, defeated: 1 }, { name: "Ogre", count: 1, defeated: 0 }]),
      fightNote("c", "2026-12-12T20:00:00Z", [{ name: "Ogre", count: 1, defeated: 1 }]), // not filed yet
    ];
    const foes = foesFaced([{ id: "ep-55", order: 55, fromNotesId: "notes-1" }], notes);
    expect(foes.map((f) => [f.name, f.fights, f.count, f.defeated, f.episodeIds])).toEqual([
      ["Ogre", 2, 2, 1, ["ep-55"]],
      ["Goblin", 2, 5, 4, ["ep-55"]],
    ]);
  });
});
