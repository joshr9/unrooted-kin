import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/seed/chapters";
import { buildSeed } from "@/data/seed";
import {
  buildJournal,
  chapterOf,
  chapterStarts,
  countMentions,
  cropPosition,
  dataNotes,
  excerptFor,
  fold,
  frameRoute,
  groupByChapter,
  groupByLocation,
  groupThreads,
  headingNote,
  lensSessions,
  matchesFilters,
  parsePrefs,
  partyLocation,
  positionsAsOf,
  prevNext,
  routeCaption,
  searchSessions,
  searchTerms,
  sessionRoute,
  tickState,
  timelineHighlight,
} from "./journal";

const data = buildSeed();
const j = buildJournal(data, CHAPTERS);
const entities = [...data.characters, ...data.locations, ...data.lore];

describe("chapters", () => {
  it("covers all 54 sessions in 11 chapters with the agreed ranges", () => {
    expect(j.sessions).toHaveLength(54);
    expect(j.chapters.map((c) => `${c.chapter.id}:${c.from}-${c.to}`)).toEqual([
      "c1:1-10", "c2:11-13", "c3:14-19", "c4:20-22", "c5:23-26", "c6:27-34",
      "c7:35-38", "c8:39-42", "c9:43-46", "c10:47-50", "c11:51-54",
    ]);
  });

  it("keeps ids and numbers as recorded", () => {
    expect(j.byId.get("ep-36-b")?.n).toBe(37);
    expect(j.byId.get("ep-36-b")?.chapterId).toBe("c7");
  });

  it("puts episodes added later in the latest chapter", () => {
    const eps = [...data.episodes, { ...data.episodes[0]!, id: "ep-new", order: 55, number: 55 }];
    expect(chapterOf(chapterStarts(CHAPTERS, eps), 55)?.id).toBe("c11");
  });

  it("survives a deleted first episode", () => {
    const eps = data.episodes.filter((e) => e.id !== "ep-12");
    const starts = chapterStarts(CHAPTERS, eps);
    expect(chapterOf(starts, data.episodes.find((e) => e.id === "ep-13")!.order)?.id).toBe("c2");
    expect(chapterOf(starts, data.episodes.find((e) => e.id === "ep-10")!.order)?.id).toBe("c1");
  });
});

describe("session facts", () => {
  it("de-duplicates places in visit order", () => {
    expect(j.byId.get("ep-02")?.placeIds).toEqual(["glimmerbloom", "thornvale-wilds"]);
  });

  it("notes a heading that differs from the session number", () => {
    expect(headingNote(j.byId.get("ep-01")!.episode)).toBeNull();
    expect(headingNote(j.byId.get("ep-12")!.episode)).toBe("Episode 12");
    expect(headingNote(j.byId.get("ep-19")!.episode)).toBe("EPISODE 19");
  });

  it("takes data notes from open questions", () => {
    expect(dataNotes(data.importQuestions, "ep-09").map((q) => q.id)).toEqual(["q-ep-09"]);
    expect(dataNotes(data.importQuestions, "ep-50")).toEqual([]);
  });

  it("follows campaign order for previous and next", () => {
    expect(prevNext(j, "ep-12").prev?.id).toBe("ep-10");
    expect(prevNext(j, "ep-01").prev).toBeUndefined();
    expect(prevNext(j, j.latest!.id).next).toBeUndefined();
  });

  it("finds the party at the last stop of the latest episode", () => {
    const latest = data.episodes.reduce((a, b) => (b.order > a.order ? b : a));
    const last = data.visits.filter((v) => v.episodeId === latest.id).sort((a, b) => b.sequence - a.sequence)[0];
    expect(partyLocation(data)).toBe(last?.locationId ?? null);
    expect(partyLocation({ episodes: [], visits: [] })).toBeNull();
  });
});

describe("filters and the lens", () => {
  it("filters by place on visits or events, and by character", () => {
    const s = j.byId.get("ep-13")!;
    expect(matchesFilters(s, { placeId: "the-withers" })).toBe(true);
    expect(matchesFilters(s, { placeId: "pyresong" })).toBe(false);
    expect(matchesFilters(s, { characterId: s.characterIds[0] })).toBe(true);
  });

  it("lights sessions where the claimed character is in a key moment", () => {
    const ids = lensSessions(j, "dorian");
    expect(ids.size).toBeGreaterThan(0);
    for (const id of ids) expect(j.byId.get(id)!.characterIds).toContain("dorian");
    expect(lensSessions(j, null).size).toBe(0);
  });
});

