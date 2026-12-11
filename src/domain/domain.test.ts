import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { imageBounds, imageCorners, roundNorm, toLngLat, toNorm } from "@/features/map/coords";
import { resolveLocation } from "./history";
import { checkIntegrity } from "./integrity";
import { journeySegments } from "./routes";
import { ImportQuestion, Location, LocationChange, Visit, type CampaignData, type NormPoint } from "./schema";
import { planSeed } from "./seedMerge";
import {
  eventsInFilter,
  indexEpisodes,
  locationStatus,
  notesInFilter,
  orderedVisits,
  place,
  visitsInFilter,
  type TimelineFilter,
} from "./timeline";
import { makeExport, previewImport } from "./transfer";

const seed = buildSeed();
const index = indexEpisodes(seed.episodes);
const orderOf = (id: string) => index.get(id)!;

describe("coordinate adapter", () => {
  const size = { width: 3092, height: 2318 };
  it("lays the image out as an upright box with the right aspect", () => {
    const [tl, tr, br, bl] = imageCorners(size);
    expect(tl[0]).toBeCloseTo(bl[0], 12);
    expect(tr[0]).toBeCloseTo(br[0], 12);
    expect(tl[1]).toBeCloseTo(tr[1], 12);
    expect(tl[1]).toBeGreaterThan(bl[1]); // north is up
    const [[w, s], [e, n]] = imageBounds(size);
    expect(w).toBeLessThan(e);
    expect(s).toBeLessThan(n);
  });
  it("round-trips normalized points for any image size (zoom/pitch/resize independent)", () => {
    for (const sz of [size, { width: 512, height: 4096 }, { width: 4000, height: 1000 }]) {
      for (const p of [{ x: 0.123, y: 0.987 }, { x: 0.5, y: 0.5 }, { x: 0, y: 1 }, { x: 1, y: 0 }]) {
        const [lng, lat] = toLngLat(p, sz);
        const back = toNorm({ lng, lat }, sz);
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
      }
    }
  });
  it("is linear in Mercator, so pins stay on the art between the corners", () => {
    // Halfway in normalized space must be halfway between corners in Mercator y.
    const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const top = merc(toLngLat({ x: 0, y: 0 }, size)[1]);
    const bottom = merc(toLngLat({ x: 0, y: 1 }, size)[1]);
    const mid = merc(toLngLat({ x: 0, y: 0.5 }, size)[1]);
    expect(mid).toBeCloseTo((top + bottom) / 2, 12);
  });
  it("clamps drops outside the image and rounds tidily", () => {
    expect(toNorm({ lng: 179, lat: -80 }, size)).toEqual({ x: 1, y: 1 });
    expect(roundNorm({ x: 0.123456, y: 0.987654 })).toEqual({ x: 0.1235, y: 0.9877 });
  });
});

describe("seed dataset", () => {
  it("has no dangling references", () => {
    expect(checkIntegrity(seed)).toEqual([]);
  });
  it("numbers episodes 1–54 in source order and keeps the original headings", () => {
    expect(seed.episodes).toHaveLength(54);
    expect(seed.episodes.map((e) => e.number)).toEqual(seed.episodes.map((_, i) => i + 1));
    expect(seed.episodes.map((e) => e.order)).toEqual(seed.episodes.map((_, i) => i + 1));
    expect(seed.episodes.filter((e) => e.label === "Episode 36")).toHaveLength(2);
    const by = (id: string) => seed.episodes.find((e) => e.id === id)!;
    expect(by("ep-12").number).toBe(11); // the notes skip "Episode 11"
    expect(by("ep-36-b").number).toBe(37);
    expect(by("ep-45").number).toBe(46); // Skyrend falls
    expect(by("ep-53").number).toBe(54);
    expect(seed.episodes.every((e) => e.flags.length === 0)).toBe(true);
    expect(seed.importQuestions.some((q) => q.topic === "numbering")).toBe(false);
  });
  it("preserves the complete original notes", () => {
    const ep24 = seed.episodeTexts.find((t) => t.episodeId === "ep-24")!;
    expect(ep24.text).toContain("Hilda Honeyspin");
    expect(seed.episodeTexts.find((t) => t.episodeId === "ep-53")!.text).toContain("New Dark");
  });
  it("places only locations with map evidence, and says why", () => {
    const placed = seed.locations.filter((l) => l.position !== null);
    // 24 note places with labelled pins + 25 map-only landmarks + 2 inferred regions.
    expect(placed.length).toBe(51);
    for (const l of placed) {
      const fromLabel = l.sourceRefs.some((r) => r.file.startsWith("LegendKeeper"));
      const inferred = ["umbramarsh", "smoke-wood"].includes(l.id);
      expect(fromLabel || inferred).toBe(true);
      expect(l.positionNote.length).toBeGreaterThan(10);
      expect(l.mapId).toBe("map-world");
    }
    for (const id of ["beacon-of-neroes", "seiros-lighthouse", "hell", "cult-cavern"]) {
      expect(seed.locations.find((l) => l.id === id)!.position).toBeNull();
    }
    const landmark = seed.locations.find((l) => l.id === "muddington")!;
    expect(landmark.firstEpisodeId).toBeNull();
  });
  it("records Wavecradle's episodes 24–27 in order, with the related people", () => {
    const wc = seed.events.filter((e) => e.locationId === "wavecradle");
    const by = (ep: string) => wc.filter((e) => e.episodeId === ep).map((e) => e.title);
    expect(by("ep-24")).toEqual(
      expect.arrayContaining(["Met Hilda Honeyspin", "Building local support", "Won the Champion's Cup"]),
    );
    expect(by("ep-25")).toContain("Festival of the Drowned tournament");
    expect(by("ep-26")).toContain("Won the battle of the bands");
    expect(by("ep-27")).toContain("Departed toward Embercradle");
    const people = new Set(wc.filter((e) => ["ep-24", "ep-25", "ep-26"].includes(e.episodeId)).flatMap((e) => e.characterIds));
    for (const p of ["hilda", "aurelian", "jarreth"]) expect(people.has(p)).toBe(true);
    for (const e of wc) expect(e.sourceRefs[0]?.line).toBeGreaterThan(0);
  });
});

