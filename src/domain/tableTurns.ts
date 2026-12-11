// The turn order as players see it: what the DM screen publishes from its tracker during a fight.
// Names, the round, whose turn it is and conditions only: monster HP and AC never leave the DM's
// device, and initiative rolls stay his too.
import { z } from "zod";
import { isDefeated, turnOrder, type Encounter } from "./initiative";

const SharedCondition = z.object({ name: z.string(), level: z.number().optional(), rounds: z.number().nullable() });

export const SharedTurns = z.object({
  round: z.number().int().min(1),
  turnId: z.string().nullable(),
  order: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(["pc", "monster", "lair"]),
      characterId: z.string().optional(),
      conditions: z.array(SharedCondition).default([]),
      /** A monster at 0 HP: out of the fight (no HP number is shared, just that it fell). */
      defeated: z.boolean().optional(),
    }),
  ),
});
export type SharedTurns = z.infer<typeof SharedTurns>;
export type SharedCombatant = SharedTurns["order"][number];

/** A fight left running with no change for this long is taken as over (the DM forgot to end it). */
export const STALE_MINUTES = 45;

/** What the players may see of the tracker; null before round 1 (rolling) and after the fight. */
export function shareTurns(e: Encounter): SharedTurns | null {
  if (e.round < 1) return null;
  return {
    round: e.round,
    turnId: e.turnId,
    order: turnOrder(e).map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      ...(c.characterId ? { characterId: c.characterId } : {}),
      ...(isDefeated(c) ? { defeated: true } : {}),
      conditions: c.conditions.map((k) => ({ name: k.name, ...(k.level ? { level: k.level } : {}), rounds: k.rounds })),
    })),
  };
}

/** A stored row as the players' strip reads it: null if empty, unreadable or stale. */
export function readSharedTurns(state: unknown, updatedAt: string | null, now = new Date()): SharedTurns | null {
  if (state == null || !updatedAt) return null;
  const at = Date.parse(updatedAt);
  if (!Number.isFinite(at) || now.getTime() - at > STALE_MINUTES * 60_000) return null;
  const parsed = SharedTurns.safeParse(state);
  return parsed.success && parsed.data.order.length ? parsed.data : null;
}

/**
 * Where a player stands in the order: whose turn it is, who's on deck, and how many turns until
 * theirs (0: it's theirs now; null: they're not in this fight).
 */
export function turnView(t: SharedTurns, characterId: string | null) {
  const n = t.order.length;
  const at = Math.max(0, t.order.findIndex((c) => c.id === t.turnId));
  const current = t.order[at] ?? null;
  // Fallen monsters are skipped, so "Next" is whoever really goes next.
  const next = n > 1 ? (Array.from({ length: n - 1 }, (_, k) => t.order[(at + 1 + k) % n]!).find((c) => !c.defeated) ?? null) : null;
  const mine = characterId ? t.order.findIndex((c) => c.characterId === characterId) : -1;
  // Turns until theirs, not counting fallen monsters (whose turns are skipped).
  const untilMine = mine < 0 ? null : Array.from({ length: (mine - at + n) % n }, (_, k) => t.order[(at + 1 + k) % n]!).filter((c) => !c.defeated).length;
  return { current, next, untilMine, me: mine < 0 ? null : t.order[mine]! };
}

/** Stable text of a share, so the DM screen only writes when something players see has changed. */
export const turnsKey = (t: SharedTurns | null) => (t ? JSON.stringify(t) : "");
