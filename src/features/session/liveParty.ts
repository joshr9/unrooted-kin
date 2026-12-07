// The Kin's sheets as they stand right now: HP, temp HP, death saves and conditions, read from
// D&D Beyond (/api/ddb/:id?live=1) and never stored. The DM screen and the players' party list
// both poll it; the proxy's 3-second shared cache keeps a table full of phones to one request.
import { useQueries } from "@tanstack/react-query";
import { SheetStats, type Character } from "@/domain/schema";
import type { LiveSheet } from "@/domain/ddbLive";

export type Live = { stats: SheetStats; live: LiveSheet; at: number };

async function fetchLive(ddbId: string): Promise<Live> {
  const res = await fetch(`/api/ddb/${encodeURIComponent(ddbId)}?live=1`, { headers: { accept: "application/json" } });
  const body = (await res.json().catch(() => null)) as { stats?: unknown; live?: LiveSheet; error?: string } | null;
  if (!res.ok || !body?.live) throw new Error(body?.error ?? "unreachable");
  const stats = SheetStats.safeParse(body.stats);
  if (!stats.success) throw new Error("unreadable");
  return { stats: stats.data, live: body.live, at: Date.now() };
}

/** Each Kin character's sheet, re-read every `pollMs` while the page is on screen. */
export function useLiveParty(party: Character[], pollMs: number) {
  const queries = useQueries({
    queries: party.map((c) => ({
      queryKey: ["ddb-live", c.sheet?.ddbId ?? null],
      queryFn: () => fetchLive(c.sheet!.ddbId),
      enabled: !!c.sheet?.ddbId,
      refetchInterval: pollMs,
      refetchIntervalInBackground: false,
      retry: 1,
      staleTime: 5_000,
    })),
  });
  const byId = new Map(party.map((c, i) => [c.id, queries[i]!]));
  const refreshAll = () => queries.forEach((q) => void q.refetch());
  const refreshing = queries.some((q) => q.isFetching);
  return { byId, refreshAll, refreshing };
}

export type LiveQuery = ReturnType<typeof useLiveParty>["byId"] extends Map<string, infer Q> ? Q : never;

/** HP as a share of max, for the bar colour: null when either is unknown. */
export const hpPercent = (hp: number | null, max: number | null) => (hp != null && max ? Math.round((hp / max) * 100) : null);
export const hpTone = (pct: number | null) => (pct == null ? "" : pct > 50 ? "bg-forest" : pct > 25 ? "bg-gold" : "bg-rust");