describe("grouping", () => {
  it("lists chapters newest first, or oldest first", () => {
    expect(groupByChapter(j, "newest")[0]!.chapter.id).toBe("c11");
    expect(groupByChapter(j, "newest")[0]!.current).toBe(true);
    expect(groupByChapter(j, "oldest")[0]!.rows[0]!.n).toBe(1);
  });

  it("drops chapters with no match when filtering", () => {
    const g = groupByChapter(j, "newest", { placeId: "pyresong" });
    expect(g.map((x) => x.chapter.id)).toEqual(["c6"]);
    expect(g[0]!.rows.length).toBeLessThan(g[0]!.all.length + 1);
  });

  it("groups by place with one appearance per visit", () => {
    const { groups, sessions, appearances } = groupByLocation(j, "newest");
    expect(sessions).toBe(54);
    expect(appearances).toBe(j.sessions.reduce((n, s) => n + s.placeIds.length, 0));
    expect(groups[0]!.last).toBeGreaterThanOrEqual(groups[1]!.last);
    expect(groups.find((g) => g.locationId === "glimmerbloom")!.first).toBe(1);
  });

  it("lists threads and mysteries by latest beat with dated beats", () => {
    const t = groupThreads(j, data.lore, "newest");
    expect(t.every((g) => g.lore.kind === "thread" || g.lore.kind === "mystery")).toBe(true);
    for (let i = 1; i < t.length; i++) expect(t[i - 1]!.last).toBeGreaterThanOrEqual(t[i]!.last);
    const fam = t.find((g) => g.lore.id === "thread-dorian-family")!;
    expect(fam.beats[0]!.session.n).toBe(fam.last);
  });
});

describe("search", () => {
  it("folds case and accents without shifting indexes", () => {
    expect(fold("Élan")).toBe("elan");
    expect(fold("Élan").length).toBe(4);
  });

  it("expands aliases (Ashe → Ash)", () => {
    expect(searchTerms("Ashe", entities)).toEqual(expect.arrayContaining(["ashe", "ash"]));
    expect(searchTerms("  ", entities)).toEqual([]);
    expect(searchTerms("zzqx", entities)).toEqual(["zzqx"]);
  });

  it("returns an excerpt around the first hit, title first", () => {
    const s = j.byId.get("ep-01")!;
    const ex = excerptFor(s, ["mossy mug"])!;
    expect(ex.field).toBe("title");
    expect(ex.hit).toBe("Mossy Mug");
  });

  it("counts non-overlapping mentions", () => {
    expect(countMentions("Ashe and Ash and ash", ["ashe", "ash"])).toBe(3);
  });

  it("matches at the start of words", () => {
    expect(countMentions("washed ashore, Ash", ["ash"])).toBe(2);
  });

  it("searches titles, summaries and notes, with filters and sort", () => {
    const r = searchSessions(j, searchTerms("Heartseed", entities), "newest");
    expect(r.length).toBeGreaterThan(1);
    expect(r[0]!.session.n).toBeGreaterThan(r[r.length - 1]!.session.n);
    const filtered = searchSessions(j, searchTerms("Heartseed", entities), "oldest", { placeId: "glimmerbloom" });
    expect(filtered.every((x) => matchesFilters(x.session, { placeId: "glimmerbloom" }))).toBe(true);
    expect(searchSessions(j, [], "newest")).toEqual([]);
  });
});

