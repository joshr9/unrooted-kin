import { Check, Feather, MapPin, Sparkles, User, Wand2, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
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
import { draftMoment, parseNotes, suggestSummary, type Mention } from "@/domain/parseNotes";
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
import { requestDraft } from "./draftRecap";
import type { Draft, DraftMoment } from "@/server/recapDraft";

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

/** How Claude's sort names a new person or place before it has an id (NEW in src/server/recapDraft.ts). */
const NEW = "new:";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function AddEpisodePage() {
  const data = useCampaign();
  const { canEdit, mode, campaignId } = useSession();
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
  // Claude's sort: its route, people and moments count only while the notes they cite are unchanged.
  const [sorted, setSorted] = useState<{ forText: string; route: Draft["route"]; people: string[]; moments: DraftMoment[] } | null>(null);
  const [sorting, setSorting] = useState(false);
  const [sortError, setSortError] = useState<string | null>(null);
  const autoSorted = useRef(false);
  // The server has no Anthropic key yet: sort with the code alone and don't mention Claude.
  const [claudeOff, setClaudeOff] = useState(false);

  const deferred = useDeferredValue(text);
  const parsed = useMemo(() => parseNotes(deferred, data), [deferred, data]);
  const places = parsed.mentions.filter((x) => x.kind === "location");
  const people = parsed.mentions.filter((x) => x.kind === "character");
  const lore = parsed.mentions.filter((x) => x.kind === "lore");
  const key = (x: Mention) => `${x.kind}:${x.id}`;
  // Mentions start ticked, except ambiguous ones ("Grace" could just be grace): those start off.
  const on = (x: Mention) => (x.ambiguous ? off.has(key(x)) : !off.has(key(x)));
  const toggle = (k: string) => setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const suggested = stripTags(suggestSummary(parsed.sentences, parsed.mentions, parsed.newNames));
  const unfinished = useMemo(() => unfinishedParagraphs(deferred), [deferred]);
  const finalSummary = summary ?? suggested;
  // "@" marks only help the matching; nothing saved keeps them.
  const sentence = (i: number | undefined) => (i === undefined ? "" : stripTags(parsed.sentences[i]?.text ?? ""));
  const stopCount = places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length;
  const picked = new Set(moves.map((x) => x.loreId));
  const pick = (loreId: string) => { if (loreId && !picked.has(loreId)) setMoves((ms) => [...ms, { loreId, mode: "tag", text: "", certainty: "fact" }]); };
  const setMove = (loreId: string, patch: Partial<LoreMove>) => setMoves((ms) => ms.map((x) => (x.loreId === loreId ? { ...x, ...patch } : x)));
  const stranded = stopCount === 0 ? moves.filter((x) => effectiveMode(x) === "tag") : [];

  const canSort = mode === "supabase" && !!campaignId && !claudeOff;
  /** Claude's route minus stops unticked since (new places only while still marked as places). */
  const routeStops = (sorted?.route ?? []).filter((r) => {
    if (r.placeId.startsWith(NEW)) return newAs[r.placeId.slice(NEW.length)] === "place" || Object.entries(newAs).some(([n, v]) => v === "place" && n.toLowerCase() === r.placeId.slice(NEW.length).toLowerCase());
    const m = places.find((p) => p.id === r.placeId);
    return !m || on(m);
  });
  const sortedFresh = sorted && sorted.forText === text ? sorted : null;
  const placeLabel = (id: string) => (id.startsWith(NEW) ? id.slice(NEW.length) : (data.locations.find((l) => l.id === id)?.name ?? id));

  /** Claude reads the notes and fills in everything below; the controls stay for checking it. */
  async function sortWithClaude() {
    if (!campaignId || !text.trim()) return;
    setSorting(true);
    setSortError(null);
    const forText = text;
    const p = parseNotes(forText, data);
    const res = await requestDraft({
      campaignId,
      sentences: p.sentences.map((x) => (x.highlight ? "★ " : "") + stripTags(x.text)),
      places: data.locations.map((l) => ({ id: l.id, name: l.name, aliases: l.aliases })),
      people: data.characters.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases })),
      lore: data.lore.map((l) => ({ id: l.id, name: l.title, aliases: l.aliases })),
      candidates: p.newNames.map((n) => n.text),
    });
    setSorting(false);
    if ("error" in res) return res.code === "not-configured" ? setClaudeOff(true) : setSortError(res.error);
    const d = res.draft;
    if (!title.trim()) setTitle(d.title);
    setSummary(d.recap);
    // Places on the route and people who were there start ticked; the rest start off.
    const wanted = new Set([
      ...d.route.map((r) => `location:${r.placeId}`),
      ...[...d.people, ...d.moments.flatMap((m) => m.characterIds)].map((id) => `character:${id}`),
    ]);
    setOff((prev) => {
      const next = new Set([...prev].filter((k) => k.startsWith("lore:")));
      for (const m of p.mentions) {
        if (m.kind === "lore") continue;
        const k = `${m.kind}:${m.id}`;
        if (wanted.has(k) === m.ambiguous) next.add(k);
      }
      return next;
    });
    setNewAs(Object.fromEntries(p.newNames.map((n) => [n.text, d.newNames.find((x) => x.name.toLowerCase() === n.text.toLowerCase())?.kind ?? "ignore"])));
    setMoves(d.lore.map((l) => ({ loreId: l.loreId, mode: l.beat ? "beat" : "tag", text: l.beat, certainty: "fact" })));
    setSorted({ forText, route: d.route, people: d.people, moments: d.moments });
  }

  // Opening a night's notes to sort them starts Claude straight away.
  useEffect(() => {
    if (autoSorted.current || !canSort || !fromNotes || alreadySorted || !text.trim()) return;
    autoSorted.current = true;
    void sortWithClaude();
  });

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

      // New names have ids only now; Claude's sort refers to them as "new:Name".
      const resolve = (id: string) => {
        if (!id.startsWith(NEW)) return id;
        const name = id.slice(NEW.length).toLowerCase();
        return newLocs.find((l) => l.n.text.toLowerCase() === name)?.rec.id ?? newChars.find((c) => c.n.text.toLowerCase() === name)?.rec.id ?? null;
      };

      // Stops: Claude's route in the order the party travelled it (places it left out, or that were
      // unticked, aren't stops), else every ticked place in order of first mention. Places inside a
      // city count as a stop at the city.
      type Stop = { locationId: string; sentences: number[]; first: number };
      const stopsAt: Stop[] = sortedFresh
        ? sortedFresh.route.flatMap((r, i) => {
            const id = resolve(r.placeId);
            const mention = places.find((p) => p.id === id);
            const known = data.locations.some((l) => l.id === id);
            if (!id || (mention && !on(mention)) || (!known && !newLocs.some((l) => l.rec.id === id))) return [];
            return [{ locationId: id, sentences: r.sentence !== null ? [r.sentence] : (mention?.sentences ?? []), first: i }];
          })
        : [
            ...places.filter(on).map((p) => ({ locationId: p.id, sentences: p.sentences, first: p.first })),
            ...newLocs.map((l) => ({ locationId: l.rec.id, sentences: l.n.sentences, first: parsed.sentences[l.n.sentences[0] ?? 0]?.start ?? 0 })),
          ].sort((a, b) => a.first - b.first);
      const visits: ReturnType<typeof VisitSchema.parse>[] = [];
      for (const s of stopsAt) {
        const top = data.locations.some((l) => l.id === s.locationId) ? topAncestor(data, s.locationId) : s.locationId;
        if (visits[visits.length - 1]?.locationId === top) continue;
        visits.push(VisitSchema.parse({ id: `visit-${episodeId}-${visits.length + 1}`, origin: "user", locationId: top, episodeId, sequence: visits.length + 1, sourceRefs: [ref(s.sentences[0])] }));
      }
      const placeName = (id: string) => data.locations.find((l) => l.id === id)?.name ?? newLocs.find((l) => l.rec.id === id)?.rec.name ?? id;
      const personName = (id: string) => data.characters.find((c) => c.id === id)?.name ?? newChars.find((c) => c.rec.id === id)?.rec.name ?? id;
      // Who was there: everyone ticked, plus anyone Claude matched by a spelling the atlas didn't know.
      const unticked = new Set(people.filter((p) => !on(p)).map((p) => p.id));
      const matched = (sortedFresh?.people ?? []).filter((id) => data.characters.some((c) => c.id === id) && !unticked.has(id));
      const personIds = new Set([...peopleOn.map((p) => p.id), ...newChars.map((c) => c.rec.id), ...matched]);
      // Claude's moments, when sorted from these exact notes; ids that are no longer ticked drop out.
      const placeIds = new Set([...stopsAt.map((s) => s.locationId), ...data.locations.filter((l) => !unticked.has(l.id)).map((l) => l.id)]);
      const drafted = sortedFresh?.moments.map((d, i) => {
        const locationId = d.placeId ? resolve(d.placeId) : null;
        return EventSchema.parse({
          id: `evt-${episodeId}-${i + 1}`,
          origin: "user",
          episodeId,
          locationId: locationId && placeIds.has(locationId) ? locationId : null,
          sequence: i + 1,
          kind: d.kind,
          title: d.title,
          summary: d.summary,
          characterIds: d.characterIds.map(resolve).filter((id): id is string => !!id && personIds.has(id)),
          loreIds: inSentences(d.sentences).loreIds,
          sourceRefs: [ref(d.sentences[0])],
        });
      });
      const events = drafted ?? stopsAt.map((s, i) => {
        // The body skips what the recap already says, so pick from all of the place's sentences.
        const body = s.sentences.filter((x) => !finalSummary.includes(sentence(x).trim())).slice(0, 2);
        const idxs = body.length ? body : s.sentences.slice(0, 1);
        const tags = inSentences(idxs);
        const moment = draftMoment(placeName(s.locationId), tags.characterIds.map(personName), body.map(sentence), finalSummary);
        return EventSchema.parse({
          id: `evt-${episodeId}-${i + 1}`,
          origin: "user",
          episodeId,
          locationId: s.locationId,
          sequence: i + 1,
          title: clip(moment.title, 90),
          summary: moment.summary,
          ...tags,
          sourceRefs: [ref(idxs[0])],
        });
      });

      // Everyone ticked appears on the episode, even if they weren't in a place's sentences.
      if (events[0]) {
        const placed = new Set(events.flatMap((e) => e.characterIds));
        const rest = [...personIds].filter((id) => !placed.has(id));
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
        and flags new names. Start a line with <kbd className="rounded border border-line px-1 font-sans text-sm">!</kbd> to make sure it goes in the recap. Nothing is saved until you add the episode, and your notes are kept word for word.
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

              {canSort && (
                <section aria-live="polite" className={cn("rounded-xl border p-3", sortError ? "border-rust/40 bg-rust-wash/40" : "border-forest/30 bg-forest-wash/40")}>
                  <div className="flex items-center gap-2">
                    <Feather className={cn("size-4 shrink-0 text-forest", sorting && "animate-pulse")} aria-hidden />
                    <p className="flex-1 text-ui text-ink">
                      {sorting
                        ? "Claude is reading the notes…"
                        : sortError
                          ? sortError
                          : sortedFresh
                            ? "Sorted by Claude. Check it over, then add the episode."
                            : sorted
                              ? "The notes changed since Claude sorted them."
                              : "Claude can sort these notes: recap, route, people, new names and lore."}
                    </p>
                    {!sorting && (
                      <Button type="button" size="sm" variant={sortedFresh ? "ghost" : "secondary"} onClick={sortWithClaude}>
                        {sorted || sortError ? "Sort again" : "Sort with Claude"}
                      </Button>
                    )}
                  </div>
                  {sorting && <p className="mt-1 pl-6 text-sm text-ink-soft">Usually under a minute. You can keep editing the notes; sort again after.</p>}
                </section>
              )}

              <section>
                <h2 className="eyebrow mb-1">Recap</h2>
                <p className="mb-2 text-sm text-ink-soft">The episode summary: shown in the journal, on the home page and in the Discord post.</p>
                <Textarea value={finalSummary} onChange={(e) => setSummary(e.target.value)} rows={sortedFresh ? 6 : 4} disabled={sorting} />
              </section>

              {sorted && sorted.moments.length > 0 && (
                <section aria-labelledby="moments-heading">
                  <h2 id="moments-heading" className="eyebrow mb-1">Key moments</h2>
                  {!sortedFresh && <p className="mb-2 text-sm text-rust">These match the notes before your edits. Sort again, or the atlas builds the moments from the route.</p>}
                  <ol className={cn("space-y-2", !sortedFresh && "opacity-50")}>
                    {sorted.moments.map((d, i) => (
                      <li key={i} className="rounded-lg border border-line bg-card px-3 py-2">
                        <p className="font-ledger text-xs tracking-wider text-ink-faint">
                          {d.kind}
                          {d.placeId && <> · {placeLabel(d.placeId)}</>}
                        </p>
                        <p className="text-ui font-medium">{d.title}</p>
                        {d.summary && <p className="text-sm text-ink-soft">{d.summary}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              <section>
                <h2 className="eyebrow mb-2">Route · {sortedFresh ? routeStops.length : places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length} stops</h2>
                {sortedFresh ? (
                  <>
                    <ol className="space-y-1.5">
                      {routeStops.map((r, i) => (
                        <li key={`${r.placeId}-${i}`} className="flex items-start gap-2 rounded-lg border border-line bg-card p-2">
                          <MapPin className="mt-1.5 size-3.5 shrink-0 text-forest" />
                          <span className="min-w-0">
                            <span className="block font-book text-lg font-semibold">
                              {i + 1}. {placeLabel(r.placeId)}
                              {r.placeId.startsWith(NEW) && <span className="ml-1.5 font-sans text-xs font-normal text-ink-faint">new place</span>}
                              {i === routeStops.length - 1 && <span className="ml-1.5 font-sans text-xs font-normal text-forest">where the party ended</span>}
                            </span>
                            {r.sentence !== null && <span className="line-clamp-2 text-sm text-ink-soft">{sentence(r.sentence)}</span>}
                          </span>
                          {places.some((p) => p.id === r.placeId) && (
                            <button type="button" aria-label={`Not a stop: ${placeLabel(r.placeId)}`} onClick={() => toggle(`location:${r.placeId}`)} className="ml-auto text-ink-faint hover:text-rust"><X className="size-4" /></button>
                          )}
                        </li>
                      ))}
                    </ol>
                    {places.some((p) => !routeStops.some((r) => r.placeId === p.id)) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-ink-faint">Mentioned, not visited:</span>
                        {places.filter((p) => !routeStops.some((r) => r.placeId === p.id)).map((p) => (
                          <button key={p.id} type="button" onClick={() => {
                            toggle(key(p));
                            setSorted((s0) => s0 && { ...s0, route: [...s0.route, { placeId: p.id, sentence: p.sentences[0] ?? null }] });
                          }} className="rounded-full border border-dashed border-line px-2 py-0.5 text-sm text-ink-soft hover:border-forest hover:text-forest">+ {p.name}</button>
                        ))}
                      </div>
                    )}
                  </>
                ) : places.length === 0 ? (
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
