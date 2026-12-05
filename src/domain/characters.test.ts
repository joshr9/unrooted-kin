import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import {
  buildCast,
  characterPrefsKey,
  eyebrowFor,
  firstMetPlace,
  indexView,
  initials,
  introLine,
  mappedAncestor,
  matchesCharacter,
  metAt,
  mostScenesWith,
  parseCharacterPrefs,
  parseTier,
  portraitCrop,
  relationToMe,
  relationshipsBothWays,
  shortDescription,
  shortName,
  sortCast,
  threadsFor,
  tierCounts,
  tierOf,
  tileMeta,
} from "./characters";
import { Character, Location, type CampaignData } from "./schema";

const data = buildSeed();
const cast = buildCast(data);
const ch = (id: string) => data.characters.find((c) => c.id === id)!;
const entry = (id: string) => cast.byId.get(id)!;

describe("tiers", () => {
  it("are computed from the seed: 6 Kin + 2 companions, 30 recurring, 10 deities, 51 met once", () => {
    expect(tierCounts(cast)).toEqual({ all: 99, party: 6, kin: 8, recurring: 30, deity: 10, once: 51 });
  });

  it("marks companions by the flag, not by id", () => {
    expect(entry("meep").tier).toBe("kin");
    expect(entry("fenrir").tier).toBe("kin");
    const stray = Character.parse({ id: "x", name: "X", kind: "creature", companion: true });
    expect(tierOf(stray, 0, 0)).toBe("kin");
    expect(tierOf({ ...stray, companion: false }, 0, 0)).toBe("once");
  });

  it("recurring = 2+ episodes, or any fact, or any relationship either way; deities always deities", () => {
    const npc = Character.parse({ id: "n", name: "N", kind: "npc" });
    expect(tierOf(npc, 1, 0)).toBe("once");
    expect(tierOf(npc, 2, 0)).toBe("recurring");
    expect(tierOf(npc, 1, 1)).toBe("recurring");
    expect(tierOf({ ...npc, facts: [{ id: "f", text: "t", episodeId: null, locationId: null, certainty: "fact", characterIds: [], loreIds: [], sourceRefs: [] }] }, 0, 0)).toBe("recurring");
    expect(tierOf({ ...npc, kind: "deity" }, 0, 0)).toBe("deity");
    // Amara is only on Dorian's list, yet counts as recurring through that reverse link.
    expect(entry("amara").relationshipCount).toBeGreaterThan(0);
  });

  it("builds the intro line from live counts", () => {
    expect(introLine(tierCounts(cast))).toBe("Six of the Kin, 30 who keep turning up, 10 gods and powers, and 51 faces from along the way.");
    expect(introLine({ all: 2, party: 1, kin: 1, recurring: 0, deity: 1, once: 0 })).toBe("One of the Kin and one god or power.");
    expect(introLine({ all: 0, party: 0, kin: 0, recurring: 0, deity: 0, once: 0 })).toMatch(/No one yet/);
  });
});

describe("appearances and first met", () => {
  it("counts event episodes and dated-fact episodes, in story order", () => {
    const meep = entry("meep");
    expect(meep.first?.id).toBe("ep-41");
    expect(meep.episodes.map((e) => e.order)).toEqual([...meep.episodes.map((e) => e.order)].sort((a, b) => a - b));
    expect(meep.episodes.some((e) => e.id === "ep-50")).toBe(true); // from a fact
  });

  it("walks up from a building to the nearest mapped place (Mossy Mug → Glimmerbloom)", () => {
    const viaMug = cast.entries.find((e) => e.metPlace?.id === "mossy-mug")!;
    expect(viaMug.metArea?.id).toBe("glimmerbloom");
    expect(viaMug.metPos).toEqual(data.locations.find((l) => l.id === "glimmerbloom")!.position);
  });

  it("never invents a position: unmapped chains give null", () => {
    const loc = (id: string, parent: string | null, pos: { x: number; y: number } | null = null) =>
      Location.parse({ id, name: id, type: "building", parentLocationId: parent, mapId: pos ? "map-world" : null, position: pos });
    const d = { locations: [loc("a", "b"), loc("b", null)], locationChanges: [] };
    expect(mappedAncestor("a", 1, d, "map-world")).toBeNull();
    const cyc = { locations: [loc("a", "b"), loc("b", "a")], locationChanges: [] };
    expect(mappedAncestor("a", 1, cyc, "map-world")).toBeNull();
    const ok = { locations: [loc("a", "b"), loc("b", null, { x: 0.3, y: 0.4 })], locationChanges: [] };
    expect(mappedAncestor("a", 1, ok, "map-world")?.location.id).toBe("b");
    // A position on some other map isn't on the atlas.
    expect(mappedAncestor("a", 1, ok, "map-local")).toBeNull();
    expect(cast.entries.filter((e) => !e.metPlace).every((e) => e.metPos === null)).toBe(true);
  });

  it("first-met place: their first event's place, else the episode's first visit", () => {
    const d = {
      events: [
        { episodeId: "e1", characterIds: ["c"], locationId: "late", sequence: 5 },
        { episodeId: "e1", characterIds: ["c"], locationId: "early", sequence: 1 },
      ],
      visits: [{ episodeId: "e2", locationId: "stop", sequence: 1 }],
      locations: [{ id: "late" }, { id: "early" }, { id: "stop" }],
    } as unknown as Pick<CampaignData, "events" | "visits" | "locations">;
    expect(firstMetPlace("c", "e1", d)?.id).toBe("early");
    expect(firstMetPlace("c", "e2", d)?.id).toBe("stop");
    expect(firstMetPlace("c", "e3", d)).toBeUndefined();
  });
});

