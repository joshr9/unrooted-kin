// Fights the DM saves from the initiative tracker, so the party can look back on who they fought.
// Stored as notes of kind "fight" (the DM writes them, everyone reads them) and shown on the
// session they happened in. Pure: no React, no Supabase.
import type { Combatant, Encounter } from "./initiative";
import type { Episode, FightSummary, Note } from "./schema";
import { lastWritten } from "./sessionNotes";

/** "Goblin 3" → "Goblin": the numbering the tracker added. */
const baseName = (name: string) => name.replace(/\s+\d+$/, "").trim() || name;

/**
 * What the tracker knows about a finished fight. `hpOf` gives a combatant's HP at the end (party
 * HP comes from the sheet), so anyone at 0 then counts as down too.
 */
export function summarizeFight(e: Encounter, hpOf: (c: Combatant) => number | null): FightSummary {
  const foes: FightSummary["foes"] = [];
  for (const c of e.combatants.filter((x) => x.kind === "monster")) {
    const name = baseName(c.name);
    const foe = foes.find((f) => f.name.toLowerCase() === name.toLowerCase()) ?? foes[foes.push({ name, count: 0, defeated: 0 }) - 1]!;
    foe.count += 1;
    if (hpOf(c) === 0) foe.defeated += 1;
  }
  const party = e.combatants.filter((c) => c.kind === "pc" && c.characterId);
  const downed = party.filter((c) => e.downed?.includes(c.id) || hpOf(c) === 0);
  return {
    foes,
    lairs: [...new Set(e.combatants.filter((c) => c.kind === "lair").map((c) => c.name.trim()).filter(Boolean))],
    rounds: e.round,
    characterIds: party.map((c) => c.characterId!),
    downedIds: downed.map((c) => c.characterId!),
    outcome: "",
  };
}

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** "Goblin ×3 (2 defeated)", "Ogre (defeated)". */
export function foeLabel(f: FightSummary["foes"][number]) {
  const who = f.count > 1 ? `${f.name} ×${f.count}` : f.name;
  if (!f.defeated) return who;
  return `${who} (${f.defeated === f.count ? "defeated" : `${f.defeated} defeated`})`;
}

/** The fight as one line, which is also what the note's body holds. */
export function fightLine(f: FightSummary, characterName: (id: string) => string) {
  const parts = [f.foes.map(foeLabel).join(", ") || "Unknown foes"];
  if (f.lairs.length) parts.push(`Lair: ${f.lairs.join(", ")}`);
  if (f.rounds) parts.push(`${f.rounds} ${f.rounds === 1 ? "round" : "rounds"}`);
  if (f.downedIds.length) parts.push(`${list(f.downedIds.map(characterName))} went down`);
  const line = parts.join(" · ");
  return f.outcome.trim() ? `${line}. ${f.outcome.trim()}` : line;
}

/** Fights are matched to the session notes written that night, give or take a few hours. */
const SLACK_MS = 3 * 3_600_000;

/**
 * The fights from one session, oldest first: those the DM pinned to it, and those saved while
 * the notes it was sorted from were being written.
 */
export function fightsForEpisode<N extends Pick<Note, "id" | "kind" | "episodeId" | "createdAt" | "updatedAt">>(
  episode: Pick<Episode, "id" | "fromNotesId">,
  notes: N[],
): N[] {
  const source = episode.fromNotesId ? notes.find((n) => n.id === episode.fromNotesId) : undefined;
  const from = source ? Date.parse(source.createdAt) - SLACK_MS : Number.NaN;
  const to = source ? Date.parse(lastWritten(source)) + SLACK_MS : Number.NaN;
  return notes
    .filter((n) => {
      if (n.kind !== "fight") return false;
      if (n.episodeId) return n.episodeId === episode.id;
      const t = Date.parse(n.createdAt);
      return t >= from && t <= to;
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** One kind of enemy the party has faced, across every saved fight. */
export type Foe = {
  name: string;
  /** Fights it turned up in, how many there were in all, and how many fell. */
  fights: number;
  count: number;
  defeated: number;
  /** Sessions it was fought in, oldest first (fights not yet filed under a session aren't listed). */
  episodeIds: string[];
  /** The last fight it was in. */
  lastSeen: string;
};

/** Everything the party has fought, most recently met first. Names match case-insensitively. */
export function foesFaced<N extends Pick<Note, "id" | "kind" | "episodeId" | "createdAt" | "updatedAt" | "fight">>(
  episodes: Pick<Episode, "id" | "fromNotesId" | "order">[],
  notes: N[],
): Foe[] {
  const episodeOf = new Map<string, string>();
  for (const ep of [...episodes].sort((a, b) => a.order - b.order)) for (const n of fightsForEpisode(ep, notes)) episodeOf.set(n.id, ep.id);
  const foes = new Map<string, Foe>();
  const fights = notes.filter((n) => n.kind === "fight" && n.fight).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const n of fights) {
    for (const f of n.fight!.foes) {
      const key = f.name.trim().toLowerCase();
      if (!key) continue;
      const foe = foes.get(key) ?? { name: f.name.trim(), fights: 0, count: 0, defeated: 0, episodeIds: [], lastSeen: n.createdAt };
      foe.fights += 1;
      foe.count += f.count;
      foe.defeated += f.defeated;
      foe.lastSeen = n.createdAt;
      const ep = episodeOf.get(n.id);
      if (ep && !foe.episodeIds.includes(ep)) foe.episodeIds.push(ep);
      foes.set(key, foe);
    }
  }
  return [...foes.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}
