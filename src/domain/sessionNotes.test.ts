import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { parseNotes } from "./parseNotes";
import { notesToSort, openNotes, stripTags, tableStage, tagAtCaret, tonightsGoal, unfinishedParagraphs, wordCount } from "./sessionNotes";

const now = new Date("2026-12-05T03:00:00Z");
const notes = (id: string, over: Partial<{ status: "writing" | "done"; updatedAt: string; createdAt: string; body: string; kind: "memory" | "session" }> = {}) => ({
  id,
  kind: "session" as const,
  status: "writing" as const,
  createdAt: "2026-12-04T20:00:00Z",
  updatedAt: "2026-12-05T02:50:00Z",
  body: "We wake in New Dark.",
  ...over,
});

describe("session notes", () => {
  it("are ready to sort once Done is pressed, or once they've gone quiet", () => {
    const list = [
      notes("writing"),
      notes("done", { status: "done" }),
      notes("forgot", { updatedAt: "2026-12-05T01:00:00Z" }),
      notes("sorted", { status: "done" }),
      notes("memory", { kind: "memory", status: "done" }),
      notes("empty", { status: "done", body: "  " }),
    ];
    const eps = [{ fromNotesId: "sorted" }, {}];
    expect(notesToSort(list, eps, now).map((n) => n.id)).toEqual(["done", "forgot"]);
    expect(openNotes(list, eps, now).map((n) => n.id)).toEqual(["writing"]);
  });

  it("flags paragraphs that stop mid-sentence", () => {
    const text = `**Episode 53**\n\nGrace overhears our plan and tells us that\n\nWe head upstairs. She says, "we'll see."\n\nShe's sipping the *tea, okayyy.&#xA0;*\n\nAshe falls asleep in the mud`;
    expect(unfinishedParagraphs(text).map((p) => p.line)).toEqual([3, 9]);
  });

  it("strips the @ marks but leaves emails and the text alone", () => {
    expect(stripTags("@Frederick leads us to @Grace's cell (@New Dark). a@b.com")).toBe("Frederick leads us to Grace's cell (New Dark). a@b.com");
  });

  it("finds the @ being typed", () => {
    expect(tagAtCaret("We meet @Gra", 12)).toEqual({ query: "Gra", start: 8 });
    expect(tagAtCaret("@", 1)).toEqual({ query: "", start: 0 });
    expect(tagAtCaret("mail a@b", 8)).toBeNull();
    expect(tagAtCaret("We meet Grace", 13)).toBeNull();
  });

  it("counts words", () => {
    expect(wordCount("Luna's 24 Survival check — fine.")).toBe(5);
  });
});

describe("the table's stage", () => {
  it("leads with the recap until something is written tonight", () => {
    expect(tableStage([], [], 0, now)).toBe("before");
    expect(tableStage([], [], 2, now)).toBe("during");
  });

  it("is during while notes are being written, after once they're finished", () => {
    expect(tableStage([notes("writing")], [], 0, now)).toBe("during");
    expect(tableStage([notes("done", { status: "done" })], [], 3, now)).toBe("after");
  });

  it("starts fresh next week, and once tonight's notes are sorted", () => {
    const lastWeek = notes("old", { status: "done", createdAt: "2026-11-28T02:00:00Z", updatedAt: "2026-11-28T05:00:00Z" });
    expect(tableStage([lastWeek], [], 0, now)).toBe("before");
    expect(tableStage([notes("done", { status: "done" })], [{ fromNotesId: "done" }], 0, now)).toBe("before");
  });
});

describe("@ in the notes", () => {
  const seed = buildSeed();
  it("settles an ambiguous name and marks new ones, even at the start of a sentence", () => {
    const p = parseNotes("We meet @Grace in the hall. @Zorbin pours wine. Zorbin smiles.", seed);
    expect(p.mentions.find((m) => m.id === "grace")?.ambiguous).toBe(false);
    expect(p.newNames[0]).toMatchObject({ text: "Zorbin", tagged: true, count: 2 });
  });
});

describe("tonightsGoal", () => {
  const goal = (id: string, createdAt: string, over: { private?: boolean; kind?: "goal" | "memory" } = {}) => ({ id, kind: over.kind ?? ("goal" as const), createdAt, private: over.private ?? false });

  it("picks the newest goal set tonight", () => {
    expect(tonightsGoal([goal("a", "2026-12-04T22:00:00Z"), goal("b", "2026-12-05T01:00:00Z")], now)?.id).toBe("b");
  });

  it("ignores last week's goal, private notes and memories", () => {
    expect(tonightsGoal([goal("old", "2026-11-28T01:00:00Z")], now)).toBeNull();
    expect(tonightsGoal([goal("p", "2026-12-05T01:00:00Z", { private: true })], now)).toBeNull();
    expect(tonightsGoal([goal("m", "2026-12-05T01:00:00Z", { kind: "memory" })], now)).toBeNull();
  });
});
