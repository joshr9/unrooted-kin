import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { draftMoment, parseNotes, splitSentences, suggestSummary } from "./parseNotes";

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

  it("builds the recap from the start, middle and end of the night, preferring named sentences", () => {
    const text = [
      "The morning was quiet and nobody said much at all.",
      "Ash and Dorian rode out of New Dark before the sun rose.",
      "The road went on for a long while with little to see.",
      "Grace met them at the ford and warned them about the city.",
      "Everyone was tired and the camp was cold that night.",
      "At Solarae the gates were shut and Amedia went missing.",
    ].join(" ");
    const sentences = splitSentences(text);
    const mentions = [{ sentences: [1] }, { sentences: [1] }, { sentences: [3] }, { sentences: [5] }];
    expect(suggestSummary(sentences, mentions)).toBe(`${sentences[1]!.text} ${sentences[3]!.text} ${sentences[5]!.text}`);
    // No known names: the opening sentences.
    expect(suggestSummary(sentences)).toBe(sentences.slice(0, 3).map((s) => s.text).join(" "));
  });

  it("drafts a key moment that names the place and never repeats the recap", () => {
    const recap = "Ash awoke in the stables. They left for the desert.";
    const m = draftMoment("New Dark", ["Ash", "Dorian Bane", "Ash"], ["Ash awoke in the stables.", "Dorian bought a cookie."], recap);
    expect(m).toEqual({ title: "New Dark · Ash, Dorian", summary: "Dorian bought a cookie." });
    expect(draftMoment("New Dark", [], ["Ash awoke in the stables."], recap)).toEqual({ title: "New Dark", summary: "" });
    expect(draftMoment("Fallcrest", ["A", "B", "C", "D", "E"], [], "").title).toBe("Fallcrest · A, B, C +2");
  });
});
