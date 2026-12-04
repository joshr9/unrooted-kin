import { Check, MapPin, Sparkles, User, Wand2 } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { memoriesAsText, tonightsSharedMemories } from "@/domain/access";
import { parseNotes, suggestSummary, type Mention } from "@/domain/parseNotes";
import {
  Character as CharacterSchema,
  Episode as EpisodeSchema,
  EpisodeText as EpisodeTextSchema,
  Event as EventSchema,
  Location as LocationSchema,
  Visit as VisitSchema,
  type CampaignData,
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
  const memoriesText = memoriesAsText(tonightsSharedMemories(data.notes), {
    character: (id) => data.characters.find((c) => c.id === id)?.name,
    place: (id) => data.locations.find((l) => l.id === id)?.name,
  });
  const [text, setText] = useState(() =>
    params.get("memories") === "tonight" && memoriesText ? `\n\nPlayer memories:\n${memoriesText}\n` : "",
  );
  const [title, setTitle] = useState("");
  const [heading, setHeading] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [newAs, setNewAs] = useState<Record<string, "ignore" | "character" | "place">>({});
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
  const suggested = suggestSummary(parsed.sentences);
  const finalSummary = summary ?? suggested;
  const sentence = (i: number | undefined) => (i === undefined ? "" : (parsed.sentences[i]?.text ?? ""));

  if (!canEdit) return <PageFrame><EmptyState title="Only owners and editors can add episodes" /></PageFrame>;

  async function save() {
    setBusy(true);
    setError(null);
    try {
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
      });
      await m.group(`Added Episode ${nextNumber} “${episode.title}”`, async () => {
        await m.upsert("episodes", [episode], "Adding episode…");
        await m.upsert("episodeTexts", [EpisodeTextSchema.parse({ episodeId, sourceFile: APP_SOURCE, lineStart: 1, text })], "Saving notes…");
        if (newLocs.length) await m.upsert("locations", newLocs.map((l) => l.rec), "Adding places…");
        if (newChars.length) await m.upsert("characters", newChars.map((c) => c.rec), "Adding characters…");
        if (visits.length) await m.upsert("visits", visits, "Recording the route…");
        if (events.length) await m.upsert("events", events, "Recording events…");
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
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[13px] transition-colors",
        on(x) ? "border-forest/40 bg-forest-wash text-forest-deep" : "border-line text-ink-faint line-through",
      )}
    >
      {icon}
      {x.name}
      {x.count > 1 && <span className="text-[11px] opacity-70">×{x.count}</span>}
    </button>
  );

  return (
    <PageFrame wide>
      <Link to="/journal" className="text-[13px] text-ink-faint hover:text-forest">← All episodes</Link>
      <p className="eyebrow mt-3">Journal</p>
      <h1 className="font-serif text-[34px] leading-tight font-semibold">Add Episode {nextNumber}</h1>
      <p className="mt-1 max-w-2xl text-[14px] text-ink-soft">
        Paste the session's notes. The atlas finds the places, people and lore it already knows, proposes the route in the order places come up,
        and flags new names. Nothing is saved until you add the episode, and your notes are kept word for word.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. The pond at New Dark" /></Field>
            <Field label="Heading in your notes" hint="Optional, kept as written"><Input value={heading} onChange={(e) => setHeading(e.target.value)} placeholder={`Episode ${nextNumber}`} /></Field>
          </div>
          <Field label="Session notes">
            {memoriesText && !text.includes(memoriesText) && (
              <button type="button" className="mb-2 text-[12.5px] font-medium text-forest hover:underline" onClick={() => setText((t) => `${t.trimEnd()}\n\nPlayer memories:\n${memoriesText}\n`)}>
                + Add tonight's shared player memories ({tonightsSharedMemories(data.notes).length})
              </button>
            )}
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={22} className="font-book text-[16px]" placeholder="We wake in New Dark and head to the pond…" autoFocus />
          </Field>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-0 lg:self-start">
          {!deferred.trim() ? (
            <EmptyState icon={<Wand2 />} title="Suggestions appear as you paste">Places, people and lore are matched by name and known spellings.</EmptyState>
          ) : (
            <>
              <section>
                <h2 className="eyebrow mb-2">Summary</h2>
                <Textarea value={finalSummary} onChange={(e) => setSummary(e.target.value)} rows={4} />
              </section>

              <section>
                <h2 className="eyebrow mb-2">Route · {places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length} stops</h2>
                {places.length === 0 ? (
                  <p className="text-[13px] text-ink-faint">No known places mentioned.</p>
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
                              <span className="flex items-center gap-1.5 font-book text-[16px] font-semibold"><MapPin className="size-3.5 text-forest" />{i + 1}. {p.name}</span>
                              {parent && <span className="block text-[11.5px] text-ink-faint">in {parent.name} (counts as a stop there)</span>}
                              <span className="line-clamp-2 text-[12.5px] text-ink-soft">{sentence(p.sentences[0])}</span>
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
                  {people.length ? people.map((p) => <Chip key={p.id} x={p} icon={<User className="size-3" />} />) : <span className="text-[13px] text-ink-faint">None recognised.</span>}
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
                        <span className="min-w-0 flex-1 truncate text-[14px]" title={sentence(n.sentences[0])}>
                          {n.text} {n.count > 1 && <span className="text-[11px] text-ink-faint">×{n.count}</span>}
                        </span>
                        <Select value={newAs[n.text] ?? "ignore"} onChange={(e) => setNewAs((s) => ({ ...s, [n.text]: e.target.value as "ignore" }))} className="h-8 w-[150px] text-[13px]">
                          <option value="ignore">Ignore</option>
                          <option value="character">New character</option>
                          <option value="place">New place</option>
                        </Select>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="rounded-xl border border-line bg-panel p-3 text-[12.5px] text-ink-soft">
                Adds Episode {nextNumber} with your notes, {places.filter(on).length + Object.values(newAs).filter((v) => v === "place").length} stops,
                an event at each place (its first mention), and links to {people.filter(on).length} people and {lore.filter(on).length} lore entries.
                <Badge tone="gold" className="ml-1">Player-added</Badge>
              </div>
              {error && <p className="text-[13px] text-rust">{error}</p>}
              <Button variant="primary" size="lg" className="w-full" disabled={busy || !text.trim()} onClick={save}>
                <Check /> Add Episode {nextNumber}
              </Button>
            </>
          )}
        </aside>
      </div>
    </PageFrame>
  );
}
