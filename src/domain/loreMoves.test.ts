import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/seed/chapters";
import { buildSeed } from "@/data/seed";
import { buildAxis, loreTimeline, mentionIndex } from "./lore";
import { applyLoreMoves, effectiveMode, type LoreMove } from "./loreMoves";
import { Episode, Event, Lore } from "./schema";

const data = buildSeed();
const next = Math.max(...data.episodes.map((e) => e.order)) + 1;
const epId = `ep-${next}-test`;
const episode = Episode.parse({ id: epId, origin: "user", order: next, number: next, label: `Episode ${next}`, title: "New", sourceFile: "x", lineStart: 1, lineEnd: 1 });
const evt = (i: number, loreIds: string[] = []) => Event.parse({ id: `evt-${epId}-${i}`, origin: "user", episodeId: epId, sequence: i, title: "t", loreIds });
const [a, b, c] = data.lore;
const move = (loreId: string, mode: LoreMove["mode"], text = "", certainty: LoreMove["certainty"] = "fact"): LoreMove => ({ loreId, mode, text, certainty });

describe("effectiveMode", () => {
  it("only keeps a beat when something was typed", () => {
    expect(effectiveMode({ mode: "beat", text: "  The seal cracked.  " })).toBe("beat");
    expect(effectiveMode({ mode: "beat", text: "   " })).toBe("tag");
    expect(effectiveMode({ mode: "tag", text: "ignored" })).toBe("tag");
  });
});

describe("applyLoreMoves", () => {
  it("appends a dated beat with the typed text and certainty, keeping earlier beats", () => {
    const r = applyLoreMoves([move(a!.id, "beat", "  Heard it in the tavern. ", "rumor")], epId, data.lore, [evt(1)]);
    expect(r.lore).toHaveLength(1);
    const out = r.lore[0]!;
    expect(out.facts.slice(0, -1)).toEqual(a!.facts);
    expect(out.facts.at(-1)).toMatchObject({ text: "Heard it in the tavern.", episodeId: epId, certainty: "rumor" });
    expect(r.events[0]!.loreIds).toEqual([]);
  });

  it("marks source entries edited by the user, as the Lore page's beat dialog does", () => {
    const src = Lore.parse({ id: "src", origin: "source", kind: "thread", title: "S" });
    const usr = Lore.parse({ id: "usr", origin: "user", kind: "thread", title: "U" });
    const r = applyLoreMoves([move("src", "beat", "x"), move("usr", "beat", "y")], epId, [src, usr], []);
    expect(r.lore.find((l) => l.id === "src")!.editedByUser).toBe(true);
    expect(r.lore.find((l) => l.id === "usr")!.editedByUser).toBe(false);
  });

  it("tags every event of the session without duplicating ids, and leaves other sessions alone", () => {
    const other = Event.parse({ id: "evt-other", origin: "user", episodeId: "ep-1", sequence: 1, title: "o" });
    const r = applyLoreMoves([move(a!.id, "tag"), move(b!.id, "tag")], epId, data.lore, [evt(1, [a!.id]), evt(2), other]);
    expect(r.events[0]!.loreIds).toEqual([a!.id, b!.id]);
    expect(r.events[1]!.loreIds).toEqual([a!.id, b!.id]);
    expect(r.events[2]).toBe(other);
    expect(r.lore).toEqual([]);
  });

  it("never invents a beat: an empty beat becomes a tag", () => {
    const r = applyLoreMoves([move(a!.id, "beat", "  ")], epId, data.lore, [evt(1)]);
    expect(r.lore).toEqual([]);
    expect(r.events[0]!.loreIds).toEqual([a!.id]);
  });

  it("reports tags that can't land on a session with no events", () => {
    const r = applyLoreMoves([move(a!.id, "tag"), move(b!.id, "beat", "kept")], epId, data.lore, []);
    expect(r.unplaced).toEqual([a!.id]);
    expect(r.lore.map((l) => l.id)).toEqual([b!.id]);
  });

  it("ignores unknown entries and repeated picks", () => {
    const r = applyLoreMoves([move("nope", "beat", "x"), move(c!.id, "beat", "one"), move(c!.id, "beat", "two")], epId, data.lore, []);
    expect(r.lore).toHaveLength(1);
    expect(r.lore[0]!.facts.at(-1)!.text).toBe("one");
  });

  it("keeps beat ids unique if the entry already has one for this session", () => {
    const has = Lore.parse({ id: "h", kind: "thread", title: "H", facts: [{ id: `fact-${epId}-h`, text: "old" }] });
    const r = applyLoreMoves([move("h", "beat", "new")], epId, [has], []);
    expect(new Set(r.lore[0]!.facts.map((f) => f.id)).size).toBe(2);
  });

  it("puts the new session on the Lore board: a beat in one lane, a mention in another", () => {
    const r = applyLoreMoves([move(a!.id, "beat", "Moved."), move(b!.id, "tag")], epId, data.lore, [evt(1)]);
    const axis = buildAxis([...data.episodes, episode], CHAPTERS);
    const mentions = mentionIndex([...data.events, ...r.events]);
    const beatLane = loreTimeline(r.lore[0]!, axis, mentions);
    expect(beatLane.beats.some((x) => x.session.id === epId)).toBe(true);
    const tagLane = loreTimeline(b!, axis, mentions);
    expect(tagLane.mentions.some((s) => s.id === epId)).toBe(true);
    expect(tagLane.last).toBe(next);
  });
});
