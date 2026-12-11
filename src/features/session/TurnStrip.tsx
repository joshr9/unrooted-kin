// The fight as players see it: one line with the round and whose turn it is ("You're up next"),
// opening to the whole order with conditions and the Kin's HP. Shows only while the DM's tracker
// is in a fight (round 1 on); the DM keeps rolling initiative on the DM screen.
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Skull, Swords } from "lucide-react";
import { useMemo, useState } from "react";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { readSharedTurns, turnView, type SharedCombatant } from "@/domain/tableTurns";
import { cn } from "@/lib/utils";
import { ConditionChips, type ConditionLike } from "./ConditionChips";
import { hpPercent, hpTone, useLiveParty, type LiveQuery } from "./liveParty";

const FIGHT_POLL_MS = 4_000;
const IDLE_POLL_MS = 15_000;
const PARTY_POLL_MS = 30_000;

/** The turn order the DM screen publishes, polled quickly during a fight and slowly otherwise. */
function useSharedTurns() {
  const { campaignId, supabaseRepo } = useSession();
  const q = useQuery({
    queryKey: ["table-turns", campaignId],
    queryFn: () => supabaseRepo!.tableTurns(campaignId!),
    enabled: !!supabaseRepo && !!campaignId,
    refetchInterval: (query) => (query.state.data?.state ? FIGHT_POLL_MS : IDLE_POLL_MS),
    refetchIntervalInBackground: false,
    retry: 1,
  });
  return q.data ? readSharedTurns(q.data.state, q.data.updatedAt) : null;
}

export function TurnStrip({ className }: { className?: string }) {
  const turns = useSharedTurns();
  const { characterId } = useSession();
  const [open, setOpen] = useState(false);
  if (!turns) return null;
  const { current, next, untilMine } = turnView(turns, characterId);
  const mineNow = untilMine === 0;
  const mineNext = untilMine === 1;
  const headline = mineNow ? "Your turn!" : current ? `${current.name}'s turn` : "Fight on";
  const after = mineNow ? (next ? `then ${next.name}` : null) : mineNext ? "You're up next" : next ? `Next: ${next.name}` : null;

  return (
    <section aria-label="Turn order" className={cn("rounded-xl border", mineNow ? "border-forest bg-forest-wash" : mineNext ? "border-gold bg-gold-wash/60" : "border-line bg-card", className)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <Swords className={cn("size-4 shrink-0", mineNow ? "text-forest" : "text-rust")} aria-hidden />
        <span className="shrink-0 font-ledger text-sm text-ink-soft">Round {turns.round}</span>
        <span className="min-w-0 flex-1 truncate text-base">
          <b className={cn("font-semibold", mineNow && "text-forest-deep")}>{headline}</b>
          {after && <span className={cn(mineNext ? "font-semibold text-gold-ink" : "text-ink-soft")}> · {after}</span>}
        </span>
        <ChevronRight className={cn("size-4 shrink-0 text-ink-soft transition-transform", open && "rotate-90")} aria-hidden />
      </button>
      {open && <TurnList order={turns.order} turnId={turns.turnId} myCharacterId={characterId} />}
    </section>
  );
}

function TurnList({ order, turnId, myCharacterId }: { order: SharedCombatant[]; turnId: string | null; myCharacterId: string | null }) {
  const data = useCampaign();
  const party = useMemo(() => data.characters.filter((c) => c.kind === "party"), [data.characters]);
  const live = useLiveParty(party, PARTY_POLL_MS);
  return (
    <ol className="max-h-[50vh] space-y-1 overflow-y-auto border-t border-line/70 px-2 py-2">
      {order.map((c) => (
        <TurnRow key={c.id} c={c} current={c.id === turnId} mine={!!myCharacterId && c.characterId === myCharacterId} q={c.characterId ? live.byId.get(c.characterId) : undefined} />
      ))}
    </ol>
  );
}

function TurnRow({ c, current, mine, q }: { c: SharedCombatant; current: boolean; mine: boolean; q: LiveQuery | undefined }) {
  const live = q?.data?.live ?? null;
  const hp = live?.hp ?? null;
  const max = live?.maxHp ?? null;
  // Conditions the DM tracks (with rounds left), plus any set on the character's own sheet.
  const conditions: ConditionLike[] = [...c.conditions, ...(live?.conditions ?? []).filter((k) => !c.conditions.some((x) => x.name === k.name))];
  const fallen = !!c.defeated;
  const pcDown = c.kind === "pc" && hp === 0;
  return (
    <li className={cn("rounded-lg px-2 py-1.5", current ? "bg-parchment" : "", c.kind === "lair" && "text-plum", fallen && "opacity-60")} aria-current={current ? "step" : undefined}>
      <div className="flex items-center gap-2">
        <span className={cn("size-1.5 shrink-0 rounded-full", current ? "bg-rust" : "bg-transparent")} aria-hidden />
        <span className={cn("min-w-0 flex-1 truncate text-ui", c.kind === "pc" ? "font-book font-semibold" : "", mine && "text-forest-deep")}>
          <span className={cn(fallen && "line-through decoration-rust decoration-2")}>{c.name}</span>
          {mine && <span className="ml-1 font-sans text-xs font-normal text-ink-soft">(you)</span>}
        </span>
        {(fallen || pcDown) && (
          <span className="flex shrink-0 items-center gap-1 font-sans text-xs font-semibold text-rust">
            <Skull className="size-3.5" aria-hidden /> {fallen ? "Defeated" : "Down"}
          </span>
        )}
        {c.kind === "pc" && live && (
          <span className="flex shrink-0 items-center gap-1.5 font-sans text-sm tabular-nums">
            <span className="h-1 w-10 overflow-hidden rounded-full bg-parchment" aria-hidden>
              <span className={cn("block h-full rounded-full", hpTone(hpPercent(hp, max)))} style={{ width: `${hpPercent(hp, max) ?? 0}%` }} />
            </span>
            <b className={cn(hp === 0 && "text-rust")}>{hp ?? "—"}</b>
            <span className="text-ink-soft">/{max ?? "—"}</span>
            {live.temp > 0 && <span className="rounded bg-sky-wash px-1 text-xs font-semibold text-sky">+{live.temp}</span>}
          </span>
        )}
      </div>
      {!fallen && <ConditionChips conditions={conditions} className="mt-1 pl-3.5" />}
    </li>
  );
}
