import { COLLECTIONS, keyOf, type CampaignData, type CollectionKey } from "./schema";

export type SeedPlan = {
  /** Records to write, per collection. */
  upserts: Partial<Record<CollectionKey, Record<string, unknown>[]>>;
  inserted: number;
  updated: number;
  /** Edited or deleted by players, so left alone. */
  skippedUserEdited: number;
  /** Untouched source records the seed no longer contains (corrected or withdrawn). */
  removals: Partial<Record<CollectionKey, string[]>>;
  removed: number;
  unchanged: number;
};

/**
 * Idempotent source import. For each seed record:
 *  - missing            → insert
 *  - present, untouched → update to the seed version (only if it differs)
 *  - present, edited by a player (editedByUser / origin "user") → leave alone
 *  - a source record the seed no longer contains, untouched by players → removed
 * Running it twice produces no writes the second time. Player records are never removed.
 */
export function planSeed(
  seed: CampaignData,
  current: CampaignData | null,
  /** `${collection}:${id}` of source records players deliberately deleted. */
  tombstones: ReadonlySet<string> = new Set(),
): SeedPlan {
  const plan: SeedPlan = { upserts: {}, inserted: 0, updated: 0, skippedUserEdited: 0, unchanged: 0, removals: {}, removed: 0 };
  for (const key of COLLECTIONS) {
    const existing = new Map(
      ((current?.[key] ?? []) as Record<string, unknown>[]).map((r) => [keyOf(key, r), r]),
    );
    const out: Record<string, unknown>[] = [];
    for (const record of seed[key] as Record<string, unknown>[]) {
      const id = keyOf(key, record);
      const prev = existing.get(id);
      if (!prev && tombstones.has(`${key}:${id}`)) {
        plan.skippedUserEdited++;
      } else if (!prev) {
        out.push(record);
        plan.inserted++;
      } else if (prev.editedByUser === true || prev.origin === "user") {
        plan.skippedUserEdited++;
      } else if (stable(prev) !== stable(record)) {
        out.push(record);
        plan.updated++;
      } else {
        plan.unchanged++;
      }
    }
    if (out.length) plan.upserts[key] = out;
    const inSeed = new Set((seed[key] as Record<string, unknown>[]).map((r) => keyOf(key, r)));
    const gone = [...existing.entries()]
      .filter(([id, r]) => !inSeed.has(id) && r.origin === "source" && r.editedByUser !== true)
      .map(([id]) => id);
    if (gone.length) {
      plan.removals[key] = gone;
      plan.removed += gone.length;
    }
  }
  return plan;
}

/** Compare ignoring timestamps written by storage. */
function stable(r: Record<string, unknown>): string {
  const { updatedAt: _u, ...rest } = r;
  return canonical(rest);
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}