describe("timeline filtering", () => {
  it("keeps repeated visits in chronological order", () => {
    const wcVisits = orderedVisits(seed.visits.filter((v) => v.locationId === "wavecradle"), index);
    const orders = wcVisits.map((v) => orderOf(v.episodeId));
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(wcVisits.map((v) => v.episodeId)).toEqual(
      ["ep-15", "ep-16", "ep-17", "ep-18", "ep-24", "ep-25", "ep-26", "ep-27"],
    );
    // within-episode sequence: ep-13 goes docks → bridge → Withers → cavern
    const ep13 = visitsInFilter(seed.visits, { mode: "episode", order: orderOf("ep-13") }, index);
    expect(ep13.map((v) => v.locationId)).toEqual(["moonfall-docks", "falondins-reach", "the-withers", "cult-cavern"]);
  });

  it("hides later discoveries when viewing through an earlier episode", () => {
    const through20: TimelineFilter = { mode: "through", order: orderOf("ep-20") };
    const pyresong = seed.locations.find((l) => l.id === "pyresong")!;
    const glimmer = seed.locations.find((l) => l.id === "glimmerbloom")!;
    expect(locationStatus(pyresong, seed, through20, index).known).toBe(false);
    expect(locationStatus(glimmer, seed, through20, index).visited).toBe(true);
    const evts = eventsInFilter(seed.events, through20, index);
    expect(evts.every((e) => orderOf(e.episodeId) <= orderOf("ep-20"))).toBe(true);
    expect(evts.some((e) => e.title === "Won the Champion's Cup")).toBe(false);
  });

  it("'this episode' isolates one episode's activity", () => {
    const only26: TimelineFilter = { mode: "episode", order: orderOf("ep-26") };
    const evts = eventsInFilter(seed.events, only26, index);
    expect(new Set(evts.map((e) => e.episodeId))).toEqual(new Set(["ep-26"]));
    const wc = seed.locations.find((l) => l.id === "wavecradle")!;
    const gb = seed.locations.find((l) => l.id === "glimmerbloom")!;
    expect(locationStatus(wc, seed, only26, index).active).toBe(true);
    const g = locationStatus(gb, seed, only26, index);
    expect(g.known && g.visited && !g.active).toBe(true); // context, not highlighted
  });

  it("keeps undated player notes apart instead of guessing", () => {
    const notes = [
      { id: "n1", body: "dated", episodeId: "ep-05", createdAt: "2026-01-01" },
      { id: "n2", body: "undated", episodeId: null, createdAt: "2026-01-02" },
      { id: "n3", body: "later", episodeId: "ep-40", createdAt: "2026-01-03" },
    ].map((n) => ({ ...n, origin: "user" as const, kind: "memory" as const, status: "writing" as const, editedByUser: false, authorName: "", authorId: null, authorCharacterId: null, locationId: null, characterId: null, loreId: null, private: false }));
    const r = notesInFilter(notes, { mode: "through", order: orderOf("ep-10") }, index);
    expect(r.dated.map((n) => n.id)).toEqual(["n1"]);
    expect(r.undated.map((n) => n.id)).toEqual(["n2"]);
    expect(place(null, { mode: "all" }, index)).toBe("undated");
  });
});

