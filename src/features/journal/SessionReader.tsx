import { ArrowRight, BookOpen, ChevronLeft, Map as MapIcon, MapPin, MonitorPlay, Pencil, Skull, Swords, Trash2 } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type RefObject } from "react";
import { Link } from "react-router";
import { CharacterAvatar } from "@/components/campaign";
import {
  cropPosition,
  dataNotes,
  eventInvolves,
  headingNote,
  isThread,
  positionsAsOf,
  prevNext,
  type Session,
} from "@/domain/journal";
import { MemoryCard } from "../memories/memories";
import { canSeeNote, sortedInto } from "@/domain/access";
import { playedOnText } from "@/domain/labels";
import { useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { fightsForEpisode, foeLabel } from "@/domain/fights";
import { isFight, isMemory } from "@/domain/sessionNotes";
import type { Character, Note } from "@/domain/schema";
import { toneVar, type JournalModel } from "./model";
import { EpisodeEditButton, OriginalNotes } from "./notes";
import { MomentsEditor } from "./MomentsEditor";
import { ShareButton } from "@/app/share";
import { PostToDiscordButton } from "./PostToDiscord";
import { RouteMap } from "./RouteMap";
import { cn } from "@/lib/utils";

export const KIND_COLOR: Record<string, string> = {
  battle: "var(--j-k-battle)",
  discovery: "var(--j-k-discovery)",
  encounter: "var(--j-k-encounter)",
  event: "var(--j-k-event)",
  departure: "var(--j-k-event)",
};

/** The selected session: banner, recap, key moments, full notes, characters, lore and memories. */
export function SessionReader({ m }: { m: JournalModel }) {
  const s = m.selected;
  return (
    <main ref={m.readerRef} aria-label="Session" className="j-reader j-pane j-scroll relative min-w-0 flex-1 overflow-y-auto bg-(--j-ground)">
      <TopBar m={m} />
      {s ? (
        <Reader key={s.id} m={m} s={s} />
      ) : (
        <p className="px-6 py-12 text-(--j-soft) sm:px-12">
          {m.journal.sessions.length ? "This session isn’t in the journal. It may have been deleted." : "No sessions yet."}{" "}
          {m.latest && <button type="button" className="j-link" onClick={() => m.select(m.latest!.id)}>Open the latest session</button>}
        </p>
      )}
    </main>
  );
}

/**
 * On compact screens the top bar slides away while you scroll down to read and comes back as
 * soon as you scroll up a little (or near the top, or when it gets keyboard focus).
 */
function useHideOnScroll(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const el = ref.current;
    setHidden(false);
    if (!el || !enabled) return;
    let last = el.scrollTop;
    const onScroll = () => {
      const y = el.scrollTop;
      const d = y - last;
      if (y < 60) setHidden(false);
      else if (d > 8) setHidden(true);
      else if (d < -8) setHidden(false);
      if (Math.abs(d) > 8 || y < 60) last = y;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ref, enabled]);
  return [hidden, setHidden] as const;
}

function TopBar({ m }: { m: JournalModel }) {
  const [hidden, setHidden] = useHideOnScroll(m.readerRef, m.compact);
  const { latest, selected } = m;
  const notLatest = latest && selected && latest.id !== selected.id;
  const party = m.location(m.partyAt)?.name;
  return (
    <div
      className="j-topbar sticky top-0 z-10 flex min-h-12 items-center gap-2.5 border-b border-(--j-line) bg-ivory/92 px-4 py-2 backdrop-blur-md sm:px-6"
      data-hidden={hidden || undefined}
      onFocus={() => setHidden(false)}
    >
      <button type="button" className="j-btn j-btn--ghost j-show-mobile px-1.5!" onClick={m.backToList}>
        <ChevronLeft className="size-4" aria-hidden /> Sessions
      </button>
      {notLatest && (
        <button
          type="button"
          className="j-chip min-w-0 overflow-hidden border-(--j-sage-line)! whitespace-nowrap"
          onClick={() => m.select(latest.id)}
          title={`Open the latest session: ${latest.n} · ${latest.episode.title}`}
        >
          <span className="size-1.5 flex-none rounded-full bg-(--j-sage)" aria-hidden />
          <span className="truncate">
            Latest: {latest.n} · {latest.episode.title}
            {party && <> — the party is in {party}</>}
          </span>
        </button>
      )}
      <span className="flex-1" />
      {m.canEdit && selected && <EpisodeEditButton key={selected.id} episodeId={selected.id} />}
      {selected && (
        <ShareButton path={`/journal/${selected.id}`} title={selected.episode.title} className="j-btn" labelClassName="j-hide-mobile" />
      )}
      {selected && <PostToDiscordButton s={selected} placeId={selected.placeIds.at(-1)} place={m.location(selected.placeIds[selected.placeIds.length - 1])?.name} />}
      {selected && (
        <button type="button" className="j-btn" onClick={() => m.setPresenting(true)} title="Show this recap full screen for the table" aria-label="Present">
          <MonitorPlay className="size-3.5" aria-hidden /> <span className="j-hide-mobile">Present</span>
        </button>
      )}
      <button type="button" className="j-btn j-hide-mobile" aria-pressed={m.reading} onClick={() => m.setReading(!m.reading)}>
        <BookOpen className="size-3.5" aria-hidden /> Reading mode
      </button>
    </div>
  );
}

