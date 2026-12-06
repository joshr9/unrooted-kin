import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/seed/chapters";
import { buildSeed } from "@/data/seed";
import {
  activeLately,
  axisDomain,
  buildAxis,
  chapterSegments,
  entryMeta,
  eventPeopleIndex,
  gridlines,
  groupCounts,
  inZoom,
  introLine,
  involves,
  laneMeta,
  loreGroup,
  loreMembers,
  loreTimeline,
  mentionIndex,
  mentionTip,
  parseKindFilter,
  parseLorePrefs,
  parseTrail,
  pct,
  pushTrail,
  searchLore,
  sessionAt,
  sortLanes,
  statusLine,
  tipSide,
} from "./lore";
import { Episode, Lore, type Fact } from "./schema";

const data = buildSeed();
const axis = buildAxis(data.episodes, CHAPTERS);
const mentions = mentionIndex(data.events);
const lore = (id: string) => data.lore.find((l) => l.id === id)!;

const fact = (id: string, episodeId: string | null, text = "x", certainty: Fact["certainty"] = "fact"): Fact => ({
  id, text, episodeId, certainty, locationId: null, characterIds: [], loreIds: [], sourceRefs: [],
});
const ep = (order: number) =>
  Episode.parse({ id: `ep-x${order}`, origin: "user", order, label: `Episode ${order}`, number: order, title: `Session ${order} title`, sourceFile: "x", lineStart: 0, lineEnd: 0 });

describe("axis", () => {
  it("takes N, the latest session and the chapter ranges from the data", () => {
    const maxN = Math.max(...data.episodes.map((e) => e.number ?? e.order));
    expect(axis.n).toBe(maxN);
    expect(axis.latest?.n).toBe(maxN);
    expect(axis.chapters[0]!.from).toBe(1);
    expect(axis.chapters[axis.chapters.length - 1]!.to).toBe(maxN);
    // Chapters tile the axis without gaps or overlaps.
    for (let i = 1; i < axis.chapters.length; i++) expect(axis.chapters[i]!.from).toBe(axis.chapters[i - 1]!.to + 1);
  });

  it("widens when a new episode is added: N, latest and the last chapter all follow", () => {
    const next = Math.max(...data.episodes.map((e) => e.order)) + 1;
    const wider = buildAxis([...data.episodes, ep(next)], CHAPTERS);
    expect(wider.n).toBe(axis.n + 1);
    expect(wider.latest?.id).toBe(`ep-x${next}`);
    expect(wider.chapters[wider.chapters.length - 1]!.to).toBe(axis.n + 1);
    expect(axisDomain(wider).hi).toBe(axisDomain(axis).hi + 1);
    expect(pct(axis.n, axisDomain(wider))).toBeLessThan(pct(axis.n, axisDomain(axis)));
  });

  it("zooms to a chapter and maps positions", () => {
    const full = axisDomain(axis);
    expect(pct(0.5, full)).toBe(0);
    expect(pct(axis.n + 0.5, full)).toBe(100);
    const c = axis.chapters[2]!;
    const z = axisDomain(axis, c.id);
    expect(z.chapter?.id).toBe(c.id);
    expect(pct(c.from - 0.5, z)).toBe(0);
    expect(pct(c.to + 0.5, z)).toBe(100);
    expect(axisDomain(axis, "nope").chapter).toBeNull();
  });

  it("finds the session under the pointer", () => {
    const d = axisDomain(axis);
    expect(sessionAt(0, d)).toBe(1);
    expect(sessionAt(1, d)).toBe(axis.n);
    expect(sessionAt(-0.1, d)).toBeNull();
    expect(sessionAt(1.2, d)).toBeNull();
  });

  it("draws gridlines and clipped chapter segments inside the domain", () => {
    const d = axisDomain(axis);
    expect(gridlines(axis, d)).toHaveLength(axis.chapters.length - 1);
    const segs = chapterSegments(axis, d);
    expect(segs).toHaveLength(axis.chapters.length);
    expect(segs.reduce((a, s) => a + s.width, 0)).toBeCloseTo(100);
    const z = axisDomain(axis, axis.chapters[1]!.id);
    expect(chapterSegments(axis, z).every((s) => s.left >= 0 && s.left + s.width <= 100.0001)).toBe(true);
    expect(gridlines(axis, z)).toEqual([]);
  });

  it("flips tooltips near the right edge", () => {
    expect(tipSide(10)).toBe("left");
    expect(tipSide(90)).toBe("right");
  });
});