describe("journey routes", () => {
  const pts: Record<string, NormPoint | null> = { a: { x: 0.1, y: 0.1 }, b: { x: 0.5, y: 0.5 }, c: null, d: { x: 0.9, y: 0.9 } };
  const v = (id: string, locationId: string, episodeId: string, sequence: number) =>
    Visit.parse({ id, locationId, episodeId, sequence });
  const positionOf = (id: string) => ({ position: pts[id] ?? null, onThisMap: id !== "elsewhere", positionNeeded: false });

  it("connects consecutive placed stops and collapses repeats", () => {
    const visits = [v("1", "a", "ep-01", 1), v("2", "a", "ep-01", 2), v("3", "b", "ep-02", 1)];
    const { segments } = journeySegments(visits, positionOf, index);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.from).toEqual(pts.a);
  });

  it("never bridges across an unknown stop", () => {
    const visits = [v("1", "a", "ep-01", 1), v("2", "c", "ep-02", 1), v("3", "d", "ep-03", 1), v("4", "elsewhere", "ep-04", 1), v("5", "b", "ep-05", 1)];
    const { segments, breaks } = journeySegments(visits, positionOf, index);
    expect(segments.map((s) => [s.fromVisit.locationId, s.toVisit.locationId])).toEqual([]);
    expect(breaks.map((b) => b.reason)).toEqual(["unplaced", "other-map"]);
  });

  it("with the real seed, Hell and the teleport cavern break the journey", () => {
    const byId = new Map(seed.locations.map((l) => [l.id, l]));
    const { segments, breaks } = journeySegments(
      seed.visits,
      (id) => ({ position: byId.get(id)?.position ?? null, onThisMap: byId.get(id)?.mapId === "map-world", positionNeeded: false }),
      index,
    );
    expect(segments.length).toBeGreaterThan(10);
    const touches = (id: string) => segments.some((s) => s.fromVisit.locationId === id || s.toVisit.locationId === id);
    expect(touches("hell") || touches("cult-cavern")).toBe(false);
    expect(breaks.map((b) => b.visit.locationId)).toEqual(expect.arrayContaining(["hell", "cult-cavern"]));
    // ep-22 wilds → (Hell) → ep-24 wilds: no leg bridges the unknown stop
    expect(segments.some((s) => s.fromVisit.episodeId === "ep-22" && s.toVisit.episodeId === "ep-24")).toBe(false);
  });
});

describe("historical location state — Skyrend", () => {
  const fallcrest = Location.parse({ ...seed.locations.find((l) => l.id === "fallcrest")!, position: { x: 0.6, y: 0.2 } });
  const skyrend = seed.locations.find((l) => l.id === "skyrend")!;
  const lookup = (id: string) => (id === "fallcrest" ? fallcrest : undefined);
  const mapPin = skyrend.position;
  const at = (ep: string, mode: "through" | "episode" = "through") =>
    resolveLocation(skyrend, seed.locationChanges, { mode, order: orderOf(ep) }, index, lookup);

  it("is suspended above Fallcrest, at its map pin, before episode 45", () => {
    const r = at("ep-44");
    expect(r.name).toBe("Skyrend");
    expect(r.state).toBe("Suspended above Fallcrest");
    expect(mapPin).not.toBeNull();
    expect(r.position).toEqual(mapPin);
    expect(r.positionNeeded).toBe(false);
    expect(r.positionTarget).toEqual({ kind: "location", id: "skyrend" });
  });
  it("can follow another location when a change anchors it", () => {
    const anchored = [LocationChange.parse({ id: "a", locationId: "skyrend", episodeId: "ep-38", anchoredToLocationId: "fallcrest" })];
    const r = resolveLocation({ ...skyrend, position: null }, anchored, { mode: "through", order: orderOf("ep-40") }, index, lookup);
    expect(r.position).toEqual(fallcrest.position);
    expect(r.positionTarget).toBeNull(); // follows Fallcrest: not draggable
  });
  it("falls in episode 45: renamed Skyland, in the water just outside Fallcrest", () => {
    const r = at("ep-45");
    expect(r.name).toBe("Skyland");
    expect(r.formerNames).toEqual(["Skyrend"]);
    expect(r.state).toBe("Fell into the water outside Fallcrest");
    expect(r.position).toEqual({ x: 0.579, y: 0.105 });
    expect(r.position).not.toEqual(mapPin);
    expect(r.positionNeeded).toBe(false);
    expect(r.positionTarget).toEqual({ kind: "change", id: "chg-skyrend-falls" });
    // ep-46 changes state only; the fallen position carries forward.
    expect(at("ep-46").position).toEqual({ x: 0.579, y: 0.105 });
  });
  it("marks an updated position as needed when a move has no recorded place", () => {
    const changes = seed.locationChanges.map((c) =>
      c.id === "chg-skyrend-falls" ? LocationChange.parse({ ...c, position: null, positionUnknown: true }) : c,
    );
    const r = resolveLocation(skyrend, changes, { mode: "through", order: orderOf("ep-45") }, index, lookup);
    expect(r.position).toBeNull();
    expect(r.positionNeeded).toBe(true);
  });
  it("keeps history: the full view still lists every change in order", () => {
    const r = resolveLocation(skyrend, seed.locationChanges, { mode: "all" }, index, lookup);
    expect(r.appliedChanges.map((c) => c.id)).toEqual(["chg-skyrend-suspended", "chg-skyrend-falls", "chg-skyland-sinking"]);
    expect(r.state).toMatch(/Sinking/);
  });
  it("uses a recorded post-change position once one is supplied", () => {
    const changes = seed.locationChanges.map((c) =>
      c.id === "chg-skyrend-falls" ? LocationChange.parse({ ...c, position: { x: 0.7, y: 0.3 }, positionUnknown: false }) : c,
    );
    const r = resolveLocation(skyrend, changes, { mode: "through", order: orderOf("ep-45") }, index, lookup);
    expect(r.position).toEqual({ x: 0.7, y: 0.3 });
    expect(r.positionNeeded).toBe(false);
  });
});

