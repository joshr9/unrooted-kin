// Pieces shared by both views of the table: the players' capture view and the note taker's
// notes workspace. The top of the page follows the night: the recap leads before anything is
// written, then folds away to one line so capture takes over.
import { Check, ChevronRight, ExternalLink, Flag, MapPin, Plus, ScrollText, Skull } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations, useCampaignQuery } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { ThreadStrip } from "@/components/ThreadStrip";
import { canSeeNote, isTonight, memoriesAsText, tonightsSharedMemories } from "@/domain/access";
import type { CampaignData, Character, Note } from "@/domain/schema";
import { isMemory, tonightsGoal, type TableStage } from "@/domain/sessionNotes";
import { signed } from "@/domain/ddbSheet";
import { indexEpisodes } from "@/domain/timeline";
import { cn } from "@/lib/utils";
import { SheetTabs, type SheetTab } from "../characters/SheetSection";
import { PreviouslyOn } from "../journal/JournalPage";
import { newMemory, useMyCharacter } from "../memories/memories";
import { SortNotesBanner } from "./SessionNotesCards";
import { hpPercent, hpTone, useLiveParty, type LiveQuery } from "./liveParty";
import { ConditionChips } from "./ConditionChips";

const REFRESH_MS = 30_000;

/** Other players write from their own phones: pick up their memories while this page is open. */
export function useTableRefresh() {
  const q = useCampaignQuery();
  const refetch = useRef(q.refetch);
  refetch.current = q.refetch;
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refetch.current();
    };
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
}

/** Where the Kin are: the latest recorded stop that has a place on the map. */
export function useWhereTheKinAre() {
  const data = useCampaign();
  return useMemo(() => {
    const index = indexEpisodes(data.episodes);
    const vs = [...data.visits].sort((a, b) => (index.get(b.episodeId)! - index.get(a.episodeId)!) || b.sequence - a.sequence);
    for (const v of vs) {
      const l = data.locations.find((x) => x.id === v.locationId);
      if (l?.position) return l;
    }
    return null;
  }, [data]);
}

