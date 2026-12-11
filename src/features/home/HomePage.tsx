// Home: where we left off. The latest session's route across Dirge, its recap, what's next for
// the viewer (their character, or the DM's desk), the threads still open and the party's latest
// memories. Opens like the book at its bookmark; the full map is one tap away at /map.
import { BookOpen, MapPin, NotebookTabs, PenLine, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { D20 } from "@/components/icons";
import { CHAPTERS } from "@/data/seed/chapters";
import { canSeeNote, isOwnNote, isTonight } from "@/domain/access";
import { buildJournal, frameRoute, groupThreads, partyLocation, positionsAsOf, sessionRoute, type Journal, type Session } from "@/domain/journal";
import type { NormPoint } from "@/domain/schema";
import { isMemory, notesToSort, tableStage, tonightsGoal } from "@/domain/sessionNotes";
import { cn } from "@/lib/utils";
import { MemoryCard, MemoryDialog, useMyCharacter } from "../memories/memories";
import { VitalsBar } from "../session/table";
import "./home.css";

/** Width ÷ height of the route crop. */
const ASPECT = 2.2;

export function HomePage() {
  const data = useCampaign();
  const journal = useMemo(() => buildJournal(data, CHAPTERS), [data]);
  const latest = journal.latest;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-10 sm:px-8 sm:pt-6">
        <TableIsOpen />
        {latest ? <LeftOff journal={journal} session={latest} /> : <NoSessionsYet />}
        <div className="mt-10 grid gap-x-10 gap-y-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <LooseThreads journal={journal} />
          <FromTheParty />
        </div>
      </div>
    </div>
  );
}

/** Mid-session (notes being taken, or memories jotted tonight): the table comes first. */
function TableIsOpen() {
  const data = useCampaign();
  const { viewer } = useSession();
  const visible = data.notes.filter((n) => canSeeNote(viewer, n));
  const tonight = visible.filter((n) => isMemory(n) && n.origin === "user" && isTonight(n.createdAt)).length;
  if (tableStage(visible, data.episodes, tonight) !== "during") return null;
  const goal = tonightsGoal(data.notes);
  return (
    <Link
      to="/session"
      className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-forest/40 bg-forest-wash px-4 py-3 text-forest-deep hover:border-forest"
    >
      <D20 className="size-5 shrink-0" aria-hidden />
      <span className="font-serif text-lg font-semibold">The table is open tonight</span>
      {goal && <span className="min-w-0 flex-1 truncate font-book text-ui italic">{goal.body}</span>}
      <span className="ml-auto shrink-0 rounded-full bg-forest px-3 py-1 text-sm font-semibold text-on-accent">Join the table</span>
    </Link>
  );
}

/** The latest session: chapter, title, its route on the atlas, the recap, and the viewer's next step. */
function LeftOff({ journal, session }: { journal: Journal; session: Session }) {
  const data = useCampaign();
  const chapter = journal.chapters.find((c) => c.chapter.id === session.chapterId)?.chapter;
  const ep = session.episode;
  const partyAt = partyLocation(data);
  const partyName = partyAt ? data.locations.find((l) => l.id === partyAt)?.name : undefined;
  const mapLink = partyAt ? `/map?loc=${partyAt}&t=episode&ep=${session.id}` : `/map?t=episode&ep=${session.id}`;

  return (
    <section aria-labelledby="left-off">
      {chapter && <p className="font-gothic text-2xl leading-none text-gold-ink sm:text-3xl">{chapter.title}</p>}
      <h1 id="left-off" className="mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-5xl">
        {ep.title}
      </h1>
      <p className="mt-1 font-book text-lg text-ink-soft italic">
        Session {session.n}
        {partyName && <>, and the Kin are in <span className="not-italic font-semibold text-ink">{partyName}</span></>}
      </p>

      <HeroRoute session={session} partyAt={partyAt} to={mapLink} chapterFocus={chapter?.focus} />

      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <div>
          <p className={cn("max-w-[62ch] font-book text-lg leading-[1.7] text-ink", ep.summary && "drop-cap")}>
            {ep.summary || "No summary yet. The full notes are in the journal."}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to={`/journal/${session.id}`} className="inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2 text-ui font-semibold text-on-accent hover:bg-forest-deep">
              <BookOpen className="size-4" aria-hidden /> Read the session
            </Link>
            <Link to={mapLink} className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-card px-4 py-2 text-ui font-semibold hover:border-forest hover:text-forest">
              <MapPin className="size-4" aria-hidden /> Open the map
            </Link>
          </div>
        </div>
        <ForYou latestId={session.id} />
      </div>
    </section>
  );
}

/**
 * The session's route on a crop of the atlas, in visit order, ending at the party's last stop.
 * The stop pulses once on arrival: the page's one moving thing. The whole crop opens the map.
 */
