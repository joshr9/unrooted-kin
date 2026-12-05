import { describe as group, expect, it } from "vitest";
import { describe, inverse, mergeChanges, type Activity } from "./activity";

const loc = (x: number, extra: Record<string, unknown> = {}) => ({ id: "muddington", name: "Muddington", position: { x, y: 0.3 }, ...extra });

group("undo and history", () => {
  it("describes a pin drag as a move", () => {
    expect(describe([{ collection: "locations", key: "muddington", before: loc(0.1), after: loc(0.2, { editedByUser: true }) }])).toBe("Moved Muddington");
  });

  it("describes placing an unplaced location, and taking one off the map", () => {
    const unplaced = { ...loc(0), position: null };
    expect(describe([{ collection: "locations", key: "muddington", before: unplaced, after: loc(0.2) }])).toBe("Placed Muddington");
    expect(describe([{ collection: "locations", key: "muddington", before: loc(0.2), after: unplaced }])).toBe("Moved Muddington off the map");
  });

  it("describes additions, deletions and grouped changes", () => {
    expect(describe([{ collection: "notes", key: "n1", before: null, after: { id: "n1", body: "We found a door" } }])).toBe("Added memory “We found a door”");
    expect(
      describe([
        { collection: "episodes", key: "e", before: { id: "e", title: "X" }, after: null },
        { collection: "visits", key: "v", before: { id: "v" }, after: null },
      ]),
    ).toBe("Deleted episode “X” (+1 more)");
  });

  it("inverts: edits restore the old record, additions are removed, deletions come back", () => {
    const a: Activity = {
      id: "a",
      at: "",
      actor: "",
      label: "",
      changes: [
        { collection: "locations", key: "muddington", before: loc(0.1), after: loc(0.2) },
        { collection: "visits", key: "v1", before: null, after: { id: "v1" } },
        { collection: "events", key: "e1", before: { id: "e1", title: "Gone" }, after: null },
      ],
    };
    const inv = inverse(a);
    expect(inv.upserts.locations).toEqual([loc(0.1)]);
    expect(inv.removals.visits).toEqual(["v1"]);
    expect(inv.upserts.events).toEqual([{ id: "e1", title: "Gone" }]);
  });

  it("merges a group, keeping the earliest before and dropping add-then-delete", () => {
    const merged = mergeChanges([
      { collection: "locations", key: "m", before: loc(0.1), after: loc(0.2) },
      { collection: "locations", key: "m", before: loc(0.2), after: loc(0.3) },
      { collection: "visits", key: "tmp", before: null, after: { id: "tmp" } },
      { collection: "visits", key: "tmp", before: { id: "tmp" }, after: null },
    ]);
    expect(merged).toEqual([{ collection: "locations", key: "m", before: loc(0.1), after: loc(0.3) }]);
  });
});
