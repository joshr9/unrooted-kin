// Change history: every save records what each touched record looked like before and after,
// so any change can be undone (right away, from the toast) or restored later (from history).
import type { CollectionKey } from "./schema";

type Rec = Record<string, unknown>;

export type Change = { collection: CollectionKey; key: string; before: Rec | null; after: Rec | null };

export type Activity = {
  id: string;
  at: string;
  actor: string;
  label: string;
  changes: Change[];
  /** Set when this entry itself undid another one. */
  undoes?: string;
};

const NOUN: Record<CollectionKey, string> = {
  maps: "map",
  locations: "place",
  locationChanges: "place history entry",
  episodes: "episode",
  episodeTexts: "episode notes",
  visits: "visit",
  events: "event",
  characters: "character",
  lore: "lore entry",
  notes: "memory",
  importQuestions: "question",
};

const nameOf = (r: Rec | null): string => {
  if (!r) return "";
  if (r.name ?? r.title) return String(r.name ?? r.title);
  return typeof r.body === "string" ? `${r.body.slice(0, 40)}${r.body.length > 40 ? "…" : ""}` : "";
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A short past-tense description, e.g. "Moved Muddington" or "Deleted 3 visits". */
export function describe(changes: Change[]): string {
  if (!changes.length) return "No changes";
  // Describe the most important record (first non-text change), mention the rest as a count.
  const main = changes.find((c) => c.collection !== "episodeTexts") ?? changes[0]!;
  const verb = !main.before ? "Added" : !main.after ? "Deleted" : "Edited";
  const rec = main.after ?? main.before;
  const noun = main.collection === "notes" && (rec?.kind === "fight" || rec?.kind === "goal") ? (rec.kind === "fight" ? "fight" : "goal for tonight") : NOUN[main.collection];
  const name = nameOf(main.after ?? main.before);
  let text: string;
  if (main.collection === "locations" && main.before && main.after) {
    const { position: p1, updatedAt: _a, editedByUser: _e1, mapId: _m1, ...rest1 } = main.before;
    const { position: p2, updatedAt: _b, editedByUser: _e2, mapId: _m2, ...rest2 } = main.after;
    text = !same(p1, p2) && same(rest1, rest2) ? `${p1 ? "Moved" : "Placed"} ${name}${p2 ? "" : " off the map"}` : `Edited ${name}`;
  } else if (main.collection === "locationChanges" && main.before && main.after && !same(main.before.position, main.after.position)) {
    text = "Moved a place (as of an episode)";
  } else {
    text = name ? `${verb} ${noun} “${name}”` : `${verb} ${noun}`;
  }
  const others = changes.length - 1;
  return others > 0 ? `${text} (+${others} more)` : text;
}

/** Records to write and keys to delete that put things back as they were before `a`. */
export function inverse(a: Activity): {
  upserts: Partial<Record<CollectionKey, Rec[]>>;
  removals: Partial<Record<CollectionKey, string[]>>;
} {
  const upserts: Partial<Record<CollectionKey, Rec[]>> = {};
  const removals: Partial<Record<CollectionKey, string[]>> = {};
  // Walk backwards so the earliest "before" wins when a record changed more than once.
  for (const c of [...a.changes].reverse()) {
    if (c.before) {
      (upserts[c.collection] ??= []).push(c.before);
      removals[c.collection] = (removals[c.collection] ?? []).filter((k) => k !== c.key);
    } else {
      (removals[c.collection] ??= []).push(c.key);
      upserts[c.collection] = (upserts[c.collection] ?? []).filter((r) => r !== c.after);
    }
  }
  // De-duplicate upserts by keeping the last pushed (earliest state) per key.
  for (const k of Object.keys(upserts) as CollectionKey[]) {
    const byKey = new Map<string, Rec>();
    for (const r of upserts[k]!) byKey.set(String(r.episodeId && k === "episodeTexts" ? r.episodeId : r.id), r);
    upserts[k] = [...byKey.values()];
  }
  return { upserts, removals };
}

/** Merge several saves into one history entry (e.g. adding an episode with its route). */
export function mergeChanges(changes: Change[]): Change[] {
  const out = new Map<string, Change>();
  for (const c of changes) {
    const id = `${c.collection}:${c.key}`;
    const prev = out.get(id);
    out.set(id, prev ? { ...c, before: prev.before } : c);
  }
  // Drop no-ops (added then deleted within the same entry).
  return [...out.values()].filter((c) => !(c.before === null && c.after === null));
}

export const HISTORY_LIMIT = 300;