describe("timeline", () => {
  const thread = { title: "Dorian's family", beats: 3, sessionIds: new Set(["ep-01", "ep-07"]) };
  const lens = { id: "dorian", name: "Dorian", sessionIds: new Set(["ep-02"]) };

  it("prefers search, then thread, then lens", () => {
    expect(timelineHighlight(j, { narrowing: new Set(["ep-01"]), thread, lens }).hint).toBe("1 of 54 sessions matches");
    expect(timelineHighlight(j, { narrowing: null, thread, lens }).hint).toBe("Dorian's family: 3 beats across 2 sessions");
    expect(timelineHighlight(j, { narrowing: null, lens }).hint).toBe("Dorian is in the recorded key moments of 1 of 54 sessions");
    expect(timelineHighlight(j, { narrowing: null }).mode).toBe("none");
  });

  it("lights a character filter in that character's colour", () => {
    const amedia = { id: "amedia", name: "Amedia" };
    const h = timelineHighlight(j, { narrowing: new Set(["ep-01", "ep-02"]), character: amedia, lens });
    expect(h).toMatchObject({ mode: "character", toneCharacterId: "amedia", hint: "Amedia is in the recorded key moments of 2 of 54 sessions" });
    expect(tickState("ep-01", "ep-03", h)).toBe("tone");
    expect(timelineHighlight(j, { narrowing: new Set(["ep-01"]), character: { ...amedia, placeName: "Glimmerbloom" } }).hint).toBe("Amedia at Glimmerbloom: 1 of 54 sessions");
    expect(timelineHighlight(j, { narrowing: new Set(["ep-01"]) }).toneCharacterId).toBeNull();
  });

  it("marks ticks", () => {
    const h = timelineHighlight(j, { narrowing: null, lens });
    expect(tickState("ep-02", "ep-03", h)).toBe("tone");
    expect(tickState("ep-01", "ep-03", h)).toBe("dim");
    expect(tickState("ep-03", "ep-03", h)).toBe("selected");
    expect(tickState("ep-01", "ep-03", timelineHighlight(j, { narrowing: null }))).toBe("default");
  });
});

describe("route framing", () => {
  it("clamps zoom between 1.3 and 3.4", () => {
    expect(frameRoute([{ x: 0.5, y: 0.5 }], 2.4).zoom).toBe(3.4);
    expect(frameRoute([{ x: 0.05, y: 0.1 }, { x: 0.95, y: 0.9 }], 2.4).zoom).toBe(1.3);
  });

  it("keeps framed points inside the frame", () => {
    const pts = [{ x: 0.3, y: 0.4 }, { x: 0.45, y: 0.5 }];
    const f = frameRoute(pts, 2.4);
    for (const p of pts) expect(f.inView(f.at(p))).toBe(true);
  });

  it("never invents positions for unplaced places", () => {
    const at = positionsAsOf(data, 100);
    const s = j.byId.get("ep-36-a")!; // bait shack and Seiros lighthouse: both unplaced
    const r = sessionRoute(s, at);
    expect(r.mapped).toHaveLength(0);
    expect(r.unmapped).toBe(2);
    expect(routeCaption(1, 1, false, "x")).toBe("Route in the order the notes describe it · 1 place isn’t on the map yet");
    expect(routeCaption(0, 2, false, "Seiros")).toBe("2 places in this session aren’t on the map yet; showing Seiros.");
    expect(routeCaption(0, 0, false, "Seiros")).toBe("No place recorded for this session; showing Seiros.");
  });

  it("uses positions as of the session (Skyrend falls in session 46)", () => {
    const order = (id: string) => data.episodes.find((e) => e.id === id)!.order;
    expect(positionsAsOf(data, order("ep-45"))("skyrend")).toEqual({ x: 0.579, y: 0.105 });
    expect(positionsAsOf(data, order("ep-43"))("skyrend")).not.toEqual({ x: 0.579, y: 0.105 });
  });

  it("centres crops and clamps at the edges", () => {
    expect(cropPosition(null, 3, 5)).toBe("50% 50%");
    expect(cropPosition({ x: 0, y: 0 }, 3, 5)).toBe("0.0% 0.0%");
    expect(cropPosition({ x: 1, y: 1 }, 3, 5)).toBe("100.0% 100.0%");
  });
});

describe("saved settings", () => {
  it("ignores malformed data", () => {
    expect(parsePrefs("{bad")).toMatchObject({ group: "chapters", sort: "newest", lens: false, sel: null });
    expect(parsePrefs(JSON.stringify({ group: "threads", sort: "oldest", lens: true, open: ["c1", 3], sel: "ep-02" }))).toEqual({
      group: "threads", sort: "oldest", lens: true, open: ["c1"], sel: "ep-02",
    });
  });
});