describe("placeholder art", () => {
  it("initials skip The, of and titles", () => {
    expect(initials("The Hollow King")).toBe("HK");
    expect(initials("Symon Severith")).toBe("SS");
    expect(initials("Dr. Ink")).toBe("I");
  });

  it("crop is deterministic per id and differs between neighbours", () => {
    const p = { x: 0.18, y: 0.11 };
    expect(portraitCrop("ash", p, 8)).toEqual(portraitCrop("ash", p, 8));
    expect(portraitCrop("ash", p, 8).backgroundPosition).not.toBe(portraitCrop("luna", p, 8).backgroundPosition);
    expect(portraitCrop("ash", p, 8).backgroundSize).toBe("800% auto");
    const [x, y] = portraitCrop("ash", { x: 0, y: 1 }, 8).backgroundPosition.split(" ").map(parseFloat);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(100);
  });
});

describe("index view", () => {
  const base = { tier: "all" as const, query: "", sort: "recent" as const, view: "grid" as const };

  it("Everyone: six Kin tiles, companions named but not tiled, Met once as a list", () => {
    const v = indexView(cast, base);
    expect(v.kin).toHaveLength(6);
    expect(v.companionLine.map((e) => e.character.id).sort()).toEqual(["fenrir", "meep"]);
    expect(v.sections.map((s) => [s.tier, s.list])).toEqual([["recurring", false], ["deity", false], ["once", true]]);
    expect(v.shown).toBe(6 + 30 + 10 + 51);
  });

  it("The Kin tier tiles the companions too", () => {
    const v = indexView(cast, { ...base, tier: "kin" });
    expect(v.sections.map((s) => s.tier)).toEqual(["companions"]);
    expect(v.shown).toBe(8);
  });

  it("Met once follows the toggle only when picked", () => {
    expect(indexView(cast, { ...base, tier: "once" }).sections[0]!.list).toBe(false);
    expect(indexView(cast, { ...base, tier: "once", view: "list" }).sections[0]!.list).toBe(true);
    expect(indexView(cast, { ...base, view: "list" }).sections.every((s) => s.list)).toBe(true);
  });

  it("search covers every tier, companions included, by name, alias and description", () => {
    expect(indexView(cast, { ...base, query: "Meeper" }).sections.some((s) => s.items.some((e) => e.character.id === "meep"))).toBe(true);
    expect(indexView(cast, { ...base, query: "Ashe" }).kin.map((e) => e.character.id)).toEqual(["ash"]);
    expect(indexView(cast, { ...base, query: "zzzz" }).shown).toBe(0);
    expect(matchesCharacter({ name: "Élan", aliases: [], description: "" }, "elan")).toBe(true);
  });

  it("sorts by seen lately, A–Z and first met", () => {
    const recent = sortCast(cast.entries, "recent");
    expect((recent[0]!.last?.order ?? 0) >= (recent[1]!.last?.order ?? 0)).toBe(true);
    const az = sortCast(cast.entries, "az").map((e) => e.character.name);
    expect(az).toEqual([...az].sort((a, b) => a.localeCompare(b)));
    const first = sortCast(cast.entries, "first");
    expect(first[0]!.first?.order).toBe(1);
    // Never-seen characters sink to the end either way.
    expect(sortCast(cast.entries, "recent").at(-1)!.last ?? null).toBe(sortCast(cast.entries, "first").at(-1)!.first ?? null);
  });

  it("reads the tier from the URL, defaulting to everyone", () => {
    expect(parseTier("kin")).toBe("kin");
    expect(parseTier("nope")).toBe("all");
    expect(parseTier(null)).toBe("all");
  });
});

