import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { draftMoment, parseNotes, splitSentences, suggestSummary } from "./parseNotes";
import { stripTags } from "./sessionNotes";

const seed = buildSeed();

const NOTES = `The Kin leave New Dark at dawn and ride back toward Embermist. Ashe still grumbles about Gütrender.
At the Hallowed Hearth, Alva hands Luna a sealed letter from Grace. Leo reads it aloud.

Later the party sails to Wavecradle, where Hilda Honeyspin waits with news of the Dirgian Targe.
A stranger named Mirelle Ashgrove offers to guide them to the Thornspire Keep. Mirelle seems nervous.`;

describe("parsing pasted notes", () => {
  const parsed = parseNotes(NOTES, seed);
  const ids = (kind: string) => parsed.mentions.filter((m) => m.kind === kind).map((m) => m.id);

  it("finds known places in order of first mention (proposed stops)", () => {
    expect(ids("location")).toEqual(["new-dark", "embermist", "hallowed-hearth", "wavecradle"]);
  });

  it("recognises people by name, alias and short name", () => {
    const people = ids("character");
    for (const id of ["ash", "alva", "luna", "leo", "hilda"]) expect(people).toContain(id);
    // "Grace" is also an ordinary word: suggested, but flagged so it starts unticked.
    expect(parsed.mentions.find((m) => m.id === "grace")?.ambiguous).toBe(true);
    expect(parsed.mentions.find((m) => m.id === "luna")?.ambiguous).toBe(false);
  });

  it("matches lore aliases such as spelling variants", () => {
    expect(ids("lore")).toEqual(expect.arrayContaining(["guttrender", "dirgian-targe"]));
  });

  it("collects unfamiliar capitalised names as possible new entries", () => {
    const names = parsed.newNames.map((n) => n.text);
    expect(names).toContain("Mirelle Ashgrove");
    expect(names).toContain("Thornspire Keep");
    expect(names).not.toContain("The Kin");
    expect(names).not.toContain("Later");
  });

  it("links each mention to the sentences it appears in", () => {
    const hearth = parsed.mentions.find((m) => m.id === "hallowed-hearth")!;
    expect(parsed.sentences[hearth.sentences[0]!]!.text).toMatch(/Alva hands Luna/);
    expect(parsed.sentences[hearth.sentences[0]!]!.line).toBe(2);
  });

  it("matches people before lore titles made of their names", () => {
    const p = parseNotes("Bobby shows us where Wren and Talan meet.", seed);
    const got = p.mentions.map((m) => m.id);
    expect(got).toEqual(expect.arrayContaining(["wren", "talan", "bobby"]));
  });

  it("counts possessives as mentions", () => {
    const p = parseNotes("We meet Grace's people at Alva's bar.", seed);
    expect(p.mentions.map((m) => m.id)).toEqual(expect.arrayContaining(["grace", "alva"]));
    expect(p.newNames.map((n) => n.text)).not.toContain("Grace");
  });

  it("is case-sensitive, so ash the substance isn't Ash the dragonborn", () => {
    const p = parseNotes("Ash covers everything. We find ash on the table.", seed);
    expect(p.mentions.filter((m) => m.id === "ash")).toHaveLength(1);
    expect(p.mentions.find((m) => m.id === "ash")!.count).toBe(1);
  });

  it("splits sentences and suggests a short summary", () => {
    expect(splitSentences("One. Two!\nThree?").map((s) => s.text)).toEqual(["One.", "Two!", "Three?"]);
    expect(suggestSummary(parsed.sentences, parsed.mentions).length).toBeLessThanOrEqual(420);
  });

  it("builds the recap from every scene of the night, not only the busiest one", () => {
    // Three scenes, a paragraph each; the middle one lists the whole party but isn't a new scene.
    const text = [
      "The morning in New Dark began with Ash asleep among the pigs.",
      "",
      "Ash, Luna, Leo, Dorian and Amedia argued about breakfast for a while.",
      "",
      "Nothing much happened on the road that afternoon at all.",
      "",
      "We land face first in a snow drift in the town of Tinselwick.",
      "",
      "Toys were flying everywhere in the little factory that day.",
      "",
      "We continue riding across the desert towards Solarae.",
    ].join("\n");
    const sentences = splitSentences(text);
    const at = (needle: string) => sentences.findIndex((x) => x.text.includes(needle));
    const party = ["Ash", "Luna", "Leo", "Dorian", "Amedia"].map(() => ({ kind: "character" as const, sentences: [at("argued")] }));
    const mentions = [
      { kind: "location" as const, sentences: [at("New Dark")] },
      { kind: "character" as const, sentences: [at("New Dark")] },
      ...party,
      { kind: "location" as const, sentences: [at("Solarae")] },
    ];
    const recap = suggestSummary(sentences, mentions, [{ sentences: [at("Tinselwick")] }]);
    expect(recap).toContain("New Dark began");
    expect(recap).toContain("Tinselwick");
    expect(recap).toContain("towards Solarae");
    expect(recap.indexOf("New Dark")).toBeLessThan(recap.indexOf("Tinselwick"));
    // No names at all: still the opening and the end.
    const plain = suggestSummary(sentences);
    expect(plain.startsWith(sentences[0]!.text)).toBe(true);
    expect(plain).toContain("towards Solarae");
  });

  it("always puts the note taker's ! and ★ lines in the recap, without the marker", () => {
    const text = [
      "The morning in New Dark began with Ash asleep among the pigs.",
      "Nothing much happened on the road that afternoon at all.",
      "! The Kin performed a wonderful act of ferocity and scared the townspeople!",
      "★ Dorian ate a cookie as tall as he was.",
      "We continue riding across the desert towards Solarae.",
    ].join("\n");
    const sentences = splitSentences(text);
    expect(sentences.filter((s) => s.highlight).map((s) => s.text)).toEqual([
      "The Kin performed a wonderful act of ferocity and scared the townspeople!",
      "Dorian ate a cookie as tall as he was.",
    ]);
    const recap = suggestSummary(sentences, [], [], 60);
    // Kept even past the length limit, in order, unmarked.
    expect(recap).toContain("The Kin performed a wonderful act of ferocity");
    expect(recap).toContain("Dorian ate a cookie");
    expect(recap).not.toContain("★");
    expect(recap).not.toMatch(/(^|\. )! /);
    expect(stripTags("@Ash rode on.\n! The fake fight!\n  ★ A cookie.")).toBe("Ash rode on.\nThe fake fight!\n  A cookie.");
  });

  it("drafts a key moment that names the place and never repeats the recap", () => {
    const recap = "Ash awoke in the stables. They left for the desert.";
    const m = draftMoment("New Dark", ["Ash", "Dorian Bane", "Ash"], ["Ash awoke in the stables.", "Dorian bought a cookie."], recap);
    expect(m).toEqual({ title: "New Dark · Ash, Dorian", summary: "Dorian bought a cookie." });
    expect(draftMoment("New Dark", [], ["Ash awoke in the stables."], recap)).toEqual({ title: "New Dark", summary: "" });
    expect(draftMoment("Fallcrest", ["A", "B", "C", "D", "E"], [], "").title).toBe("Fallcrest · A, B, C +2");
  });
});