describe("import / export and seeding", () => {
  it("round-trips relationships through export → import preview", () => {
    const bundle = makeExport(seed, new Date("2026-12-03T00:00:00Z"));
    const preview = previewImport(JSON.stringify(bundle), seed);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.integrity).toEqual([]);
    expect(preview.bundle.data).toEqual(seed);
    for (const d of Object.values(preview.diff)) expect(d.added + d.changed + d.removed).toBe(0);
    expect(preview.bundle.includesImages).toBe(false);
  });

  it("rejects malformed files and reports dangling references", () => {
    expect(previewImport("{oops", seed).ok).toBe(false);
    expect(previewImport(JSON.stringify({ format: "other", version: 1 }), seed).ok).toBe(false);
    const broken: CampaignData = { ...seed, visits: [...seed.visits, Visit.parse({ id: "x", locationId: "nowhere", episodeId: "ep-01", sequence: 9 })] };
    const p = previewImport(JSON.stringify(makeExport(broken)), seed);
    expect(p.ok && p.integrity.some((i) => i.missing === "nowhere")).toBe(true);
    expect(p.ok && p.diff.visits.added).toBe(1);
  });

  it("retires source records the notes no longer contain, but never player records", () => {
    const stale = ImportQuestion.parse({ id: "q-old", origin: "source", topic: "location", title: "Old", detail: "" });
    const edited = ImportQuestion.parse({ id: "q-kept", origin: "source", editedByUser: true, topic: "location", title: "Kept", detail: "" });
    const mine = ImportQuestion.parse({ id: "q-mine", origin: "user", topic: "location", title: "Mine", detail: "" });
    const current: CampaignData = { ...seed, importQuestions: [...seed.importQuestions, stale, edited, mine] };
    const plan = planSeed(seed, current);
    expect(plan.removals).toEqual({ importQuestions: ["q-old"] });
    expect(seed.importQuestions.some((q) => q.id === "q-skyrend-position")).toBe(false);
  });

  it("re-running the seed is idempotent and never overwrites user edits", () => {
    const first = planSeed(seed, null);
    expect(first.inserted).toBeGreaterThan(100);
    const edited: CampaignData = {
      ...seed,
      locations: seed.locations.map((l) =>
        l.id === "wavecradle" ? { ...l, description: "Our words", editedByUser: true } : l,
      ),
    };
    const second = planSeed(seed, edited);
    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.skippedUserEdited).toBe(1);
    expect(second.upserts).toEqual({});
  });

  it("keeps notes corrected in the app when the source notes are imported again", () => {
    const target = seed.episodeTexts[0]!;
    const corrected: CampaignData = {
      ...seed,
      episodeTexts: seed.episodeTexts.map((t) => (t.episodeId === target.episodeId ? { ...t, text: "Our corrected notes", editedByUser: true } : t)),
    };
    const plan = planSeed(seed, corrected);
    expect(plan.upserts.episodeTexts).toBeUndefined();
    expect(plan.skippedUserEdited).toBe(1);
  });
});

describe("play dates", () => {
  it("reads an ISO time as its local day and back", async () => {
    const { localDay, playedOnText } = await import("./labels");
    expect(localDay(new Date(2026, 11, 4, 23, 30).toISOString())).toBe("2026-12-04");
    expect(localDay("nope")).toBeUndefined();
    expect(playedOnText("2026-12-04", { year: "numeric", month: "numeric", day: "numeric" })).toBe(new Date(2026, 11, 4).toLocaleDateString(undefined, { year: "numeric", month: "numeric", day: "numeric" }));
  });
});