function Reader({ m, s }: { m: JournalModel; s: Session }) {
  const { data, journal } = m;
  const { viewer } = useSession();
  const [editingMoments, setEditingMoments] = useState(false);
  const ep = s.episode;
  const isLatest = s.id === m.latest?.id;
  const chapter = journal.chapters.find((c) => c.chapter.id === s.chapterId)?.chapter;
  const positionOf = useMemo(() => positionsAsOf(data, ep.order), [data, ep.order]);
  const name = (id: string) => m.location(id)?.name ?? id;

  const bannerAt = [...s.placeIds].reverse().find((id) => positionOf(id)) ?? chapter?.focus;
  const bannerPos = bannerAt ? positionOf(bannerAt) : null;
  const heading = headingNote(ep);
  const party = m.location(m.partyAt);
  const { prev, next } = prevNext(journal, s.id);

  const people = data.characters
    .filter((c) => s.characterIds.includes(c.id))
    .sort((a, b) => (a.kind === "party" ? 0 : 1) - (b.kind === "party" ? 0 : 1) || a.name.localeCompare(b.name));
  const lore = data.lore.filter((l) => s.loreIds.includes(l.id));
  const threads = lore.filter(isThread);
  const otherLore = lore.filter((l) => !isThread(l));
  const discoveries = s.events.filter((e) => e.kind === "discovery");
  const notes = dataNotes(data.importQuestions, s.id);
  // Memories filed under this session, and the ones jotted at the table the night it was sorted.
  const memories = data.notes.filter((n) => !isFight(n) && canSeeNote(viewer, n) && (n.episodeId === s.id || (isMemory(n) && sortedInto(n, data.episodes, data.notes)?.id === s.id)));
  const fights = fightsForEpisode(ep, data.notes);
  const mapTarget = [...s.placeIds].reverse().find((id) => positionOf(id)) ?? s.placeIds[s.placeIds.length - 1];

  return (
    <>
      <div className="j-atlas j-banner relative -mt-12 h-[210px]" style={{ backgroundSize: "300% auto", backgroundPosition: cropPosition(bannerPos, 3, 5) }} role="img" aria-label={`Detail of the Dirge atlas around ${bannerAt ? name(bannerAt) : "Dirge"}`}>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, color-mix(in srgb, var(--color-ivory) 15%, transparent) 0%, color-mix(in srgb, var(--color-ivory) 40%, transparent) 55%, var(--color-ivory) 100%)" }} />
        <div className="absolute inset-x-0 bottom-3.5 flex flex-wrap items-center gap-2.5 px-5 sm:px-12">
          <span className={`j-eyebrow ${isLatest ? "text-(--j-sage-light)!" : "text-(--j-text)!"}`}>{isLatest ? "Previously on…" : `Session ${s.n} of ${journal.sessions.length}`}</span>
          {chapter && <span className="font-ledger text-base text-(--j-body)">· {chapter.title}</span>}
        </div>
      </div>

      <div key={m.animKey} className="j-fade mx-auto max-w-[1120px] px-5 sm:px-12">
        <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
          <span className="text-base font-semibold text-(--j-sage) tabular-nums">Session {s.n}</span>
          {ep.playedOn && <span className="text-sm text-(--j-soft)">Played {playedOnText(ep.playedOn)}</span>}
          {heading && <span className="text-sm text-(--j-faint)">Heading in the notes: “{heading}”</span>}
        </div>
        <h2 className="mt-1.5 mb-2.5 max-w-[760px] font-book text-4xl leading-[1.12] font-bold sm:text-5xl">{ep.title}</h2>
        <div className="flex flex-wrap items-center gap-1.5 text-ui text-(--j-soft)">
          <MapPin className="size-3.5" aria-hidden />
          {s.placeIds.length === 0 && <span>No place recorded</span>}
          {s.placeIds.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && <span className="text-(--j-faint)" aria-hidden>→</span>}
              <button
                type="button"
                onClick={() => m.filterPlace(id)}
                title={`Show sessions at ${name(id)}`}
                className="text-(--j-body) underline decoration-(--j-sage-line) underline-offset-4 hover:text-(--j-text)"
              >
                {name(id)}
              </button>
            </Fragment>
          ))}
        </div>

        {isLatest && (
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button type="button" className="j-primary" onClick={() => { m.setTab("notes"); if (m.readerRef.current) m.readerRef.current.scrollTop = 0; }}>
              Read latest session <ArrowRight className="size-4" aria-hidden />
            </button>
            <button type="button" className="j-secondary" onClick={() => m.setPresenting(true)}>Present recap</button>
            {party && (
              <span className="text-ui text-(--j-soft)">
                The party ended the session in <span className="font-semibold text-(--j-text)">{party.name}</span>
              </span>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-1 border-b border-(--j-line)" role="tablist" aria-label="Session view">
          <button type="button" role="tab" id="j-tab-summary" aria-controls="j-panel" aria-selected={m.tab === "summary"} className="j-tab mr-4" onClick={() => m.setTab("summary")}>Summary</button>
          <button type="button" role="tab" id="j-tab-notes" aria-controls="j-panel" aria-selected={m.tab === "notes"} className="j-tab" onClick={() => m.setTab("notes")}>Full notes</button>
          <span className="flex-1" />
          <Link
            to={mapTarget ? `/map?loc=${mapTarget}&t=episode&ep=${s.id}` : `/map?t=episode&ep=${s.id}`}
            className="j-link inline-flex h-9 items-center gap-1.5 px-1.5 text-ui"
          >
            <MapIcon className="size-3.5" aria-hidden /> Show on map
          </Link>
        </div>
      </div>

      <div key={`b${m.animKey}`} className="j-fade mx-auto flex max-w-[1120px] flex-col items-start gap-10 px-5 pt-7 pb-16 sm:px-12 lg:flex-row lg:gap-14">
        <article id="j-panel" role="tabpanel" aria-labelledby={m.tab === "summary" ? "j-tab-summary" : "j-tab-notes"} className="w-full max-w-[680px] min-w-0 flex-1">
          {m.tab === "summary" ? (
            <>
              <p className={cn("mb-5 font-book text-xl leading-[1.65] text-(--j-body)", ep.summary && "drop-cap")}>{ep.summary || "No summary yet."}</p>
              <div className="ornament" aria-hidden>✦ ✦ ✦</div>
              {editingMoments ? (
                <>
                  <h3 className="j-eyebrow mb-3 font-sans">Key moments · editing</h3>
                  <MomentsEditor episodeId={s.id} events={s.events} label={`Session ${s.n}`} onDone={() => setEditingMoments(false)} />
                </>
              ) : (s.events.length > 0 || m.canEdit) && (
                <>
                  <div className="mb-3 flex items-center gap-2">
                    <h3 className="j-eyebrow flex-1 font-sans">Key moments</h3>
                    {m.canEdit && (
                      <button type="button" className="j-btn j-btn--ghost" onClick={() => setEditingMoments(true)}>
                        <Pencil className="size-3.5" aria-hidden /> {s.events.length ? "Edit" : "Add"}
                      </button>
                    )}
                  </div>
                  <ol className="mb-8">
                    {s.events.map((e) => (
                      <li key={e.id} className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t border-(--j-line) py-3.5 sm:grid-cols-[92px_minmax(0,1fr)] sm:gap-4">
                        <span className="pt-[3px] text-xs tracking-[0.08em] uppercase" style={{ color: KIND_COLOR[e.kind] }}>{e.kind}</span>
                        <span className="flex flex-col gap-0.5">
                          <span className="font-semibold">
                            {e.title}
                            {m.lensOn && eventInvolves(e, m.me?.id) && (
                              <span className="ml-2 rounded border border-(--j-sage-line) px-1.5 py-px align-[2px] text-xs tracking-wider text-(--j-sage-light) uppercase">{m.me!.name}</span>
                            )}
                          </span>
                          {e.summary && <span className="text-base text-(--j-body)">{e.summary}</span>}
                          {e.locationId && !e.title.startsWith(name(e.locationId)) && <span className="text-sm text-(--j-faint)">{name(e.locationId)}</span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {fights.length > 0 && <Fights fights={fights} characters={data.characters} />}
              {(discoveries.length > 0 || threads.length > 0) && (
                <>
                  <h3 className="j-eyebrow mb-3 font-sans">Discoveries &amp; open threads</h3>
                  <div className="mb-7 flex flex-col gap-2">
                    {discoveries.map((e) => (
                      <div key={e.id} className="flex items-start gap-2.5 rounded-[10px] border border-(--j-line) bg-(--j-raised) px-3.5 py-3">
                        <span className="w-[84px] flex-none pt-0.5 text-xs tracking-wider text-(--j-k-discovery) uppercase">Discovery</span>
                        <span className="flex-1">{e.title}{e.summary ? ` — ${e.summary}` : ""}</span>
                      </div>
                    ))}
                    {threads.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        className="j-card-btn flex items-center gap-2.5 rounded-[10px] border border-(--j-line) bg-(--j-raised) px-3.5 py-3 text-left"
                        onClick={() => m.followThread(l.id)}
                        title="Follow this thread across the campaign"
                      >
                        <span className="w-[84px] flex-none text-xs tracking-wider uppercase" style={{ color: l.kind === "thread" ? "var(--j-sage)" : "var(--j-mystery)" }}>
                          {l.kind === "thread" ? "Thread" : "Mystery"}
                        </span>
                        <span className="flex-1">{l.title}</span>
                        <span className="text-sm whitespace-nowrap text-(--j-faint)">Follow →</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <RouteMap
                session={s}
                positionOf={positionOf}
                partyAt={m.partyAt ? { id: m.partyAt, pos: positionsAsOf(data, Number.MAX_SAFE_INTEGER)(m.partyAt) } : null}
                isLatest={isLatest}
                fallback={{ title: chapter?.title ?? "Dirge", pos: chapter ? positionOf(chapter.focus) : null }}
                name={name}
              />
              <OriginalNotes episodeId={s.id} line={m.line} canEdit={m.canEdit} source={`heading “${ep.label}” in ${ep.sourceFile.split("/").pop()} · lines ${ep.lineStart}–${ep.lineEnd}`} />
            </>
          )}

          <nav aria-label="Session order" className="mt-9 grid grid-cols-2 gap-3">
            {prev ? (
              <button type="button" className="j-card-btn flex flex-col gap-1 rounded-xl border border-(--j-line-strong) px-4 py-3.5 text-left" onClick={() => m.select(prev.id, { tab: m.tab })}>
                <span className="text-xs tracking-wider text-(--j-soft) uppercase">← Previous · Session {prev.n}</span>
                <span className="font-book text-lg font-semibold">{prev.episode.title}</span>
              </button>
            ) : (
              <span className="px-4 py-3.5 text-sm text-(--j-faint)">This is where the campaign begins.</span>
            )}
            {next ? (
              <button type="button" className="j-card-btn flex flex-col items-end gap-1 rounded-xl border border-(--j-line-strong) px-4 py-3.5 text-right" onClick={() => m.select(next.id, { tab: m.tab })}>
                <span className="text-xs tracking-wider text-(--j-soft) uppercase">Next · Session {next.n} →</span>
                <span className="font-book text-lg font-semibold">{next.episode.title}</span>
              </button>
            ) : (
              <span className="px-4 py-3.5 text-right text-sm text-(--j-faint)">This is the latest session.</span>
            )}
          </nav>
          <p className="mt-2.5 text-xs text-(--j-faint)">Previous and Next always follow campaign order, whatever the list’s sort.</p>
        </article>

        <aside className="flex w-full flex-col gap-7 lg:w-[260px] lg:flex-none" aria-label="About this session">
          <section>
            <h3 className="j-eyebrow mb-2.5 font-sans">Characters</h3>
            <div className="flex flex-wrap gap-1.5">
              {people.length === 0 && <span className="text-ui text-(--j-faint)">None recorded</span>}
              {people.map((c) => {
                const on = m.filters.characterId === c.id;
                return (
                <button
                  key={c.id}
                  type="button"
                  className={`j-chip pl-0.5! ${c.kind === "party" && !on ? "border-(--j-sage-line)!" : ""}`}
                  aria-pressed={on}
                  onClick={() => (on ? m.setFilters({ ...m.filters, characterId: null }) : m.filterCharacter(c.id))}
                  title={on ? `Stop filtering by ${c.name}` : `Show sessions with ${c.name}`}
                  style={on ? { borderColor: toneVar(c.id), boxShadow: `inset 0 0 0 1px ${toneVar(c.id)}` } : undefined}
                >
                  <CharacterAvatar character={c} size={22} />
                  {c.name}
                  {c.id === m.me?.id && <span className="text-(--j-sage-light)"> · you</span>}
                </button>
                );
              })}
            </div>
          </section>
          {otherLore.length > 0 && (
            <section>
              <h3 className="j-eyebrow mb-2.5 font-sans">Lore</h3>
              <ul className="flex flex-col">
                {otherLore.map((l) => (
                  <li key={l.id}>
                    <Link to={`/lore/${l.id}`} className="block border-b border-(--j-line) py-1.5 text-ui text-(--j-body) hover:text-(--j-sage)">{l.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(notes.length > 0 || ep.flags.length > 0) && (
            <section className="rounded-[10px] border border-(--j-gold-line) bg-(--j-gold-wash) px-3.5 py-3">
              <h3 className="mb-1.5 font-sans text-xs font-bold tracking-[0.12em] text-(--j-gold-text) uppercase">Data note</h3>
              {notes.map((q) => (
                <p key={q.id} className="text-ui text-(--j-body)">
                  <span className="font-semibold">{q.title}.</span> {q.detail}
                </p>
              ))}
              {ep.flags.map((f) => <p key={f} className="mt-1 text-ui text-(--j-body)">{f}</p>)}
            </section>
          )}
          {memories.length > 0 && (
            <section>
              <h3 className="j-eyebrow mb-2.5 font-sans">Memories</h3>
              <ul className="space-y-2">
                {memories.map((n) => <MemoryCard key={n.id} note={n} size="sm" />)}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

/** The fights the DM saved from the initiative tracker during this session. */
function Fights({ fights, characters }: { fights: Note[]; characters: Character[] }) {
  const { role } = useSession();
  const m = useCampaignMutations();
  const person = (id: string) => characters.find((c) => c.id === id);
  return (
    <>
      <h3 className="j-eyebrow mb-3 font-sans">{fights.length === 1 ? "The fight" : `Fights (${fights.length})`}</h3>
      <ol className="mb-8 flex flex-col gap-2">
        {fights.map((n) => {
          const f = n.fight;
          return (
            <li key={n.id} className="group flex items-start gap-3 rounded-[10px] border border-(--j-line) bg-(--j-raised) px-3.5 py-3">
              <Swords className="mt-1 size-4 flex-none" style={{ color: KIND_COLOR.battle }} aria-hidden />
              <div className="min-w-0 flex-1">
                {f ? (
                  <>
                    <p className="font-semibold">{f.foes.map(foeLabel).join(", ") || "Unknown foes"}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-ui text-(--j-soft)">
                      {f.lairs.length > 0 && <span>Lair: {f.lairs.join(", ")}</span>}
                      {f.rounds > 0 && <span>{f.rounds} {f.rounds === 1 ? "round" : "rounds"}</span>}
                      {f.downedIds.map((id) => {
                        const c = person(id);
                        return (
                          <span key={id} className="inline-flex items-center gap-1 text-(--j-body)">
                            {c && <CharacterAvatar character={c} size={20} />}
                            {c?.name.split(" ")[0] ?? "Someone"} went down
                            <Skull className="size-3" aria-hidden />
                          </span>
                        );
                      })}
                    </p>
                    {f.outcome && <p className="mt-1 font-book text-base text-(--j-body) italic">{f.outcome}</p>}
                  </>
                ) : (
                  <p>{n.body}</p>
                )}
                <p className="mt-1 text-xs text-(--j-faint)">Saved by the DM from the initiative tracker</p>
              </div>
              {role === "owner" && (
                <button
                  type="button"
                  className="rounded p-1 text-(--j-faint) opacity-60 group-hover:opacity-100 hover:text-rust"
                  aria-label="Delete this fight"
                  onClick={() => confirm("Delete this fight from the journal?") && m.remove("notes", [n.id], "Deleting fight…").catch(() => undefined)}
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