describe("timelines", () => {
  it("separates beats from mentions and finds first/last", () => {
    const t = loreTimeline(lore("thread-dorian-family"), axis, mentions);
    expect(t.beats.length).toBe(lore("thread-dorian-family").facts.length);
    expect(t.beats.map((b) => b.session.n)).toEqual([...t.beats.map((b) => b.session.n)].sort((a, b) => a - b));
    const beatSessions = new Set(t.beats.map((b) => b.session.id));
    expect(t.mentions.every((m) => !beatSessions.has(m.id))).toBe(true);
    expect(t.first).toBe(t.sessions[0]!.n);
    expect(t.last).toBe(t.sessions[t.sessions.length - 1]!.n);
  });

  it("carries the tagging events' titles on each mention, in sequence order", () => {
    const ev = (title: string, sequence: number) => ({ episodeId: axis.sessions[0]!.id, loreIds: ["m"], title, sequence });
    const e = Lore.parse({ id: "m", origin: "user", kind: "artifact", title: "M" });
    const t = loreTimeline(e, axis, mentionIndex([ev("Second", 2), ev("First", 1)]));
    expect(t.mentions[0]!.events).toEqual(["First", "Second"]);
    expect(mentionTip(t.mentions[0]!)).toBe("First · Second");
    expect(mentionTip({ events: [] })).toBe("Comes up in this session.");
  });

  it("keeps undated facts apart and handles an entry with nothing", () => {
    const e = Lore.parse({ id: "x", origin: "user", kind: "artifact", title: "X", facts: [fact("f1", null), fact("f2", "ep-gone")] });
    const t = loreTimeline(e, axis, new Map());
    expect(t.beats).toEqual([]);
    expect(t.undated).toHaveLength(2);
    expect(t.first).toBeNull();
    expect(activeLately(t, axis)).toBe(false);
    expect(laneMeta("item", t, 0)).toBe("Not tagged in any session yet");
    expect(entryMeta("artifact", t, 0)).toBe("2 beats, none tied to a session yet");
  });

  it("is active lately when the last session falls in the newest chapter", () => {
    const newest = axis.chapters[axis.chapters.length - 1]!;
    expect(activeLately({ last: newest.from }, axis)).toBe(true);
    expect(activeLately({ last: newest.from - 1 }, axis)).toBe(false);
  });

  it("filters lanes to a zoomed chapter", () => {
    const c = axis.chapters[0]!;
    const d = axisDomain(axis, c.id);
    expect(inZoom({ first: c.from, last: c.from }, d)).toBe(true);
    expect(inZoom({ first: c.to + 1, last: c.to + 3 }, d)).toBe(false);
    expect(inZoom({ first: null, last: null }, d)).toBe(false);
    expect(inZoom({ first: null, last: null }, axisDomain(axis))).toBe(true);
  });
});

describe("groups, members and the lens", () => {
  it("groups artifacts and discoveries together", () => {
    expect(loreGroup("artifact")).toBe("item");
    expect(loreGroup("discovery")).toBe("item");
    expect(loreGroup("deity")).toBe("other");
    expect(parseKindFilter("item")).toBe("item");
    expect(parseKindFilter("bogus")).toBe("all");
    const c = groupCounts(data.lore);
    expect(c.thread + c.mystery + c.faction + c.item + c.other).toBe(data.lore.length);
  });

  it("counts members from affiliations and the entry's people", () => {
    const f = lore("unrooted-kin");
    const members = loreMembers(f, data.characters);
    const expected = data.characters.filter((c) => c.affiliations.includes(f.id) || f.characterIds.includes(c.id));
    expect(members.map((m) => m.id).sort()).toEqual(expected.map((m) => m.id).sort());
  });

  it("puts my character in the lens through people, members, beats or events", () => {
    const people = eventPeopleIndex([{ loreIds: ["e"], characterIds: ["me"] }]);
    const base = Lore.parse({ id: "e", origin: "user", kind: "mystery", title: "E" });
    expect(involves(base, "me", [], people)).toBe(true);
    expect(involves({ ...base, id: "f" }, "me", [], people)).toBe(false);
    expect(involves({ ...base, id: "f", characterIds: ["me"] }, "me", [], people)).toBe(true);
    expect(involves({ ...base, id: "f" }, "me", [{ id: "me" }], people)).toBe(true);
    expect(involves({ ...base, id: "f", facts: [{ ...fact("a", null), characterIds: ["me"] }] }, "me", [], people)).toBe(true);
    expect(involves(base, null, [], people)).toBe(false);
  });
});

