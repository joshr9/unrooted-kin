import { describe, expect, it } from "vitest";
import {
  canDeleteNote,
  canEditContent,
  canEditNote,
  canManageMembers,
  canSeeNote,
  canSetCharacterFor,
  canEditOwnCharacter,
  canWrite,
  isShareableChange,
  playerCharacterPatch,
  isTableMemory,
  isTonight,
  lastSortedAt,
  memoriesAsText,
  sortedInto,
  tonightsSharedMemories,
  type Viewer,
} from "./access";

const owner: Viewer = { mode: "supabase", userId: "u-owner", role: "owner" };
const scribe: Viewer = { mode: "supabase", userId: "u-scribe", role: "editor" };
const luna: Viewer = { mode: "supabase", userId: "u-luna", role: "viewer" };
const bram: Viewer = { mode: "supabase", userId: "u-bram", role: "viewer" };
const demo: Viewer = { mode: "demo", userId: null, role: "owner" };

const shared = { id: "n1", authorId: "u-luna", private: false };
const secret = { id: "n2", authorId: "u-luna", private: true };

describe("access rules", () => {
  it("only the note taker and owners edit campaign content", () => {
    expect([owner, scribe, luna].map(canEditContent)).toEqual([true, true, false]);
    expect([owner, scribe, luna].map(canManageMembers)).toEqual([true, false, false]);
  });

  it("private notes are visible to their author only — not the DM, not other players", () => {
    expect(canSeeNote(luna, secret)).toBe(true);
    for (const v of [owner, scribe, bram]) expect(canSeeNote(v, secret)).toBe(false);
    for (const v of [owner, scribe, luna, bram]) expect(canSeeNote(v, shared)).toBe(true);
  });

  it("players edit and delete their own memories only; owners may remove shared ones", () => {
    expect(canEditNote(luna, shared)).toBe(true);
    expect(canEditNote(bram, shared)).toBe(false);
    expect(canEditNote(scribe, shared)).toBe(false);
    expect(canEditNote(owner, shared)).toBe(true);
    expect(canEditNote(owner, secret)).toBe(false);
    expect(canDeleteNote(luna, secret)).toBe(true);
    expect(canDeleteNote(bram, shared)).toBe(false);
    expect(canDeleteNote(scribe, shared)).toBe(false);
    expect(canDeleteNote(owner, shared)).toBe(true);
    expect(canDeleteNote(owner, secret)).toBe(false);
  });

  it("a signed-out viewer owns nothing; in demo mode every note is yours", () => {
    const anon: Viewer = { mode: "supabase", userId: null, role: "viewer" };
    expect(canEditNote(anon, { authorId: null })).toBe(false);
    expect(canEditNote(demo, { authorId: null })).toBe(true);
    expect(canSeeNote(demo, { authorId: "someone", private: true })).toBe(true);
  });

  it("character links: yourself, or anyone if you're an owner", () => {
    expect(canSetCharacterFor(luna, "u-luna")).toBe(true);
    expect(canSetCharacterFor(luna, "u-bram")).toBe(false);
    expect(canSetCharacterFor(scribe, "u-bram")).toBe(false);
    expect(canSetCharacterFor(owner, "u-bram")).toBe(true);
  });

  it("judges a write batch against what's already stored", () => {
    const stored = new Map([[shared.id, shared], [secret.id, secret]]);
    const existing = (id: string) => stored.get(id);
    // A player adds a new note, edits their own, but can't overwrite someone else's id.
    expect(canWrite(luna, "notes", [{ id: "new", authorId: "u-luna", private: false }], existing, "upsert")).toBe(true);
    expect(canWrite(luna, "notes", [{ ...shared, private: true }], existing, "upsert")).toBe(true);
    expect(canWrite(bram, "notes", [{ ...shared, authorId: "u-bram" }], existing, "upsert")).toBe(false);
    expect(canWrite(bram, "notes", [{ id: "n1", authorId: null, private: false }], existing, "remove")).toBe(false);
    // Everything else needs an editor.
    expect(canWrite(luna, "locations", [], existing, "upsert")).toBe(false);
    expect(canWrite(scribe, "episodes", [], existing, "remove")).toBe(true);
  });

  it("players edit only the player fields of the character they play", () => {
    const dorianPlayer: Viewer = { ...luna, characterId: "dorian" };
    const dorian = { id: "dorian", name: "Dorian", notes: "Surname inferred", ownWords: "", goals: [], portraitPath: null, sheet: null, editedByUser: false };
    const existing = (id: string) => (id === "dorian" ? dorian : undefined);
    expect(canEditOwnCharacter(dorianPlayer, "dorian")).toBe(true);
    expect(canEditOwnCharacter(dorianPlayer, "ash")).toBe(false);
    expect(canEditOwnCharacter(luna, "dorian")).toBe(false);
    expect(canEditOwnCharacter(scribe, "ash")).toBe(true);
    const mine = { ...dorian, ownWords: "A paladin.", goals: [{ id: "g", text: "Find my family", done: false }], editedByUser: true, updatedAt: "now" };
    expect(canWrite(dorianPlayer, "characters", [mine], existing, "upsert")).toBe(true);
    expect(canWrite(dorianPlayer, "characters", [{ ...mine, notes: "mine now" }], existing, "upsert")).toBe(false);
    expect(canWrite(dorianPlayer, "characters", [{ ...mine, id: "ash" }], existing, "upsert")).toBe(false);
    expect(canWrite(dorianPlayer, "characters", [{ id: "dorian" }], existing, "remove")).toBe(false);
    expect(canWrite(luna, "characters", [mine], existing, "upsert")).toBe(false);
    expect(playerCharacterPatch(mine)).toEqual({ portraitPath: null, ownWords: "A paladin.", goals: mine.goals, sheet: null });
    const linked = { ...mine, sheet: { url: "https://www.dndbeyond.com/characters/1", ddbId: "1", stats: null, fetchedAt: null } };
    expect(canWrite(dorianPlayer, "characters", [linked], existing, "upsert")).toBe(true);
  });

  it("keeps private notes out of the shared history", () => {
    expect(isShareableChange({ collection: "notes", before: null, after: { private: true } })).toBe(false);
    expect(isShareableChange({ collection: "notes", before: { private: true }, after: { private: false } })).toBe(false);
    expect(isShareableChange({ collection: "notes", before: null, after: { private: false } })).toBe(true);
    expect(isShareableChange({ collection: "locations", before: null, after: { private: true } })).toBe(true);
  });
});