/** Tonight's memories this viewer may see (theirs, private ones included), oldest first. */
export function useTonightsMemories() {
  const data = useCampaign();
  const { viewer } = useSession();
  return data.notes
    .filter((n) => isMemory(n) && n.origin === "user" && isTonight(n.createdAt) && canSeeNote(viewer, n))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Title, where the Kin are, the sort banner, and the recap: open before play, one line after. */
export function TableTop({ stage }: { stage: TableStage }) {
  return (
    <>
      <TableHeader />
      <TableRecap stage={stage} />
    </>
  );
}

/** "At the table", with where the Kin are. */
export function TableHeader({ className }: { className?: string }) {
  const here = useWhereTheKinAre();
  return (
    <div className={className}>
      <EditorialHeader
        title="At the table"
        action={
          here && (
            <Link to={`/?loc=${here.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-[13px] hover:border-forest">
              <MapPin className="size-3.5 text-forest" /> <span className="font-book font-semibold">{here.name}</span>
            </Link>
          )
        }
      />
    </div>
  );
}

/**
 * The DM's goal for tonight, one line under the title. Players and the note taker read it; the
 * DM sets, edits or clears it. It's a shared note of kind "goal" and lapses after TONIGHT_HOURS.
 */
export function TonightsGoal({ className }: { className?: string }) {
  const data = useCampaign();
  const { role, user } = useSession();
  const m = useCampaignMutations();
  const goal = tonightsGoal(data.notes);
  const dm = role === "owner";
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!goal && !dm) return null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = draft?.trim();
    if (!body) return;
    setBusy(true);
    try {
      const note: Note = goal
        ? { ...goal, body }
        : { ...newMemory({ body }, { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId: null }), kind: "goal" };
      await m.upsert("notes", [note], "Saving tonight's goal…");
      setDraft(null);
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    if (!goal) return;
    setBusy(true);
    try {
      await m.remove("notes", [goal.id], "Clearing tonight's goal…");
    } finally {
      setBusy(false);
    }
  };

  if (draft !== null)
    return (
      <form onSubmit={save} className={cn("flex items-center gap-2", className)}>
        <Flag className="size-4 shrink-0 text-forest" aria-hidden />
        <input
          autoFocus
          aria-label="Tonight's goal"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
          placeholder="What the party is after tonight"
          className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-1.5 text-[14px] focus:border-forest focus:outline-none"
        />
        <button type="submit" disabled={busy || !draft.trim()} className="text-[13px] font-medium text-forest hover:underline disabled:opacity-50">Save</button>
        <button type="button" onClick={() => setDraft(null)} className="text-[13px] text-ink-soft hover:text-ink">Cancel</button>
      </form>
    );

  if (!goal)
    return (
      <button type="button" onClick={() => setDraft("")} className={cn("inline-flex items-center gap-1.5 text-[13px] text-ink-soft hover:text-forest", className)}>
        <Flag className="size-3.5" aria-hidden /> Set tonight's goal
      </button>
    );

  return (
    <div className={cn("flex items-center gap-2 rounded-xl border border-forest/30 bg-forest-wash/40 px-4 py-2", className)}>
      <Flag className="size-4 shrink-0 text-forest" aria-hidden />
      <p className="min-w-0 flex-1 text-[14px]">
        <span className="font-ledger text-[12.5px] tracking-[0.04em] text-forest-deep">Tonight · </span>
        <span className="font-book font-semibold">{goal.body}</span>
      </p>
      {dm && (
        <>
          <button type="button" onClick={() => setDraft(goal.body)} className="shrink-0 text-[12.5px] text-ink-soft hover:text-forest">Edit</button>
          <button type="button" onClick={clear} disabled={busy} className="shrink-0 text-[12.5px] text-ink-soft hover:text-rust">Clear</button>
        </>
      )}
    </div>
  );
}

const isWide = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

/**
 * The sort banner and the recap, folded to one line that opens in place. On a wide screen it
 * starts open before play; on a phone it always starts folded, so tonight is what shows.
 */
export function TableRecap({ stage, className }: { stage: TableStage; className?: string }) {
  const data = useCampaign();
  const here = useWhereTheKinAre();
  const last = [...data.episodes].sort((a, b) => b.order - a.order)[0];
  const [open, setOpen] = useState(() => stage === "before" && isWide());
  return (
    <div className={className}>
      <TonightsGoal className="mt-3" />
      <SortNotesBanner className="mt-3" />
      {last && (
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group mt-3 rounded-xl border border-gold/40 bg-gold-wash/40">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2 text-[13.5px] text-ink-soft [&::-webkit-details-marker]:hidden">
            <ScrollText className="size-4 shrink-0 text-gold-ink" />
            <span className="min-w-0 flex-1 truncate">
              Previously on · <span className="font-book font-semibold text-ink">{last.title}</span>
              {here && !last.title.includes(here.name) && <span className="lg:hidden"> · {here.name}</span>}
            </span>
            <span className="text-[12.5px] max-lg:hidden">{open ? "Hide" : "Show"}</span>
            <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" />
          </summary>
          <div className="px-2 pb-2"><PreviouslyOn compact /></div>
        </details>
      )}
    </div>
  );
}

/**
 * The numbers called out mid-fight, in one line that stays put: max HP, AC, initiative, passive
 * Perception, spell DC and attack. Only numbers that don't change in play: current HP and spent
 * slots live in D&D Beyond, so the bar doesn't pretend to know them. Tapping it opens Stats.
 */
export function VitalsBar({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const me = useMyCharacter();
  const s = me?.kind === "party" ? me.sheet?.stats : null;
  if (!s) return null;
  const caster = s.spellcasting[0];
  const items: [string, string | number][] = [
    ["Max HP", s.maxHp ?? "—"],
    ["AC", s.ac ?? "—"],
    ["Init", s.initiative === null ? "—" : signed(s.initiative)],
    ["PP", s.passivePerception ?? "—"],
    ...(caster ? ([["DC", caster.dc], ["Hit", signed(caster.attack)]] as [string, string | number][]) : []),
  ];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Your sheet: ${items.map(([k, v]) => `${k} ${v}`).join(", ")}. Open your stats.`}
      className={cn("flex w-full items-baseline justify-between gap-x-1.5 overflow-x-auto py-1 text-left whitespace-nowrap [scrollbar-width:none]", className)}
    >
      {items.map(([k, v]) => (
        <span key={k} className="shrink-0">
          <span className="font-ledger text-[11.5px] text-ink-soft">{k}</span><b className="ml-[3px] font-book text-[15px]">{v}</b>
        </span>
      ))}
    </button>
  );
}

/**
 * The viewer's own character sheet at the table: the numbers they reach for mid-fight. A Kin
 * player without a linked sheet gets a pointer to their profile instead; anyone else, nothing.
 */
export function MySheet({
  className,
  id,
  tab,
  onTab,
  tabsClassName,
  headingClassName,
}: {
  className?: string;
  id?: string;
  tab?: SheetTab;
  onTab?: (tab: SheetTab) => void;
  tabsClassName?: string;
  headingClassName?: string;
}) {
  const me = useMyCharacter();
  if (!me || me.kind !== "party") return null;
  const sheet = me.sheet;
  return (
    <section id={id} className={className}>
      <h2 className={cn("eyebrow mb-2", headingClassName)}>Your sheet</h2>
      {sheet?.stats ? (
        <>
          <SheetTabs sheet={{ ...sheet, stats: sheet.stats }} compact tab={tab} onTab={onTab} tabsClassName={tabsClassName} />
          <a href={sheet.url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-forest hover:underline">
            Open in D&amp;D Beyond <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </>
      ) : (
        <Link to={`/characters/${me.id}`} className="text-[13.5px] text-forest hover:underline">
          {sheet ? "Your D&D Beyond stats haven’t come through yet: check your profile" : "Link your D&D Beyond sheet on your profile"}
        </Link>
      )}
    </section>
  );
}

/** The party and the threads with the latest beats: looked up, not read through. */
export function Reference({ className }: { className?: string }) {
  const data = useCampaign();
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const party = useMemo(() => data.characters.filter((c) => c.kind === "party"), [data.characters]);
  const live = useLiveParty(party, PARTY_POLL_MS);
  const threads = data.lore
    .filter((l) => l.kind === "thread" && l.facts.length)
    .map((l) => ({ l, latest: Math.max(...l.facts.map((f) => index.get(f.episodeId ?? "") ?? 0)) }))
    .sort((a, b) => b.latest - a.latest)
    .slice(0, 3);
  return (
    <div className={cn("space-y-5", className)}>
      <section>
        <h2 className="eyebrow mb-2">The party</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {party.map((c) => <PartyMemberCard key={c.id} c={c} q={live.byId.get(c.id)} />)}
        </ul>
      </section>
      {threads.length > 0 && (
        <section>
          <h2 className="eyebrow mb-2">Threads in motion</h2>
          <ul className="space-y-2.5">
            {threads.map(({ l }) => (
              <li key={l.id} className="rounded-xl border border-line bg-panel p-3">
                <Link to={`/lore/${l.id}`} className="font-book text-[16px] font-semibold hover:text-forest">{l.title}</Link>
                <ThreadStrip beats={l.facts} episodes={data.episodes} compact className="mt-1.5" />
                <p className="mt-1 line-clamp-2 text-[13px] text-ink-soft">
                  {[...l.facts].sort((a, b) => (index.get(b.episodeId ?? "") ?? 0) - (index.get(a.episodeId ?? "") ?? 0))[0]?.text}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const PARTY_POLL_MS = 30_000;

/**
 * One of the Kin as the table sees them: HP from their D&D Beyond sheet, live, with temp HP,
 * death saves when they're down, and any conditions (tap one for its rule). Without a reachable sheet, AC and passive
 * Perception as before.
 */
function PartyMemberCard({ c, q }: { c: Character; q: LiveQuery | undefined }) {
  const s = q?.data?.stats ?? c.sheet?.stats ?? null;
  const live = q?.data?.live ?? null;
  const hp = live?.hp ?? null;
  const max = live?.maxHp ?? s?.maxHp ?? null;
  const pct = hpPercent(hp, max);
  const down = hp === 0;
  return (
    <li className={cn("rounded-xl border bg-card px-2.5 py-2", down ? "border-rust" : "border-line")}>
      <div className="flex items-center gap-2">
        <Link to={`/characters/${c.id}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-forest">
          <CharacterAvatar character={c} size={26} />
          <span className="truncate font-book text-[15px] font-medium">{c.name.split(" ")[0]}</span>
        </Link>
        {live ? (
          <span className="shrink-0 font-sans text-[13px] tabular-nums" aria-label={`${hp ?? "unknown"} of ${max ?? "unknown"} hit points${live.temp ? `, ${live.temp} temporary` : ""}`}>
            <b className={cn("text-[15px]", down && "text-rust")}>{hp ?? "—"}</b>
            <span className="text-ink-soft">/{max ?? "—"}</span>
            {live.temp > 0 && <span className="ml-1 rounded bg-sky-wash px-1 text-[11.5px] font-semibold text-sky">+{live.temp}</span>}
          </span>
        ) : (
          s && (
            <span className="shrink-0 font-sans text-[12px] text-ink-soft" title="Armor class · passive Perception">
              AC {s.ac ?? "—"} · PP {s.passivePerception ?? "—"}
            </span>
          )
        )}
      </div>
      {live && (
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-parchment" aria-hidden>
          <div className={cn("h-full rounded-full", hpTone(pct))} style={{ width: `${pct ?? 0}%` }} />
        </div>
      )}
      {down && live && (
        <p className="mt-1 flex items-center gap-1 text-[12.5px] text-rust">
          <Skull className="size-3.5" aria-hidden />
          {live.deathSaves.stable ? "Stable" : `Down · saves ${live.deathSaves.successes} ✓ ${live.deathSaves.failures} ✗`}
        </p>
      )}
      {live && <ConditionChips conditions={live.conditions} className="mt-1.5" />}
    </li>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const names = (data: CampaignData) => ({
  character: (id: string) => data.characters.find((c) => c.id === id)?.name,
  place: (id: string) => data.locations.find((l) => l.id === id)?.name,
});

/** One shared memory as a line for the notes: "- Luna: The pond is east (Fallcrest)". */
export const memoryLine = (data: CampaignData, n: Note) => memoriesAsText([n], names(data));

/**
 * Beside the note taker's notes: what the party shares tonight, newest first, each one a tap
 * away from the notes. A memory already in the notes shows as added.
 */
export function MemoryRail({ text, onAdd, className }: { text: string; onAdd: (line: string) => void; className?: string }) {
  const data = useCampaign();
  const list = [...tonightsSharedMemories(data.notes)].reverse();
  return (
    <section className={className}>
      <h2 className="eyebrow mb-1">From the party tonight</h2>
      {list.length === 0 ? (
        <p className="text-[13px] text-ink-soft">What players jot at the table shows up here. Tap one to add it to your notes.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const author = n.authorCharacterId ? data.characters.find((c) => c.id === n.authorCharacterId) : undefined;
            const added = text.includes(n.body.trim().replace(/\s*\n\s*/g, " "));
            return (
              <li key={n.id} className="rounded-xl border border-line bg-card p-3">
                <div className="flex items-center gap-2 text-[12.5px] text-ink-faint">
                  {author && <CharacterAvatar character={author} size={20} />}
                  <span className="font-semibold text-ink-soft">{author?.name.split(" ")[0] ?? n.authorName ?? "A player"}</span>
                  <span>· {time(n.createdAt)}</span>
                </div>
                <p className="mt-1 font-hand text-[19px] leading-snug">{n.body}</p>
                <button
                  type="button"
                  disabled={added}
                  onClick={() => onAdd(memoryLine(data, n))}
                  className={cn("mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium", added ? "text-ink-faint" : "text-forest hover:underline")}
                >
                  {added ? <><Check className="size-3.5" /> In your notes</> : <><Plus className="size-3.5" /> Add to my notes</>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