describe("profile", () => {
  it("lists relationships both ways, reverse ones phrased from the other side", () => {
    // Amara lists Dorian herself, so his line toward her isn't repeated.
    const amara = relationshipsBothWays(ch("amara"), data.characters);
    expect(amara.filter((r) => r.character.id === "dorian")).toEqual([expect.objectContaining({ direction: "out", label: "Brother" })]);
    // Meep lists no one; Bassius's line toward Meep shows from his side.
    const meep = relationshipsBothWays(ch("meep"), data.characters);
    expect(meep.find((r) => r.character.id === "bassius")).toMatchObject({ direction: "in", label: `To ${shortName(ch("bassius").name)}: creator` });
    const luna = relationshipsBothWays(ch("luna"), data.characters);
    expect(luna[0]).toMatchObject({ direction: "out", label: "Familiar" });
    expect(new Set(luna.map((r) => r.character.id)).size).toBe(luna.length);
  });

  it("phrases the link to the signed-in player's character, whoever that is", () => {
    expect(relationToMe(ch("amara"), ch("dorian"))).toBe("Dorian's sister.");
    expect(relationToMe(ch("fenrir"), ch("luna"))).toBe("Luna's familiar.");
    expect(relationToMe(ch("bassius"), ch("luna"))).toBe("To Luna: gave her a galaxy rose.");
    expect(relationToMe(ch("dorian"), ch("dorian"))).toBeNull();
    expect(relationToMe(ch("amara"), null)).toBeNull();
    expect(relationToMe(ch("amara"), ch("ash"))).toBeNull();
  });

  it("finds who shares the most scenes", () => {
    const top = mostScenesWith("luna", data);
    expect(top).toHaveLength(4);
    expect(top[0]!.count).toBeGreaterThanOrEqual(top[3]!.count);
    expect(top.every((t) => t.character.id !== "luna")).toBe(true);
  });

  it("threads list only thread/mystery lore naming them", () => {
    for (const l of threadsFor("luna", data.lore)) {
      expect(["thread", "mystery"]).toContain(l.kind);
      expect(l.characterIds).toContain("luna");
    }
  });

  it("labels and meta lines", () => {
    expect(eyebrowFor(entry("ash"))).toBe("The Kin");
    expect(eyebrowFor(entry("meep"))).toBe("Creature · Companion");
    expect(eyebrowFor(entry("amara"))).toBe("Recurring");
    const n = entry("meep").first!.number;
    expect(tileMeta(entry("meep"), "first")).toBe(`Met in session ${n}`);
    expect(tileMeta(entry("meep"), "recent")).toMatch(/^Last seen · session \d+$/);
    expect(metAt(entry("meep"))).toBe(`Met at Fallcrest · ${n}`);
    expect(shortName("The Hollow King")).toBe("The Hollow King");
    expect(shortName("Symon Severith")).toBe("Symon");
    expect(shortDescription("Luna's wolf familiar.")).toBe("Luna's wolf familiar");
    expect(shortDescription("Ash's friend; a wizard. More.")).toBe("Ash's friend");
  });
});

describe("saved settings", () => {
  it("are per campaign and user, and ignore junk", () => {
    expect(characterPrefsKey("dirge", "u1")).toBe("unrooted-kin:characters:dirge:u1");
    expect(parseCharacterPrefs(null)).toEqual({ sort: "recent", view: "grid" });
    expect(parseCharacterPrefs('{"sort":"az","view":"list"}')).toEqual({ sort: "az", view: "list" });
    expect(parseCharacterPrefs("{oops")).toEqual({ sort: "recent", view: "grid" });
    expect(parseCharacterPrefs('{"sort":"x","view":3}')).toEqual({ sort: "recent", view: "grid" });
  });
});