function HeroRoute({ session, partyAt, to, chapterFocus }: { session: Session; partyAt: string | null; to: string; chapterFocus?: string }) {
  const data = useCampaign();
  const positionOf = useMemo(() => positionsAsOf(data, session.episode.order), [data, session.episode.order]);
  const name = (id: string) => data.locations.find((l) => l.id === id)?.name ?? id;
  const { mapped } = sessionRoute(session, positionOf);
  const partyPos = partyAt ? positionOf(partyAt) : null;
  const focus = chapterFocus ? positionOf(chapterFocus) : null;
  const framed: NormPoint[] = mapped.length ? mapped.map((p) => p.pos) : partyPos ? [partyPos] : focus ? [focus] : [];
  const frame = frameRoute(framed, ASPECT);
  const pins = mapped.map((p) => ({ ...p, at: frame.at(p.pos) })).filter((p) => frame.inView(p.at));
  const party = partyPos ? frame.at(partyPos) : null;
  const places = session.placeIds.map(name);

  return (
    <Link
      to={to}
      className="home-atlas group relative mt-5 block overflow-hidden rounded-2xl shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      style={{ aspectRatio: `${ASPECT} / 1`, backgroundSize: frame.backgroundSize, backgroundPosition: frame.backgroundPosition }}
      aria-label={`Open the map. This session's route: ${places.join(", ") || "no place recorded"}.`}
    >
      {mapped.length > 1 && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
          <polyline
            points={mapped.map((p) => { const a = frame.at(p.pos); return `${a.left.toFixed(2)},${a.top.toFixed(2)}`; }).join(" ")}
            fill="none"
            stroke="#F2EEE6"
            strokeWidth={2.5}
            strokeDasharray="6 5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {pins.map((p) => {
        const here = p.id === partyAt;
        return (
          <span key={p.id} className="pointer-events-none absolute flex -translate-x-[11px] -translate-y-1/2 items-center gap-1.5" style={{ left: `${p.at.left}%`, top: `${p.at.top}%` }} aria-hidden>
            <span className={cn("relative grid size-[22px] place-items-center rounded-full text-xs font-bold shadow-[0_0_0_3px_rgb(15_18_17/0.6)]", here ? "bg-[#E0B97A] text-[#1d160a]" : "bg-[#9DB8A0] text-[#0F1311]")}>
              {here && <span className="home-arrive absolute inset-0 rounded-full" />}
              {p.i}
            </span>
            <span className={cn("text-sm font-semibold whitespace-nowrap [text-shadow:0_1px_6px_rgb(0_0_0/0.95)] max-sm:hidden", here ? "text-[#F6E7CC]" : "text-[#F6F2EA]", here && "max-sm:inline")}>{name(p.id)}</span>
          </span>
        );
      })}
      {party && !pins.some((p) => p.id === partyAt) && frame.inView(party) && (
        <span className="pointer-events-none absolute flex -translate-x-[7px] -translate-y-1/2 items-center gap-1.5" style={{ left: `${party.left}%`, top: `${party.top}%` }} aria-hidden>
          <span className="relative size-[14px] rotate-45 bg-[#E0B97A] shadow-[0_0_0_3px_rgb(15_18_17/0.6)]">
            <span className="home-arrive absolute inset-0" />
          </span>
          <span className="text-sm font-semibold whitespace-nowrap text-[#F6E7CC] [text-shadow:0_1px_6px_rgb(0_0_0/0.95)]">{name(partyAt!)}</span>
        </span>
      )}
      <span className="absolute right-3 bottom-3 rounded-full bg-[rgb(15_18_17/0.62)] px-3 py-1 text-sm font-semibold text-[#F6F2EA] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 max-md:hidden">
        Open the map
      </span>
    </Link>
  );
}

/** The viewer's next step: the DM's desk, or their own character and a memory to write. */
function ForYou({ latestId }: { latestId: string }) {
  const { mode, role } = useSession();
  if (mode === "supabase" && role === "owner") return <DmNext />;
  return <PlayerNext latestId={latestId} />;
}

function DmNext() {
  const data = useCampaign();
  const toSort = notesToSort(data.notes, data.episodes).length;
  return (
    <aside className="self-start rounded-2xl border border-line bg-panel p-5" aria-labelledby="dm-next">
      <h2 id="dm-next" className="font-serif text-xl font-semibold">Your table</h2>
      <ul className="mt-3 space-y-1">
        <NextLink to="/dm" icon={NotebookTabs}>Open the DM desk</NextLink>
        <NextLink to="/session" icon={D20}>Start the table</NextLink>
        <NextLink to="/journal/new" icon={Plus}>Add an episode</NextLink>
      </ul>
      {toSort > 0 && (
        <Link to="/session/notes" className="mt-3 block rounded-lg bg-gold-wash px-3 py-2 text-sm text-gold-ink hover:underline">
          {toSort === 1 ? "One night of notes is" : `${toSort} nights of notes are`} waiting to be sorted into episodes.
        </Link>
      )}
    </aside>
  );
}

