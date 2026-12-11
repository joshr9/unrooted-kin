import { Check, MapPin, Sparkles, User, Wand2, X } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { Badge } from "@/components/ui/badge";
import { EditorialHeader } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { memoriesAsText, tonightsSharedMemories } from "@/domain/access";
import { localDay } from "@/domain/labels";
import { CERTAINTY_LABEL, LORE_GROUPS, loreGroup } from "@/domain/lore";
import { applyLoreMoves, effectiveMode, type LoreMove } from "@/domain/loreMoves";
import { parseNotes, suggestSummary, type Mention } from "@/domain/parseNotes";
import { isSessionNotes, sortedNoteIds, stripTags, unfinishedParagraphs, wordCount } from "@/domain/sessionNotes";
import {
  Character as CharacterSchema,
  Episode as EpisodeSchema,
  EpisodeText as EpisodeTextSchema,
  Event as EventSchema,
  Location as LocationSchema,
  Lore as LoreSchema,
  Visit as VisitSchema,
  type CampaignData,
  type Certainty,
  type SourceRef,
} from "@/domain/schema";
import { cn, uniqueId } from "@/lib/utils";
import { PageFrame } from "./JournalPage";

const APP_SOURCE = "Added in the app";

function topAncestor(data: CampaignData, id: string) {
  let loc = data.locations.find((l) => l.id === id);
  for (let i = 0; loc?.parentLocationId && i < 5; i++) {
    const parent = data.locations.find((l) => l.id === loc!.parentLocationId);
    if (!parent) break;
    loc = parent;
  }
  return loc?.id ?? id;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function AddEpisodePage() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const nextNumber = Math.max(0, ...data.episodes.map((e) => e.order)) + 1;

  const [params] = useSearchParams();
  // Tonight's shared player memories, to fold into the official write-up.
  const memoriesText = memoriesAsText(tonightsSharedMemories(data.notes, data.episodes), {
    character: (id) => data.characters.find((c) => c.id === id)?.name,
    place: (id) => data.locations.find((l) => l.id === id)?.name,
  });
  // Sorting a note taker's session notes: they're the starting text, and the episode remembers them.
  const fromNotes = data.notes.find((n) => n.id === params.get("notes") && isSessionNotes(n)) ?? null;
  const alreadySorted = fromNotes ? data.episodes.find((e) => e.fromNotesId === fromNotes.id) : undefined;
  const [text, setText] = useState(() =>
    fromNotes
      ? fromNotes.body
      : params.get("memories") === "tonight" && memoriesText
        ? `\n\nPlayer memories:\n${memoriesText}\n`
        : "",
  );
  const [title, setTitle] = useState("");
  const [heading, setHeading] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [newAs, setNewAs] = useState<Record<string, "ignore" | "character" | "place">>({});
  const [moves, setMoves] = useState<LoreMove[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deferred = useDeferredValue(text);
  const parsed = useMemo(() => parseNotes(deferred, data), [deferred, data]);
  const places = parsed.mentions.filter((x) => x.kind === "location");
  const people = parsed.mentions.filter((x) => x.kind === "character");
  const lore = parsed.mentions.filter((x) => x.kind === "lore");
  const key = (x: Mention) => `${x.kind}:${x.id}`;
  // Mentions start ticked, except ambiguous ones ("Grace" could just be grace): those start off.
  const on = (x: Mention) => (x.ambiguous ? off.has(key(x)) : !off.has(key(x)));
  const toggle = (k: string) => setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const suggested = stripTags(suggestSummary(parsed.sentences));
  const unfinished = useMemo(() => unfinishedParagraphs(deferred), [deferred]);
  const finalSummary = summary ?? suggested;
  // "@" marks only help the matching; nothing saved keeps them.
  const sentence = (i: number | undefined) => (i === undefined ? "" : stripTags(parsed.sentences[i]?.text ?? ""));
  const stopCount = places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length;
  const picked = new Set(moves.map((x) => x.loreId));
  const pick = (loreId: string) => { if (loreId && !picked.has(loreId)) setMoves((ms) => [...ms, { loreId, mode: "tag", text: "", certainty: "fact" }]); };
  const setMove = (loreId: string, patch: Partial<LoreMove>) => setMoves((ms) => ms.map((x) => (x.loreId === loreId ? { ...x, ...patch } : x)));
  const stranded = stopCount === 0 ? moves.filter((x) => effectiveMode(x) === "tag") : [];
  const loreTitle = (id: string) => data.lore.find((l) => l.id === id)?.title ?? id;

  if (!canEdit) return <PageFrame><EmptyState title="Only owners and editors can add episodes" /></PageFrame>;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (fromNotes && sortedNoteIds(data.episodes).has(fromNotes.id)) throw new Error("These notes were already sorted into an episode.");
      const episodeId = uniqueId(`ep-${nextNumber}-${Date.now().toString(36)}`, new Set(data.episodes.map((e) => e.id)));
      const ref = (sentenceIdx: number | undefined): SourceRef => ({
        file: APP_SOURCE,
        episodeId,
        ...(sentenceIdx !== undefined && parsed.sentences[sentenceIdx] ? { line: parsed.sentences[sentenceIdx]!.line } : {}),
      });
      const lines = text.split("\n").length;

      // New entries the person chose to create.
      const takenChars = new Set(data.characters.map((c) => c.id));
      const takenLocs = new Set(data.locations.map((l) => l.id));
      const newChars = parsed.newNames
        .filter((n) => newAs[n.text] === "character")
        .map((n) => {
          const id = uniqueId(n.text, takenChars);
          takenChars.add(id);
          return { n, rec: CharacterSchema.parse({ id, origin: "user", name: n.text, kind: "npc", description: clip(sentence(n.sentences[0]), 200), facts: [{ id: `fact-${id}-1`, text: clip(sentence(n.sentences[0]), 240), episodeId, sourceRefs: [ref(n.sentences[0])] }], sourceRefs: [ref(n.sentences[0])] }) };
        });
      const newLocs = parsed.newNames
        .filter((n) => newAs[n.text] === "place")
        .map((n) => {
          const id = uniqueId(n.text, takenLocs);
          takenLocs.add(id);
          return { n, rec: LocationSchema.parse({ id, origin: "user", name: n.text, type: "other", mapId: "map-world", firstEpisodeId: episodeId, description: clip(sentence(n.sentences[0]), 200), positionNote: "Added from session notes; place it on the map in edit mode.", sourceRefs: [ref(n.sentences[0])] }) };
        });

      const peopleOn = people.filter(on);
      const loreOn = lore.filter(on);
      const inSentences = (idxs: number[]) => {
        const set = new Set(idxs);
        return {
          characterIds: [...peopleOn.filter((p) => p.sentences.some((s) => set.has(s))).map((p) => p.id), ...newChars.filter((c) => c.n.sentences.some((s) => set.has(s))).map((c) => c.rec.id)],
          loreIds: loreOn.filter((l) => l.sentences.some((s) => set.has(s))).map((l) => l.id),
        };
      };

      // Stops in order of first mention; places inside a city count as a stop at the city.
      type Stop = { locationId: string; sentences: number[]; first: number };
      const stopsAt: Stop[] = [
        ...places.filter(on).map((p) => ({ locationId: p.id, sentences: p.sentences, first: p.first })),
        ...newLocs.map((l) => ({ locationId: l.rec.id, sentences: l.n.sentences, first: parsed.sentences[l.n.sentences[0] ?? 0]?.start ?? 0 })),
      ].sort((a, b) => a.first - b.first);
      const visits: ReturnType<typeof VisitSchema.parse>[] = [];
      for (const s of stopsAt) {
        const top = data.locations.some((l) => l.id === s.locationId) ? topAncestor(data, s.locationId) : s.locationId;
        if (visits[visits.length - 1]?.locationId === top) continue;
        visits.push(VisitSchema.parse({ id: `visit-${episodeId}-${visits.length + 1}`, origin: "user", locationId: top, episodeId, sequence: visits.length + 1, sourceRefs: [ref(s.sentences[0])] }));
      }
      const events = stopsAt.map((s, i) => {
        const idxs = s.sentences.slice(0, 2);
        return EventSchema.parse({
          id: `evt-${episodeId}-${i + 1}`,
          origin: "user",
          episodeId,
          locationId: s.locationId,
          sequence: i + 1,
          title: clip(sentence(idxs[0]), 90),
          summary: idxs.map((x) => sentence(x)).join(" "),
          ...inSentences(idxs),
          sourceRefs: [ref(idxs[0])],
        });
      });

      // Everyone ticked appears on the episode, even if they weren't in a place's sentences.
      if (events[0]) {
        const placed = new Set(events.flatMap((e) => e.characterIds));
        const rest = [...peopleOn.map((p) => p.id), ...newChars.map((c) => c.rec.id)].filter((id) => !placed.has(id));
        events[0] = EventSchema.parse({ ...events[0], characterIds: [...events[0].characterIds, ...rest] });
      }

      // The optional "what moved" step: typed beats on the entries, tags on this session's events.
      const moved = applyLoreMoves(moves, episodeId, data.lore, events);
      if (moved.unplaced.length) throw new Error(`No places, so no events to tag for ${moved.unplaced.map(loreTitle).join(", ")}. Write a beat instead.`);
      const loreRecs = moved.lore.map((l) => LoreSchema.parse(l));

      const episode = EpisodeSchema.parse({
        id: episodeId,
        origin: "user",
        order: nextNumber,
        number: nextNumber,
        label: heading.trim() || `Episode ${nextNumber}`,
        title: title.trim() || `Episode ${nextNumber}`,
        summary: finalSummary,
        sourceFile: APP_SOURCE,
        lineStart: 1,
        lineEnd: lines,
        flags: [],
        ...(fromNotes ? { fromNotesId: fromNotes.id, sortedAt: new Date().toISOString(), playedOn: localDay(fromNotes.createdAt) } : {}),
      });
      await m.group(`Added Episode ${nextNumber} “${episode.title}”`, async () => {
        await m.upsert("episodes", [episode], "Adding episode…");
        await m.upsert("episodeTexts", [EpisodeTextSchema.parse({ episodeId, sourceFile: APP_SOURCE, lineStart: 1, text: stripTags(text) })], "Saving notes…");
        if (newLocs.length) await m.upsert("locations", newLocs.map((l) => l.rec), "Adding places…");
        if (newChars.length) await m.upsert("characters", newChars.map((c) => c.rec), "Adding characters…");
        if (visits.length) await m.upsert("visits", visits, "Recording the route…");
        if (moved.events.length) await m.upsert("events", moved.events, "Recording events…");
        if (loreRecs.length) await m.upsert("lore", loreRecs, "Adding beats…");
      });
      navigate(`/journal/${episodeId}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const Chip = ({ x, icon }: { x: Mention; icon?: React.ReactNode }) => (
    <button
      onClick={() => toggle(key(x))}
      aria-pressed={on(x)}
      title={sentence(x.sentences[0])}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm transition-colors",
        on(x) ? "border-forest/40 bg-forest-wash text-forest-deep" : "border-line text-ink-faint line-through",
      )}
    >
      {icon}
      {x.name}
      {x.count > 1 && <span className="text-xs opacity-70">×{x.count}</span>}
    </button>
  );

  return (
    <PageFrame wide>
      <Link to="/journal" className="text-sm text-ink-faint hover:text-forest">← All episodes</Link>
      <div className="mt-2"><EditorialHeader title={`Add Episode ${nextNumber}`} /></div>
      <p className="mt-1 max-w-2xl text-ui text-ink-soft">
        {fromNotes && (
          <span className="mb-2 block rounded-lg border border-forest/30 bg-forest-wash/40 px-3 py-2 text-forest-deep">
            Sorting {fromNotes.authorName || "the note taker"}'s session notes from {new Date(fromNotes.createdAt).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })} ({wordCount(fromNotes.body).toLocaleString()} words).
            Edits here go into the episode; the original notes stay as written.
            {alreadySorted && <> Already sorted into <Link className="font-medium underline" to={`/journal/${alreadySorted.id}`}>{alreadySorted.title}</Link>.</>}
          </span>
        )}
        Paste the session's notes. The atlas finds the places, people and lore it already knows, proposes the route in the order places come up,
        and flags new names. Nothing is saved until you add the episode, and your notes are kept word for word.
      </p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. The pond at New Dark" /></Field>
            <Field label="Heading in your notes" hint="Optional, kept as written"><Input value={heading} onChange={(e) => setHeading(e.target.value)} placeholder={`Episode ${nextNumber}`} /></Field>
          </div>
          <Field label="Session notes">
            {memoriesText && !text.includes(memoriesText) && (
              <button type="button" className="mb-2 text-sm font-medium text-forest hover:underline" onClick={() => setText((t) => `${t.trimEnd()}\n\nPlayer memories:\n${memoriesText}\n`)}>
                + Add tonight's shared player memories ({tonightsSharedMemories(data.notes, data.episodes).length})
              </button>
            )}
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={22} className="font-book text-lg" placeholder="We wake in New Dark and head to the pond…" autoFocus />
          </Field>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-0 lg:self-start">
          {!deferred.trim() ? (
            <EmptyState icon={<Wand2 />} title="Suggestions appear as you paste">Places, people and lore are matched by name and known spellings.</EmptyState>
          ) : (
            <>
              {unfinished.length > 0 && (
                <section aria-labelledby="unfinished-heading">
                  <h2 id="unfinished-heading" className="eyebrow mb-1">Finish these? · {unfinished.length}</h2>
                  <p className="mb-2 text-sm text-ink-soft">These paragraphs stop mid-sentence.</p>
                  <ul className="space-y-1.5">
                    {unfinished.slice(0, 6).map((u) => (
                      <li key={u.line} className="rounded-lg border border-gold/40 bg-gold-wash/50 px-2.5 py-1.5 text-sm text-ink-soft">
                        <span className="text-ink-faint">Line {u.line}: </span>…{stripTags(u.text).slice(-90)}<span className="text-gold-ink"> ▍</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section>
                <h2 className="eyebrow mb-2">Summary</h2>
                <Textarea value={finalSummary} onChange={(e) => setSummary(e.target.value)} rows={4} />
              </section>

              <section>
                <h2 className="eyebrow mb-2">Route · {places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length} stops</h2>
                {places.length === 0 ? (
                  <p className="text-sm text-ink-faint">No known places mentioned.</p>
                ) : (
                  <ol className="space-y-1.5">
                    {places.map((p, i) => {
                      const loc = data.locations.find((l) => l.id === p.id);
                      const parent = loc?.parentLocationId ? data.locations.find((l) => l.id === loc.parentLocationId) : null;
                      return (
                        <li key={p.id}>
                          <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2", on(p) ? "border-line bg-card" : "border-transparent opacity-55")}>
                            <input type="checkbox" checked={on(p)} onChange={() => toggle(key(p))} className="mt-1 accent-[var(--color-forest)]" />
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5 font-book text-lg font-semibold"><MapPin className="size-3.5 text-forest" />{i + 1}. {p.name}</span>
                              {parent && <span className="block text-xs text-ink-faint">in {parent.name} (counts as a stop there)</span>}
                              <span className="line-clamp-2 text-sm text-ink-soft">{sentence(p.sentences[0])}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              <section>
                <h2 className="eyebrow mb-2">People</h2>
                <div className="flex flex-wrap gap-1.5">
                  {people.length ? people.map((p) => <Chip key={p.id} x={p} icon={<User className="size-3" />} />) : <span className="text-sm text-ink-faint">None recognised.</span>}
                </div>
              </section>

              {lore.length > 0 && (
                <section>
                  <h2 className="eyebrow mb-2">Lore</h2>
                  <div className="flex flex-wrap gap-1.5">{lore.map((l) => <Chip key={l.id} x={l} icon={<Sparkles className="size-3" />} />)}</div>
                </section>
              )}

              {parsed.newNames.length > 0 && (
                <section>
                  <h2 className="eyebrow mb-2">New names?</h2>
                  <ul className="space-y-1.5">
                    {parsed.newNames.slice(0, 14).map((n) => (
                      <li key={n.text} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-ui" title={sentence(n.sentences[0])}>
                          {n.text} {n.count > 1 && <span className="text-xs text-ink-faint">×{n.count}</span>}
                          {n.tagged && <span className="ml-1 rounded bg-forest-wash px-1 text-xs text-forest-deep" title="Marked with @ in the notes">@</span>}
                        </span>
                        <Select value={newAs[n.text] ?? "ignore"} onChange={(e) => setNewAs((s) => ({ ...s, [n.text]: e.target.value as "ignore" }))} className="h-8 w-[150px] text-sm">
                          <option value="ignore">Ignore</option>
                          <option value="character">New character</option>
                          <option value="place">New place</option>
                        </Select>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-labelledby="moved-heading">
                <h2 id="moved-heading" className="eyebrow mb-1">What moved · optional</h2>
                <p className="mb-2 text-sm text-ink-soft">Which threads, mysteries or factions moved this session? Picked entries show this session on the Lore board.</p>
                {lore.some((l) => on(l) && !picked.has(l.id)) && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-ink-faint">From your notes:</span>
                    {lore.filter((l) => on(l) && !picked.has(l.id)).map((l) => (
                      <button key={l.id} type="button" onClick={() => pick(l.id)} className="rounded-full border border-dashed border-line px-2 py-0.5 text-sm text-ink-soft hover:border-forest hover:text-forest">+ {l.name}</button>
                    ))}
                  </div>
                )}
                <Select aria-label="Pick a lore entry that moved" value="" onChange={(e) => pick(e.target.value)} className="w-full text-ui">
                  <option value="">Pick a lore entry…</option>
                  {LORE_GROUPS.map((g) => {
                    const opts = data.lore.filter((l) => loreGroup(l.kind) === g.key && !picked.has(l.id)).sort((x, y) => x.title.localeCompare(y.title));
                    return opts.length ? (
                      <optgroup key={g.key} label={g.title}>{opts.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>
                    ) : null;
                  })}
                </Select>
                {moves.length > 0 && (
                  <ul className="mt-2 space-y-2">
                    {moves.map((mv) => {
                      const tagOnly = effectiveMode(mv) === "tag";
                      return (
                        <li key={mv.loreId} className="rounded-lg border border-line bg-card p-2.5" data-lore-move={mv.loreId}>
                          <div className="flex items-center gap-2">
                            <Sparkles className="size-3.5 shrink-0 text-forest" />
                            <span className="min-w-0 flex-1 truncate font-book text-base font-semibold">{loreTitle(mv.loreId)}</span>
                            <button type="button" aria-label={`Remove ${loreTitle(mv.loreId)}`} onClick={() => setMoves((ms) => ms.filter((x) => x.loreId !== mv.loreId))} className="text-ink-faint hover:text-rust"><X className="size-4" /></button>
                          </div>
                          <div role="radiogroup" aria-label="How it moved" className="mt-1.5 flex gap-1.5 text-sm">
                            {(["beat", "tag"] as const).map((mode) => (
                              <button key={mode} type="button" role="radio" aria-checked={mv.mode === mode} onClick={() => setMove(mv.loreId, { mode })}
                                className={cn("rounded-full border px-2.5 py-0.5", mv.mode === mode ? "border-forest/40 bg-forest-wash text-forest-deep" : "border-line text-ink-soft")}>
                                {mode === "beat" ? "Add a beat" : "Just tag the session"}
                              </button>
                            ))}
                          </div>
                          {mv.mode === "beat" && (
                            <div className="mt-2 space-y-1.5">
                              <Textarea aria-label={`Beat for ${loreTitle(mv.loreId)}`} value={mv.text} onChange={(e) => setMove(mv.loreId, { text: e.target.value })} rows={2} placeholder="What happened to it this session?" />
                              <Select aria-label="How sure" value={mv.certainty} onChange={(e) => setMove(mv.loreId, { certainty: e.target.value as Certainty })} className="h-8 w-full text-sm">
                                {(Object.keys(CERTAINTY_LABEL) as Certainty[]).map((c) => <option key={c} value={c}>{CERTAINTY_LABEL[c]}</option>)}
                              </Select>
                            </div>
                          )}
                          {tagOnly && (
                            <p className={cn("mt-1.5 text-xs", stopCount === 0 ? "text-rust" : "text-ink-faint")}>
                              {mv.mode === "beat" ? "Nothing typed yet, so this will just tag the session. " : ""}
                              {stopCount === 0 ? "This session has no places, so there are no events to tag: write a beat instead." : `Tags this session's ${stopCount} ${stopCount === 1 ? "event" : "events"}.`}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <div className="rounded-xl border border-line bg-panel p-3 text-sm text-ink-soft">
                Adds Episode {nextNumber} with your notes, {places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length} stops,
                an event at each place (its first mention), and links to {people.filter(on).length} people and {lore.filter(on).length} lore entries.
                {moves.length > 0 && <> Moves {moves.length} lore {moves.length === 1 ? "entry" : "entries"} ({moves.filter((x) => effectiveMode(x) === "beat").length} new {moves.filter((x) => effectiveMode(x) === "beat").length === 1 ? "beat" : "beats"}).</>}
                <Badge tone="gold" className="ml-1">Player-added</Badge>
              </div>
              {error && <p className="text-sm text-rust">{error}</p>}
              <Button variant="primary" size="lg" className="w-full" disabled={busy || !text.trim() || stranded.length > 0 || !!alreadySorted} onClick={save}>
                <Check /> Add Episode {nextNumber}
              </Button>
            </>
          )}
        </aside>
      </div>
    </PageFrame>
  );
}