describe("tonight's memories", () => {
  const now = new Date("2026-12-05T01:30:00Z");
  const note = (id: string, createdAt: string, extra: Partial<{ private: boolean; origin: "user" | "source" }> = {}) => ({
    id, createdAt, private: false, origin: "user" as const, body: `memory ${id}`, authorName: "", authorCharacterId: null as string | null, locationId: null as string | null, episodeId: null as string | null, ...extra,
  });

  it("counts a session that runs past midnight, not last week's", () => {
    expect(isTonight("2026-12-04T20:00:00Z", now)).toBe(true);
    expect(isTonight("2026-12-04T12:00:00Z", now)).toBe(false);
    expect(isTonight("not a date", now)).toBe(false);
  });

  it("collects shared player memories oldest first, leaving private ones out", () => {
    const list = tonightsSharedMemories(
      [note("b", "2026-12-05T00:10:00Z"), note("a", "2026-12-04T21:00:00Z"), note("p", "2026-12-04T22:00:00Z", { private: true }), note("old", "2026-11-28T21:00:00Z")],
      [],
      now,
    );
    expect(list.map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("clears memories from the table once tonight's notes are sorted into an episode", () => {
    const eps = [{ id: "ep-55", sortedAt: "2026-12-05T00:30:00Z" }, { id: "ep-1" }];
    expect(lastSortedAt(eps)).toBe("2026-12-05T00:30:00Z");
    expect(isTableMemory(note("before", "2026-12-04T21:00:00Z"), eps, [], now)).toBe(false);
    expect(isTableMemory(note("after", "2026-12-05T01:00:00Z"), eps, [], now)).toBe(true);
    expect(isTableMemory(note("before", "2026-12-04T21:00:00Z"), [], [], now)).toBe(true);
    expect(tonightsSharedMemories([note("before", "2026-12-04T21:00:00Z"), note("after", "2026-12-05T01:00:00Z")], eps, now).map((n) => n.id)).toEqual(["after"]);
  });

  it("files a memory under the episode sorted the night it was jotted", () => {
    const eps = [{ id: "ep-56", sortedAt: "2026-12-12T01:00:00Z" }, { id: "ep-55", sortedAt: "2026-12-05T00:30:00Z" }];
    expect(sortedInto({ createdAt: "2026-12-04T21:00:00Z", episodeId: null }, eps)?.id).toBe("ep-55");
    expect(sortedInto({ createdAt: "2026-12-05T01:00:00Z", episodeId: null }, eps)).toBeUndefined();
    expect(sortedInto({ createdAt: "2026-12-04T21:00:00Z", episodeId: "ep-3" }, eps)).toBeUndefined();
  });

  it("files memories under an episode sorted before sort times were kept, by its notes' night", () => {
    const sessions = [{ id: "notes-55", createdAt: "2026-12-04T20:00:00Z" }];
    // Sorted days later; no sortedAt, only its last write.
    const eps = [{ id: "ep-55", fromNotesId: "notes-55", updatedAt: "2026-12-07T18:00:00Z" }];
    expect(sortedInto({ createdAt: "2026-12-04T19:00:00Z", episodeId: null }, eps, sessions)?.id).toBe("ep-55");
    expect(sortedInto({ createdAt: "2026-12-05T01:00:00Z", episodeId: null }, eps, sessions)?.id).toBe("ep-55");
    expect(sortedInto({ createdAt: "2026-12-06T21:00:00Z", episodeId: null }, eps, sessions)).toBeUndefined();
    expect(isTableMemory(note("x", "2026-12-04T21:00:00Z"), eps, sessions, now)).toBe(false);
  });

  it("formats them for the write-up with the author's character and the place", () => {
    const text = memoriesAsText(
      [
        { ...note("a", ""), body: "The pond\nis east", authorCharacterId: "luna", locationId: "fallcrest" },
        { ...note("b", ""), body: "Who was the hooded man?", authorName: "bram@example.com" },
      ],
      { character: (id) => (id === "luna" ? "Luna" : undefined), place: (id) => (id === "fallcrest" ? "Fallcrest" : undefined) },
    );
    expect(text).toBe("- Luna: The pond is east (Fallcrest)\n- bram@example.com: Who was the hooded man?");
  });
});
