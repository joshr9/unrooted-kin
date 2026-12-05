// "Which threads, mysteries or factions moved this session?" — the optional step in Add session.
// Each pick either adds a dated beat (only text the person typed) or tags the session's events,
// so the new session shows on the Lore board as a dot (beat) or a ring (mention).
import type { CampaignEvent, Certainty, Fact, Lore } from "./schema";

export type LoreMove = {
  loreId: string;
  mode: "beat" | "tag";
  /** The beat as typed. Ignored for "tag". */
  text: string;
  certainty: Certainty;
};

export type LoreMovesResult = {
  /** Lore entries with their new beats, marked edited by the user. */
  lore: Lore[];
  /** The session's events with the tagged entries added to `loreIds`. */
  events: CampaignEvent[];
  /** Picks that could not land: tag-only (or an empty beat) on a session with no events. */
  unplaced: string[];
};

/** A beat with nothing typed is never saved; it falls back to a tag. */
export const effectiveMode = (m: Pick<LoreMove, "mode" | "text">): "beat" | "tag" =>
  m.mode === "beat" && m.text.trim() ? "beat" : "tag";

export function applyLoreMoves(
  moves: readonly LoreMove[],
  episodeId: string,
  lore: readonly Lore[],
  events: readonly CampaignEvent[],
): LoreMovesResult {
  const byId = new Map(lore.map((l) => [l.id, l]));
  const seen = new Set<string>();
  const changed = new Map<string, Lore>();
  const tags: string[] = [];
  const unplaced: string[] = [];

  for (const m of moves) {
    const entry = byId.get(m.loreId);
    if (!entry || seen.has(m.loreId)) continue;
    seen.add(m.loreId);
    if (effectiveMode(m) === "beat") {
      const base = changed.get(entry.id) ?? entry;
      const taken = new Set(base.facts.map((f) => f.id));
      let id = `fact-${episodeId}-${entry.id}`;
      for (let i = 2; taken.has(id); i++) id = `fact-${episodeId}-${entry.id}-${i}`;
      const fact: Fact = { id, text: m.text.trim(), episodeId, certainty: m.certainty, locationId: null, characterIds: [], loreIds: [], sourceRefs: [] };
      changed.set(entry.id, { ...base, facts: [...base.facts, fact], editedByUser: base.origin === "source" || base.editedByUser });
    } else if (events.some((e) => e.episodeId === episodeId)) {
      tags.push(entry.id);
    } else {
      unplaced.push(entry.id);
    }
  }

  const tagged = events.map((e) => {
    if (e.episodeId !== episodeId) return e;
    const add = tags.filter((id) => !e.loreIds.includes(id));
    return add.length ? { ...e, loreIds: [...e.loreIds, ...add] } : e;
  });
  return { lore: [...changed.values()], events: tagged, unplaced };
}
