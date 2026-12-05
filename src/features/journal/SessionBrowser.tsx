import { ArrowDownUp, ChevronRight, MapPin, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import {
  cropPosition,
  groupByChapter,
  groupByLocation,
  isFiltering,
  searchSessions,
  type Session,
} from "@/domain/journal";
import { CharacterAvatar } from "@/components/campaign";
import type { Character } from "@/domain/schema";
import { toneVar, type JournalModel } from "./model";

const SUGGESTIONS = ["Heartseed", "Guttrender", "Skyrend", "Luna"];

/** Header, search, filters and the grouped list of sessions. */
export function SessionBrowser({ m }: { m: JournalModel }) {
  const { journal, data, prefs, setPrefs, filters, q, terms } = m;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const filtering = isFiltering(filters);
  const searching = terms.length > 0;

  // Clearing a search restores the list exactly where it was.
  const savedScroll = useRef(0);
  const wasSearching = useRef(searching);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (searching && !wasSearching.current) {
      savedScroll.current = el.scrollTop;
      el.scrollTop = 0;
    } else if (!searching && wasSearching.current) el.scrollTop = savedScroll.current;
    wasSearching.current = searching;
  }, [searching]);

  // A session picked outside the list (timeline, prev/next, links): scroll its row into view once
  // its group has opened. Only rows already in an open group count; Threads lists beats, not rows.
  useEffect(() => {
    const id = m.reveal.id;
    if (!id) return;
    // Runs after the render that opened the session's chapter (both are set in the same update).
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`.j-row[data-session-id="${CSS.escape(id)}"]`);
    if (!list || !row) return;
    const listTop = list.getBoundingClientRect().top;
    // On compact screens the sticky search box covers the top of the list.
    const sticky = list.querySelector<HTMLElement>("[data-j-sticky]");
    const cover = sticky ? Math.max(0, sticky.getBoundingClientRect().bottom - listTop) : 0;
    const top = row.getBoundingClientRect().top - listTop - cover;
    const bottom = row.getBoundingClientRect().bottom - listTop;
    if (top >= 0 && bottom <= list.clientHeight) return; // already visible
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || getComputedStyle(list).visibility === "hidden";
    const target = list.scrollTop + (top < 0 ? top - 8 : bottom - list.clientHeight + 8);
    list.scrollTo({ top: target, behavior: still ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.reveal.seq]);

  // Escape closes the filter sheet.
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFiltersOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  const placeOptions = useMemo(() => {
    const ids = new Set(journal.sessions.flatMap((s) => [...s.placeIds, ...s.eventPlaceIds]));
    return [...ids].flatMap((id) => (m.location(id) ? [m.location(id)!] : [])).sort((a, b) => a.name.localeCompare(b.name));
  }, [journal, m]);
  const characterOptions = useMemo(() => {
    const ids = new Set(journal.sessions.flatMap((s) => s.characterIds));
    return data.characters
      .filter((c) => ids.has(c.id))
      .sort((a, b) => (a.kind === "party" ? 0 : 1) - (b.kind === "party" ? 0 : 1) || a.name.localeCompare(b.name));
  }, [journal, data.characters]);

  const active: { label: string; clear: () => void; character?: Character }[] = [];
  if (filters.placeId) active.push({ label: `Place: ${m.location(filters.placeId)?.name ?? filters.placeId}`, clear: () => m.setFilters({ ...filters, placeId: null }) });
  if (filters.characterId) {
    const character = data.characters.find((c) => c.id === filters.characterId);
    active.push({
      label: `Character: ${character?.name ?? filters.characterId}`,
      clear: () => m.setFilters({ ...filters, characterId: null }),
      character,
    });
  }
  if (m.focusThread) active.push({ label: `Thread: ${m.focusThread.lore.title}`, clear: () => m.toggleThread(m.focusThread!.lore.id) });
  const filterCount = (filters.placeId ? 1 : 0) + (filters.characterId ? 1 : 0);

  const lensTitle = m.me ? `Highlight sessions where ${m.me.name} is in a recorded key moment` : "";
  const lensStyle = m.me && m.lensOn ? { borderColor: toneVar(m.me.id), boxShadow: `inset 0 0 0 1px ${toneVar(m.me.id)}` } : undefined;
  const sortLabel = prefs.sort === "newest" ? "Newest first; switch to oldest first" : "Oldest first; switch to newest first";
  const toggleSort = () => setPrefs({ sort: prefs.sort === "newest" ? "oldest" : "newest" });

  // Compact screens: the lens, Add, Filters and sort become icon buttons.
  const titleRow = (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
      <h2 className="font-serif text-[20px] font-semibold">Journal</h2>
      <span className="text-[14px] whitespace-nowrap text-(--j-soft)">{journal.sessions.length} sessions</span>
      <span className="ml-auto flex items-center gap-2">
        {m.me &&
          (m.compact ? (
            <button type="button" className="j-icon-btn rounded-full! px-1" aria-pressed={m.lensOn} aria-label={`${m.me.name}’s lens`} title={lensTitle} onClick={() => setPrefs({ lens: !prefs.lens })} style={lensStyle}>
              <CharacterAvatar character={m.me} size={24} />
            </button>
          ) : (
            <button type="button" className="j-btn rounded-full! pl-1!" aria-pressed={m.lensOn} onClick={() => setPrefs({ lens: !prefs.lens })} style={lensStyle} title={lensTitle}>
              <CharacterAvatar character={m.me} size={22} />
              {m.me.name}’s lens
            </button>
          ))}
        {m.canEdit &&
          (m.compact ? (
            <Link to="/journal/new" className="j-icon-btn" aria-label="Add episode" title="Add episode">
              <Plus className="size-4" aria-hidden />
            </Link>
          ) : (
            <Link to="/journal/new" className="j-btn" title="Add episode">
              <Plus className="size-3.5" aria-hidden /> Add
            </Link>
          ))}
      </span>
    </div>
  );

  const search = (
    <label className="relative block">
      <span className="sr-only">Search sessions</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--j-faint)" aria-hidden />
      <input ref={m.searchRef} type="search" value={q} onChange={(e) => m.setQ(e.target.value)} placeholder="Search sessions, people, places…" className="j-input pr-3 pl-9" />
    </label>
  );

  const controls = (
    <div className="flex items-center gap-2">
      {m.compact ? (
        <button
          type="button"
          className="j-icon-btn"
          aria-expanded={filtersOpen}
          aria-controls="j-filters"
          aria-label={`Filters${filterCount ? `, ${filterCount} on` : ""}`}
          title="Filters"
          onClick={() => setFiltersOpen((o) => !o)}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {filterCount > 0 && <span className="j-count" aria-hidden>{filterCount}</span>}
        </button>
      ) : (
        <button type="button" className="j-btn" aria-expanded={filtersOpen} aria-controls="j-filters" onClick={() => setFiltersOpen((o) => !o)}>
          <SlidersHorizontal className="size-3.5" aria-hidden /> Filters{filterCount ? ` · ${filterCount}` : ""}
        </button>
      )}
      <div className="j-seg" role="group" aria-label="Group by">
        {(["chapters", "locations", "threads"] as const).map((g) => (
          <button key={g} type="button" aria-pressed={prefs.group === g} onClick={() => setPrefs({ group: g })} className="capitalize">
            {g}
          </button>
        ))}
      </div>
      {m.compact ? (
        <button type="button" className="j-icon-btn ml-auto border-transparent!" onClick={toggleSort} aria-label={sortLabel} title={prefs.sort === "newest" ? "Newest first" : "Oldest first"}>
          <ArrowDownUp className="size-4" aria-hidden />
        </button>
      ) : (
        <button type="button" className="j-btn j-btn--ghost ml-auto px-2!" onClick={toggleSort} aria-label={sortLabel} title={prefs.sort === "newest" ? "Newest first" : "Oldest first"}>
          <ArrowDownUp className="size-3.5" aria-hidden /> {prefs.sort === "newest" ? "Newest" : "Oldest"}
        </button>
      )}
    </div>
  );

  const sheet = filtersOpen && (
    <div id="j-filters" role="group" aria-label="Filter sessions" className="j-sheet flex flex-col gap-2.5 rounded-[10px] border border-(--j-line) bg-(--j-raised) p-3.5">
      <div className="flex items-center">
        <span className="j-eyebrow">Filter sessions</span>
        <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="j-icon-btn ml-auto border-transparent!">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <label className="flex flex-col gap-1 text-[13px] text-(--j-soft)">
        Location
        <select className="j-input h-10! px-2" value={filters.placeId ?? ""} onChange={(e) => m.setFilters({ ...filters, placeId: e.target.value || null })}>
          <option value="">Any location</option>
          {placeOptions.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-(--j-soft)">
        Character
        <select className="j-input h-10! px-2" value={filters.characterId ?? ""} onChange={(e) => m.setFilters({ ...filters, characterId: e.target.value || null })}>
          <option value="">Any character</option>
          {characterOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
    </div>
  );

  const chips = active.length > 0 && (
    <div className="flex flex-wrap items-center gap-1.5">
      {active.map((a) => (
        <button
          key={a.label}
          type="button"
          className={`j-chip j-chip--active ${a.character ? "pl-0.5! text-(--j-text)!" : ""}`}
          onClick={a.clear}
          aria-label={`Remove ${a.label}`}
          style={a.character ? { borderColor: toneVar(a.character.id), boxShadow: `inset 0 0 0 1px ${toneVar(a.character.id)}` } : undefined}
        >
          {a.character && <CharacterAvatar character={a.character} size={22} />}
          {a.label} <X className="size-3" aria-hidden />
        </button>
      ))}
      <button type="button" onClick={m.clearAll} className="px-1 py-1 text-[13px] text-(--j-soft) underline underline-offset-3 hover:text-(--j-text)">
        Clear filters
      </button>
    </div>
  );

  const list = (
    <>
      {searching ? (
        <SearchResults m={m} />
      ) : prefs.group === "threads" ? (
        <ThreadList m={m} />
      ) : prefs.group === "locations" ? (
        <LocationList m={m} />
      ) : (
        <ChapterList m={m} />
      )}
      {!searching && filtering && prefs.group !== "threads" && <NoFilterMatch m={m} />}
    </>
  );

  if (m.compact)
    // One scroll: the header scrolls away with the list and only the search box stays.
    return (
      <aside aria-label="Sessions" className="j-browser j-pane flex min-h-0 flex-none flex-col border-r border-(--j-line) bg-(--j-panel)">
        <div ref={listRef} className="j-scroll min-h-0 flex-1 overflow-y-auto pb-6">
          <div className="px-4 pt-3.5 pb-2.5">{titleRow}</div>
          <div data-j-sticky className="sticky top-0 z-10 bg-(--j-panel) px-4 py-1.5">{search}</div>
          <div className="flex flex-col gap-2.5 border-b border-(--j-line) px-4 pt-1.5 pb-3">
            {controls}
            {sheet}
            {chips}
          </div>
          <div className="px-2 pt-1">{list}</div>
        </div>
      </aside>
    );

  return (
    <aside aria-label="Sessions" className="j-browser j-pane flex min-h-0 flex-none flex-col border-r border-(--j-line) bg-(--j-panel)">
      <div className="flex flex-col gap-3 border-b border-(--j-line) px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        {titleRow}
        {search}
        {controls}
        {sheet}
        {chips}
      </div>
      <div ref={listRef} className="j-scroll min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-6">
        {list}
      </div>
    </aside>
  );
}

function SessionRow({ s, m }: { s: Session; m: JournalModel }) {
  const current = s.id === m.selected?.id;
  const mine = m.lensOn && m.lensIds.has(s.id);
  const dim = m.lensOn && !mine && !current;
  const places = s.placeIds.map((id) => m.location(id)?.name ?? id);
  return (
    <button
      type="button"
      className={`j-row ${dim ? "j-row--dim" : ""}`}
      data-session-id={s.id}
      aria-current={current ? "true" : undefined}
      onClick={() => m.select(s.id, { fromList: true })}
    >
      <span className={`pt-px text-[14px] tabular-nums ${current ? "text-(--j-sage)" : "text-(--j-faint)"}`}>{s.n}</span>
      <span className="font-book text-[16.5px] leading-snug font-semibold text-(--j-text)">
        {s.episode.title}
        {mine && (
          <span className="j-badge-me" title={`${m.me!.name} is in this session`} style={{ background: toneVar(m.me!.id), color: "var(--j-ground)" }}>
            {m.me!.name[0]}
          </span>
        )}
        {(s.episode.flags.length > 0 || m.data.importQuestions.some((q) => q.status === "open" && q.relatedIds.includes(s.id))) && (
          <span title="Has a data note" className="ml-1.5 rounded border border-(--j-gold-line) px-1 align-[2px] font-sans text-[11px] font-normal text-(--j-gold-text)">note</span>
        )}
      </span>
      <span />
      <span className="j-clamp2 text-[14px] leading-normal text-(--j-soft)">{s.episode.summary}</span>
      <span />
      <span className="flex items-center gap-1.5 text-[12.5px] text-(--j-faint)">
        <MapPin className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{places.length ? places.join(" → ") : "No place recorded"}</span>
      </span>
    </button>
  );
}

function GroupHeader({
  title,
  meta,
  current,
  thumb,
  open,
  onToggle,
}: {
  title: string;
  meta: string;
  current?: boolean;
  thumb: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className="j-group-head" aria-expanded={open} onClick={onToggle}>
      <span className="j-atlas size-10 flex-none rounded-lg shadow-[inset_0_0_0_1px_var(--j-line-strong)]" style={{ backgroundSize: "700% auto", backgroundPosition: thumb }} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-book text-[16px] leading-snug font-semibold text-(--j-text)">{title}</span>
        <span className="text-[13px] text-(--j-soft)">
          {meta}
          {current && <span className="font-semibold text-(--j-sage)"> · Current</span>}
        </span>
      </span>
      <ChevronRight className="j-chev size-4 flex-none text-(--j-soft)" aria-hidden />
    </button>
  );
}

function ChapterList({ m }: { m: JournalModel }) {
  const groups = groupByChapter(m.journal, m.prefs.sort, m.filters);
  const filtering = isFiltering(m.filters);
  const pos = (id: string) => m.location(id)?.position;
  return (
    <>
      <p className="mx-3 mt-2 mb-1.5 text-[12px] tracking-wide text-(--j-faint)">Editorial grouping · pending review</p>
      {groups.map((g) => {
        const open = filtering || m.isOpen(g.chapter.id);
        const count = `${filtering ? `${g.rows.length} of ` : ""}${g.all.length} session${g.all.length === 1 ? "" : "s"} · ${g.from === g.to ? g.from : `${g.from}–${g.to}`}`;
        return (
          <section key={g.chapter.id} className="border-b border-(--j-line)">
            <GroupHeader title={g.chapter.title} meta={count} current={g.current} thumb={cropPosition(pos(g.chapter.focus), 7, 1)} open={open} onToggle={() => m.toggleOpen(g.chapter.id)} />
            {open && (
              <div className="j-fade flex flex-col gap-0.5 pb-2.5">
                {g.rows.map((s) => <SessionRow key={s.id} s={s} m={m} />)}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function LocationList({ m }: { m: JournalModel }) {
  const { groups, sessions, appearances } = groupByLocation(m.journal, m.prefs.sort, m.filters, m.partyAt);
  const filtering = isFiltering(m.filters);
  return (
    <>
      <p className="mx-3 mt-2 mb-1.5 text-[13px] leading-normal text-(--j-faint)">
        Grouped by place. A session that visits several places appears under each: {sessions} sessions, {appearances} appearances.
      </p>
      {groups.map((g) => {
        const loc = m.location(g.locationId);
        const open = !!m.filters.placeId || m.isOpen(`L:${g.locationId}`);
        const meta = `${filtering ? `${g.rows.length} of ` : ""}${g.all.length} session${g.all.length === 1 ? "" : "s"} · ${g.first === g.last ? g.first : `${g.first}–${g.last}`}`;
        return (
          <section key={g.locationId} className="border-b border-(--j-line)">
            <GroupHeader
              title={loc?.name ?? g.locationId}
              meta={meta}
              current={g.current}
              thumb={cropPosition(loc?.position, 7, 1)}
              open={open}
              onToggle={() => m.toggleOpen(`L:${g.locationId}`)}
            />
            {open && (
              <div className="j-fade flex flex-col gap-0.5 pb-2.5">
                {g.rows.map((s) => <SessionRow key={s.id} s={s} m={m} />)}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

const CERT_COLOR = { fact: "var(--j-c-fact)", rumor: "var(--j-c-rumor)", theory: "var(--j-c-theory)", vision: "var(--j-c-vision)" } as const;

function ThreadList({ m }: { m: JournalModel }) {
  return (
    <>
      <p className="mx-3 mt-2 mb-2.5 text-[13px] leading-normal text-(--j-faint)">
        Threads and mysteries from the Lore records, latest activity first. Each beat is marked as fact, rumor, theory or vision. Whether a thread is resolved isn’t recorded.
      </p>
      {m.threads.map((t) => {
        const open = m.isOpen(`T:${t.lore.id}`);
        const kind = t.lore.kind === "thread" ? "Thread" : "Mystery";
        return (
          <section key={t.lore.id} id={`j-thread-${t.lore.id}`} className="border-b border-(--j-line)">
            <button type="button" className="j-group-head" aria-expanded={open} onClick={() => m.toggleThread(t.lore.id)}>
              <span
                className="size-2 flex-none"
                style={{ borderRadius: t.lore.kind === "thread" ? "50%" : 2, background: t.lore.kind === "thread" ? "var(--j-sage)" : "var(--j-mystery)" }}
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-book text-[16px] leading-snug font-semibold text-(--j-text)">{t.lore.title}</span>
                <span className="text-[13px] text-(--j-soft)">
                  {kind} · {t.beats.length} beat{t.beats.length === 1 ? "" : "s"}
                  {t.beats.length > 0 && ` · latest in session ${t.last}`}
                </span>
              </span>
              <ChevronRight className="j-chev size-4 flex-none text-(--j-soft)" aria-hidden />
            </button>
            {open && (
              <div className="j-fade">
                {t.lore.summary && <p className="mx-3 mb-2.5 ml-8 text-[14px] leading-normal text-(--j-body)">{t.lore.summary}</p>}
                <ol className="mb-3">
                  {t.beats.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        className="j-beat"
                        aria-current={b.session.id === m.selected?.id ? "true" : undefined}
                        onClick={() => m.select(b.session.id, { fromList: true })}
                        title={`Open session ${b.session.n}`}
                      >
                        <span className={`pt-px text-[13px] tabular-nums ${b.session.id === m.selected?.id ? "text-(--j-sage)" : "text-(--j-faint)"}`}>{b.session.n}</span>
                        <span className="text-[14px] leading-normal text-(--j-body)">
                          {b.text}{" "}
                          <span className="text-[11px] tracking-wider whitespace-nowrap uppercase" style={{ color: CERT_COLOR[b.certainty] }}>{b.certainty}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function SearchResults({ m }: { m: JournalModel }) {
  const results = searchSessions(m.journal, m.terms, m.prefs.sort, m.filters);
  const filtering = isFiltering(m.filters);
  if (!results.length)
    return (
      <div className="mx-3 my-6 flex flex-col gap-2.5 rounded-xl border border-dashed border-(--j-line-strong) p-5">
        <p className="font-semibold">
          Nothing in {m.journal.sessions.length} sessions mentions “{m.q.trim()}”{filtering ? " with these filters" : ""}
        </p>
        <p className="text-[14px] text-(--j-soft)">
          Search covers titles, summaries and the full original notes, and known spellings of names. Spellings vary in the notes — try a shorter word, or one of these:
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((w) => (
            <button key={w} type="button" className="j-chip" onClick={() => { m.setFilters({}); m.setQ(w); }}>{w}</button>
          ))}
        </div>
        {filtering && (
          <button type="button" onClick={m.clearAll} className="j-link self-start text-[13px]">Clear filters and search again</button>
        )}
      </div>
    );
  return (
    <>
      <p className="mx-3 mt-2 mb-2.5 text-[13px] text-(--j-soft)" aria-live="polite">
        {results.length} session{results.length === 1 ? " matches" : "s match"} · titles, summaries and full notes
      </p>
      {results.map(({ session: s, excerpt, mentions }) => {
        const current = s.id === m.selected?.id;
        const places = s.placeIds.map((id) => m.location(id)?.name ?? id);
        return (
          <button
            key={s.id}
            type="button"
            className="j-row"
            data-session-id={s.id}
            aria-current={current ? "true" : undefined}
            onClick={() => m.select(s.id, { tab: excerpt.field === "notes" ? "notes" : "summary", fromList: true })}
          >
            <span className="pt-px text-[14px] text-(--j-sage) tabular-nums">{s.n}</span>
            <span className="font-book text-[16.5px] leading-snug font-semibold">{s.episode.title}</span>
            <span />
            <span className="text-[14px] leading-normal text-(--j-body)">
              {excerpt.before}
              <mark>{excerpt.hit}</mark>
              {excerpt.after}
            </span>
            <span />
            <span className="text-[12.5px] text-(--j-faint)">
              {mentions ? `${mentions} mention${mentions === 1 ? "" : "s"} in the notes` : "In the title or summary"} · {places.length ? places.join(" → ") : "No place recorded"}
            </span>
          </button>
        );
      })}
    </>
  );
}

function NoFilterMatch({ m }: { m: JournalModel }) {
  const any =
    m.prefs.group === "locations"
      ? groupByLocation(m.journal, m.prefs.sort, m.filters).groups.length > 0
      : groupByChapter(m.journal, m.prefs.sort, m.filters).length > 0;
  if (any) return null;
  return (
    <div className="mx-3 my-5 flex flex-col gap-2 rounded-xl border border-dashed border-(--j-line-strong) p-4">
      <p className="font-semibold">No sessions match these filters</p>
      <p className="text-[14px] text-(--j-soft)">Try one filter at a time; a place and a character only match sessions where both were recorded.</p>
      <button type="button" onClick={m.clearAll} className="j-link self-start text-[13px]">Clear filters</button>
    </div>
  );
}
