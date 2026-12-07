import { ScrollText } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { EpisodeTag } from "@/components/campaign";
import { CHAPTERS } from "@/data/seed/chapters";
import {
  buildJournal,
  groupThreads,
  isFiltering,
  lensSessions,
  matchesFilters,
  parsePrefs,
  partyLocation,
  prefsKey,
  searchSessions,
  searchTerms,
  timelineHighlight,
  type Filters,
  type JournalPrefs,
} from "@/domain/journal";
import { cn } from "@/lib/utils";
import { useMyCharacter } from "../memories/memories";
import { CampaignTimeline } from "./CampaignTimeline";
import { PresentRecap } from "./PresentRecap";
import { SessionBrowser } from "./SessionBrowser";
import { SessionReader } from "./SessionReader";
import { toneVar, type JournalModel, type ReaderTab } from "./model";
import { SortNotesBanner } from "../session/SessionNotesCards";
import "./journal.css";

export function PageFrame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className={`mx-auto px-4 pt-4 pb-6 sm:px-8 sm:pt-6 sm:pb-8 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>{children}</div>
    </div>
  );
}

/** A recap for the start of a session: the last two episodes and where the Kin are now. Used by Session mode. */
export function PreviouslyOn({ compact }: { compact?: boolean }) {
  const data = useCampaign();
  const eps = [...data.episodes].sort((a, b) => b.order - a.order).slice(0, 2).reverse();
  const last = eps[eps.length - 1];
  if (!last) return null;
  const lastStop = [...data.visits]
    .filter((v) => v.episodeId === last.id)
    .sort((a, b) => b.sequence - a.sequence)[0];
  const where = lastStop ? data.locations.find((l) => l.id === lastStop.locationId) : undefined;
  return (
    <section className={cn("mt-6 overflow-hidden rounded-2xl border border-gold/40 bg-gradient-to-br from-gold-wash/80 to-panel", compact && "mt-0")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gold/30 px-5 pt-4 pb-2">
        <h2 className="flex items-center gap-2 font-serif text-[20px] font-semibold"><ScrollText className="size-5 text-gold-ink" /> Previously on…</h2>
        {where && (
          <Link to={`/?loc=${where.id}`} className="text-[13px] text-ink-soft hover:text-forest">
            The Kin are in <span className="font-book font-semibold text-ink">{where.name}</span>
          </Link>
        )}
      </div>
      <ol className="grid gap-4 px-5 py-4 sm:grid-cols-2">
        {eps.map((e) => (
          <li key={e.id}>
            <Link to={`/journal/${e.id}`} className="group block">
              <EpisodeTag episode={e} />
              <p className="font-book text-[18px] leading-snug font-semibold group-hover:text-forest">{e.title}</p>
              <p className="mt-0.5 line-clamp-3 text-[14px] text-ink-soft">{e.summary}</p>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Below this Journal width, show the list or the reader, not both (phones, iPad portrait, Split View). */
const NARROW_WIDTH = 900;
/** Below this Journal height (or when narrow), slim the timeline, list header, banner and top bar. */
const COMPACT_HEIGHT = 700;

/**
 * The Journal's own size, not the device's: it changes with the side nav, Split View and the
 * window. Measured before paint so the layout doesn't flash.
 */
function useJournalSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ narrow: false, compact: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // Layout pixels (not getBoundingClientRect), so the breakpoints hold under the big-screen zoom.
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const narrow = width > 0 && width < NARROW_WIDTH;
      const compact = narrow || (height > 0 && height < COMPACT_HEIGHT);
      setSize((s) => (s.narrow === narrow && s.compact === compact ? s : { narrow, compact }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

function usePrefs(key: string) {
  const [prefs, setState] = useState<JournalPrefs>(() => {
    try {
      return parsePrefs(localStorage.getItem(key));
    } catch {
      return parsePrefs(null);
    }
  });
  const setPrefs = useCallback(
    (patch: Partial<JournalPrefs>) =>
      setState((p) => {
        const next = { ...p, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage full or blocked: settings just won't persist.
        }
        return next;
      }),
    [key],
  );
  return [prefs, setPrefs] as const;
}

/** `/journal` and `/journal/:episodeId`: the campaign timeline, the session browser and the reader. */
export function JournalPage() {
  const data = useCampaign();
  const { canEdit, campaignId, user } = useSession();
  const me = useMyCharacter();
  const { episodeId } = useParams();
  const { hash, state } = useLocation();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const { narrow, compact } = useJournalSize(rootRef);

  const journal = useMemo(() => buildJournal(data, CHAPTERS), [data]);
  const latest = journal.latest;
  const [prefs, setPrefs] = usePrefs(prefsKey(campaignId, user?.id ?? null));

  // The URL is the selection. `/journal` restores the last session read, or opens the latest.
  const selectedId = episodeId ?? (prefs.sel && journal.byId.has(prefs.sel) ? prefs.sel : latest?.id);
  const selected = selectedId ? journal.byId.get(selectedId) : undefined;

  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [threadId, setThreadId] = useState<string | null>(null);
  const [tab, setTab] = useState<ReaderTab>("summary");
  const [reading, setReading] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const readerRef = useRef<HTMLElement | null>(null);
  /** The next selection came from a row in the list: don't move the list. */
  const fromList = useRef(false);
  const [reveal, setReveal] = useState<{ id: string | null; seq: number }>({ id: null, seq: 0 });
  const searchRef = useRef<HTMLInputElement | null>(null);
  // "Search the session notes for …" from the command palette arrives as navigation state.
  const incomingQ = (state as { q?: unknown } | null)?.q;
  useEffect(() => {
    if (typeof incomingQ !== "string" || !incomingQ) return;
    setFilters({});
    setQ(incomingQ);
  }, [incomingQ, state]);

  const line = hash.startsWith("#L") ? Number(hash.slice(2)) || null : null;

  // Remember the last session read; open its chapter in the list.
  const openList = prefs.open ?? (latest ? [latest.chapterId] : []);
  useEffect(() => {
    if (!selected || prefs.sel === selected.id) return;
    setPrefs({ sel: selected.id, open: openList.includes(selected.chapterId) ? openList : [...openList, selected.chapterId] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  // New selection: back to the top of the reader, fade in. A passage link opens the full notes.
  // Unless it was picked in the list itself, show it in the list too (timeline, prev/next, links).
  useEffect(() => {
    if (readerRef.current) readerRef.current.scrollTop = 0;
    setAnimKey((k) => k + 1);
    if (line) setTab("notes");
    if (selected && !fromList.current) setReveal((r) => ({ id: selected.id, seq: r.seq + 1 }));
    fromList.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, line]);

  const isOpen = useCallback((key: string) => openList.includes(key), [openList]);
  const toggleOpen = useCallback(
    (key: string) => setPrefs({ open: openList.includes(key) ? openList.filter((k) => k !== key) : [...openList, key] }),
    [openList, setPrefs],
  );

  const select = useCallback(
    (id: string, opts?: { tab?: ReaderTab; fromList?: boolean }) => {
      setTab(opts?.tab ?? "summary");
      fromList.current = !!opts?.fromList;
      if (id === selectedId && episodeId) {
        if (readerRef.current) readerRef.current.scrollTop = 0;
        return;
      }
      navigate(`/journal/${id}`);
    },
    [navigate, selectedId, episodeId],
  );

  const showList = useCallback(() => {
    setReading(false);
    if (narrow) navigate("/journal");
  }, [narrow, navigate]);

  const entities = useMemo(() => [...data.characters, ...data.locations, ...data.lore], [data.characters, data.locations, data.lore]);
  const terms = useMemo(() => searchTerms(q, entities), [q, entities]);
  const threads = useMemo(() => groupThreads(journal, data.lore, prefs.sort), [journal, data.lore, prefs.sort]);
  const focusThread = threadId ? threads.find((t) => t.lore.id === threadId) : undefined;

  const lensOn = prefs.lens && !!me;
  const lensIds = useMemo(() => lensSessions(journal, lensOn ? me?.id : null), [journal, lensOn, me?.id]);

  const narrowing = useMemo(() => {
    if (terms.length) return new Set(searchSessions(journal, terms, "oldest", filters).map((r) => r.session.id));
    if (isFiltering(filters)) return new Set(journal.sessions.filter((s) => matchesFilters(s, filters)).map((s) => s.id));
    return null;
  }, [journal, terms, filters]);
  const locations = useMemo(() => new Map(data.locations.map((l) => [l.id, l])), [data.locations]);
  // A character filter (without a text search) lights the timeline in that character's colour.
  const filterCharacter = !terms.length && filters.characterId ? data.characters.find((c) => c.id === filters.characterId) : undefined;
  const highlight = useMemo(
    () =>
      timelineHighlight(journal, {
        narrowing,
        character: filterCharacter
          ? { id: filterCharacter.id, name: filterCharacter.name, placeName: filters.placeId ? (locations.get(filters.placeId)?.name ?? null) : null }
          : null,
        thread: focusThread ? { title: focusThread.lore.title, beats: focusThread.beats.length, sessionIds: focusThread.sessionIds } : null,
        lens: lensOn && me ? { id: me.id, name: me.name, sessionIds: lensIds } : null,
      }),
    [journal, narrowing, filterCharacter, filters.placeId, locations, focusThread, lensOn, me, lensIds],
  );

  const model: JournalModel = {
    data,
    journal,
    selected,
    latest,
    me,
    lensOn,
    lensIds,
    canEdit,
    narrow,
    compact,
    prefs,
    setPrefs,
    isOpen,
    toggleOpen,
    q,
    setQ,
    terms,
    filters,
    setFilters,
    clearAll: () => {
      setFilters({});
      setQ("");
      setThreadId(null);
    },
    threads,
    focusThread,
    toggleThread: (id) => {
      const key = `T:${id}`;
      if (openList.includes(key)) {
        setPrefs({ open: openList.filter((k) => k !== key) });
        if (threadId === id) setThreadId(null);
      } else {
        setPrefs({ open: [...openList, key] });
        setThreadId(id);
      }
    },
    followThread: (id) => {
      const key = `T:${id}`;
      setPrefs({ group: "threads", open: openList.includes(key) ? openList : [...openList, key] });
      setThreadId(id);
      setQ("");
      showList();
      // Bring the thread into view once the list has switched.
      requestAnimationFrame(() => document.getElementById(`j-thread-${id}`)?.scrollIntoView({ block: "nearest" }));
    },
    highlight,
    partyAt: partyLocation(data),
    location: (id) => (id ? locations.get(id) : undefined),
    select,
    tab,
    setTab,
    reading,
    setReading,
    presenting,
    setPresenting,
    filterPlace: (id) => {
      setFilters({ ...filters, placeId: id });
      showList();
    },
    filterCharacter: (id) => {
      setFilters({ ...filters, characterId: id });
      showList();
    },
    backToList: () => navigate("/journal"),
    readerRef,
    searchRef,
    reveal,
    animKey,
    line,
  };

  const view = narrow && episodeId ? "read" : "browse";
  return (
    <div
      ref={rootRef}
      className="journal flex h-full min-h-0 flex-col"
      data-view={view}
      data-narrow={narrow || undefined}
      data-compact={compact || undefined}
      data-reading={reading || undefined}
      style={highlight.toneCharacterId ? ({ "--j-hl": toneVar(highlight.toneCharacterId) } as React.CSSProperties) : undefined}
    >
      {/* Reading mode is a focus mode: no timeline, no list; the app nav stays. */}
      {!reading && <SortNotesBanner className="shrink-0 px-4 pt-3" />}
      {!reading && <CampaignTimeline m={model} />}
      <div className="j-panes flex min-h-0 flex-1 overflow-hidden">
        {!reading && <SessionBrowser m={model} />}
        <SessionReader m={model} />
      </div>
      {presenting && selected && <PresentRecap m={model} onClose={() => setPresenting(false)} />}
    </div>
  );
}
