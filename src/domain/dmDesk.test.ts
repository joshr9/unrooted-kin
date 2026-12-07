import { describe, expect, it } from "vitest";
import { excerpt, playerRows, unlinkedPlayers, type DeskMember } from "./dmDesk";
import { Character, Note } from "./schema";

const char = (id: string, kind: "party" | "npc", goals: { text: string; done: boolean }[] = []) =>
  Character.parse({ id, name: id[0]!.toUpperCase() + id.slice(1), kind, goals: goals.map((g, i) => ({ id: `${id}-g${i}`, ...g })) });
const note = (id: string, fields: Partial<Note>) =>
  Note.parse({ id, body: id, createdAt: "2026-01-01T00:00:00Z", origin: "user", ...fields });

describe("dm desk", () => {
  const characters = [char("vex", "party", [{ text: "Find mother", done: false }, { text: "Win the duel", done: true }]), char("ash", "party"), char("osric", "npc")];
  const members: DeskMember[] = [
    { userId: "u1", email: "kim@example.com", displayName: null, role: "viewer", characterId: "vex" },
    { userId: "u2", email: "lee@example.com", displayName: "Lee", role: "viewer", characterId: null },
    { userId: "u0", email: "dm@example.com", displayName: null, role: "owner", characterId: null },
  ];

  it("lists the Kin with their player, goals and shared memories", () => {
    const notes = [
      note("old", { authorCharacterId: "vex", createdAt: "2026-01-01T00:00:00Z" }),
      note("new", { authorCharacterId: "vex", createdAt: "2026-02-01T00:00:00Z" }),
      note("secret", { authorCharacterId: "vex", private: true }),
      note("minutes", { authorCharacterId: "vex", kind: "session" }),
    ];
    const rows = playerRows(characters, notes, members);
    expect(rows.map((r) => r.character.id)).toEqual(["ash", "vex"]);
    const vex = rows[1]!;
    expect(vex.playedBy).toBe("kim");
    expect(vex.openGoals.map((g) => g.text)).toEqual(["Find mother"]);
    expect(vex.doneGoals).toBe(1);
    expect(vex.memories.map((n) => n.id)).toEqual(["new", "old"]);
    expect(rows[0]!.playedBy).toBeNull();
  });

  it("names players who haven't picked a character, not the DM", () => {
    expect(unlinkedPlayers(members)).toEqual(["Lee"]);
  });

  it("cuts long text on a word", () => {
    expect(excerpt("short")).toBe("short");
    expect(excerpt("one two three four five six", 12)).toBe("one two…");
  });
});