describe("search", () => {
  const e = Lore.parse({ id: "s", origin: "user", kind: "thread", title: "Ash's family", aliases: ["Nezzick"], summary: "A brother", facts: [fact("b1", "ep-01", "A frozen workshop"), fact("b2", "ep-02", "Other")] });
  it("matches titles, aliases and summaries without lighting beats", () => {
    expect(searchLore(e, "nezz")).toMatchObject({ shown: true, entryHit: true });
    expect(searchLore(e, "BROTHER").beatIds.size).toBe(0);
  });
  it("matches beat text and marks only those beats", () => {
    const m = searchLore(e, "workshop");
    expect(m).toMatchObject({ shown: true, entryHit: false });
    expect([...m.beatIds]).toEqual(["b1"]);
  });
  it("hides entries with no match; an empty query shows everything", () => {
    expect(searchLore(e, "zzz").shown).toBe(false);
    expect(searchLore(e, "  ").shown).toBe(true);
  });
});

describe("ordering and sentences", () => {
  const lane = (title: string, first: number | null, last: number | null) => ({ entry: { title }, timeline: { first, last } });
  it("orders by latest activity or campaign order, undated last", () => {
    const ls = [lane("A", 1, 10), lane("B", 5, 50), lane("C", null, null), lane("D", 3, 50)];
    expect(sortLanes(ls, "latest").map((l) => l.entry.title)).toEqual(["B", "D", "A", "C"]);
    expect(sortLanes(ls, "campaign").map((l) => l.entry.title)).toEqual(["A", "D", "B", "C"]);
  });

  it("builds the intro line from live counts", () => {
    expect(introLine({ thread: 6, mystery: 5, faction: 12, item: 14, other: 0 })).toBe(
      "Six threads we follow, five mysteries, twelve factions and fourteen artifacts and finds, all on one timeline. Click a chapter to zoom in.",
    );
    expect(introLine({ thread: 1, mystery: 1, faction: 0, item: 1, other: 2 })).toMatch(/^One thread we follow, one mystery, no factions, one artifact or find and two other entries/);
  });

  it("writes lane and entry meta lines", () => {
    const t = loreTimeline(lore("thread-dorian-family"), axis, mentions);
    expect(laneMeta("thread", t, 0)).toBe(`${t.beats.length} beats · Sessions ${t.first}–${t.last}`);
    expect(laneMeta("faction", { ...t }, 1)).toMatch(/^1 member · /);
    expect(entryMeta("thread", t, 0)).toBe(`Followed from session ${t.first} to ${t.last} · ${t.beats.length} beats`);
    const one = { ...t, beats: t.beats.slice(0, 1), first: 52, last: 54 };
    expect(entryMeta("mystery", one, 0)).toBe("Raised in session 52 · latest clue in session 54 · 1 clue");
    expect(entryMeta("faction", { ...t, first: 4, last: 41 }, 12)).toBe("Active from session 4 to 41 · 12 known members");
    expect(entryMeta("artifact", { ...t, first: 41, last: 51 }, 0)).toBe("First appears in session 41 · last in 51");
  });

  it("picks the status line: hover, then search, then lens", () => {
    const s = axis.sessions[0]!;
    expect(statusLine({ hover: s, query: "x", shown: 2, lens: null })?.tone).toBe("guide");
    expect(statusLine({ hover: null, query: "x", shown: 1, lens: null })?.text).toMatch(/^1 entry matches/);
    expect(statusLine({ hover: null, query: "", shown: 0, lens: { name: "Dorian", count: 3 } })?.text).toBe("Dorian is part of 3 entries");
    expect(statusLine({ hover: null, query: "", shown: 0, lens: null })).toBeNull();
  });
});

describe("trail and prefs", () => {
  it("builds a back trail and cuts it when returning", () => {
    expect(pushTrail([], "a", "b")).toEqual(["a"]);
    expect(pushTrail(["a"], "b", "c")).toEqual(["a", "b"]);
    expect(pushTrail(["a", "b"], "c", "a")).toEqual([]);
    expect(parseTrail({ trail: ["a", 1] })).toEqual(["a"]);
    expect(parseTrail(null)).toEqual([]);
  });
  it("parses saved prefs defensively", () => {
    expect(parseLorePrefs(null)).toEqual({ lens: false, order: "latest", hidden: [], last: null });
    expect(parseLorePrefs("{bad")).toEqual({ lens: false, order: "latest", hidden: [], last: null });
    expect(parseLorePrefs(JSON.stringify({ lens: true, order: "campaign", hidden: ["item", "x"], last: "a" }))).toEqual({ lens: true, order: "campaign", hidden: ["item"], last: "a" });
  });
});