function NextLink({ to, icon: Icon, children }: { to: string; icon: typeof BookOpen; children: React.ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-ui hover:bg-ink/5 hover:text-forest">
        <Icon className="size-4 text-forest" aria-hidden /> {children}
      </Link>
    </li>
  );
}

function PlayerNext({ latestId }: { latestId: string }) {
  const data = useCampaign();
  const { viewer } = useSession();
  const me = useMyCharacter();
  const navigate = useNavigate();
  const [writing, setWriting] = useState(false);
  const lastMine = data.notes
    .filter((n) => isMemory(n) && n.origin === "user" && isOwnNote(viewer, n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return (
    <aside className="self-start rounded-2xl border border-line bg-panel p-5" aria-label={me ? `${me.name}, your character` : "Your character"}>
      {me ? (
        <Link to="/me" className="flex items-center gap-3 hover:text-forest">
          <CharacterAvatar character={me} size={48} />
          <span className="min-w-0">
            <span className="block truncate font-serif text-xl font-semibold">{me.name}</span>
            <span className="block text-sm text-ink-soft">Your character</span>
          </span>
        </Link>
      ) : (
        <p className="text-ui text-ink-soft">
          <Link to="/me" className="font-semibold text-forest hover:underline">Pick your character</Link> so your memories are signed with their name.
        </p>
      )}
      <VitalsBar onOpen={() => navigate("/me")} className="mt-3 border-y border-line" />
      {lastMine && (
        <p className="mt-3 line-clamp-3 font-hand text-xl leading-snug text-ink">{lastMine.body}</p>
      )}
      <button
        type="button"
        onClick={() => setWriting(true)}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-gold/60 bg-gold-wash px-4 py-2 text-ui font-semibold text-gold-ink hover:border-gold"
      >
        <PenLine className="size-4" aria-hidden /> Write a memory
      </button>
      {writing && <MemoryDialog open onOpenChange={setWriting} defaultEpisodeId={latestId} />}
    </aside>
  );
}

/** Threads and mysteries, the ones touched most recently first. */
function LooseThreads({ journal }: { journal: Journal }) {
  const data = useCampaign();
  const threads = useMemo(
    () => groupThreads(journal, data.lore, "newest").slice(0, 4),
    [journal, data.lore],
  );
  if (!threads.length) return null;
  return (
    <section aria-labelledby="threads">
      <h2 id="threads" className="font-serif text-2xl font-semibold">Loose threads</h2>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {threads.map((t) => {
          const beat = [...t.beats].sort((a, b) => b.session.n - a.session.n)[0];
          return (
            <li key={t.lore.id}>
              <Link to={`/lore/${t.lore.id}`} className="group block py-3">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-book text-lg font-semibold group-hover:text-forest">{t.lore.title}</span>
                  <span className="shrink-0 font-ledger text-sm text-ink-faint">{t.lore.kind === "mystery" ? "mystery" : "thread"}, session {t.last}</span>
                </span>
                {beat && <span className="mt-0.5 line-clamp-2 block text-ui text-ink-soft">{beat.text}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to="/lore?kind=thread" className="mt-3 inline-block text-sm font-semibold text-forest hover:underline">All threads</Link>
    </section>
  );
}

/** The latest memories this viewer may see, from anyone at the table. */
function FromTheParty() {
  const data = useCampaign();
  const { viewer } = useSession();
  const [writing, setWriting] = useState(false);
  const recent = data.notes
    .filter((n) => isMemory(n) && n.origin === "user" && canSeeNote(viewer, n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  return (
    <section aria-labelledby="from-party">
      <h2 id="from-party" className="font-serif text-2xl font-semibold">From the party</h2>
      {recent.length ? (
        <ul className="mt-3 space-y-3">
          {recent.map((n) => (
            <MemoryCard key={n.id} note={n} size="sm" />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-ui text-ink-soft">
          Nobody has written a memory yet.{" "}
          <button type="button" onClick={() => setWriting(true)} className="font-semibold text-forest hover:underline">Write the first one</button>
        </p>
      )}
      {writing && <MemoryDialog open onOpenChange={setWriting} />}
    </section>
  );
}

function NoSessionsYet() {
  const { canEdit } = useSession();
  return (
    <section className="rounded-2xl border border-line bg-panel p-6">
      <h1 className="font-serif text-3xl font-semibold">The story hasn't started</h1>
      <p className="mt-2 max-w-[60ch] text-ui text-ink-soft">
        Once the first episode is in, this page opens on where the Kin left off.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {canEdit && (
          <Link to="/journal/new" className="inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2 text-ui font-semibold text-on-accent hover:bg-forest-deep">
            <Plus className="size-4" aria-hidden /> Add an episode
          </Link>
        )}
        <Link to="/map" className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-card px-4 py-2 text-ui font-semibold hover:border-forest">
          <MapPin className="size-4" aria-hidden /> Open the map
        </Link>
      </div>
    </section>
  );
}
