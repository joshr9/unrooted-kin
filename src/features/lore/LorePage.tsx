import { AlertTriangle, MapPin, Pencil, Plus, Search } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { CertaintyBadge, CharacterAvatar, EpisodeTag, SourceLink, UserNoteMark } from "@/components/campaign";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { Lore as LoreSchema, LoreKind, type Certainty, type Lore } from "@/domain/schema";
import { indexEpisodes } from "@/domain/timeline";
import { matches, uniqueId } from "@/lib/utils";
import { ThreadStrip } from "@/components/ThreadStrip";
import { FactDialog } from "../characters/CharactersPage";
import { MemoryDialog } from "../location/editors";
import { PageFrame } from "../journal/JournalPage";

const KIND_LABEL: Record<Lore["kind"], string> = {
  thread: "Story threads",
  mystery: "Mysteries",
  faction: "Factions",
  artifact: "Artifacts",
  discovery: "Discoveries",
  deity: "Gods & powers",
  "place-lore": "Places",
};
const ORDER: Lore["kind"][] = ["thread", "mystery", "faction", "artifact", "discovery", "deity", "place-lore"];

export function LoreListPage() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const list = data.lore.filter((l) => matches(q, l.title, ...l.aliases, l.summary));

  return (
    <PageFrame wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Lore</p>
          <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">Threads, mysteries & factions</h1>
          <p className="mt-1 max-w-2xl text-[14px] text-ink-soft">
            Every beat is marked <CertaintyBadge certainty="fact" /> <CertaintyBadge certainty="rumor" /> <CertaintyBadge certainty="theory" /> or <CertaintyBadge certainty="vision" /> — nightmares and guesses are never treated as facts.
          </p>
        </div>
        {canEdit && <Button variant="primary" onClick={() => setCreating(true)}><Plus /> New entry</Button>}
      </div>
      <label className="mt-4 flex max-w-sm items-center gap-2">
        <Search className="size-4 text-ink-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lore…" aria-label="Search lore" />
      </label>
      {ORDER.map((k) => {
        const items = list.filter((l) => l.kind === k);
        if (!items.length) return null;
        return (
          <section key={k} className="mt-7">
            <h2 className="eyebrow mb-3">{KIND_LABEL[k]} · {items.length}</h2>
            <ul className={k === "thread" ? "grid gap-3 md:grid-cols-2" : "grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3"}>
              {items.map((l) => (
                <li key={l.id}>
                  <Link to={`/lore/${l.id}`} className="block h-full rounded-xl border border-line bg-panel p-4 hover:border-line-strong">
                    <span className="flex items-center gap-1.5">
                      <span className="font-book text-[19px] font-semibold">{l.title}</span>
                      {l.identityFlag && <AlertTriangle className="size-3.5 text-gold" aria-label="Open question" />}
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-soft">{l.summary}</span>
                    {l.facts.length > 0 && (
                      <>
                        {l.kind === "thread" && <ThreadStrip beats={l.facts} episodes={data.episodes} compact className="mt-3" />}
                        <span className="mt-1.5 block text-[12px] text-ink-faint">{l.facts.length} beats</span>
                      </>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {list.length === 0 && <EmptyState title="Nothing matches" className="mt-6" />}
      {creating && <LoreEditor open onOpenChange={setCreating} />}
    </PageFrame>
  );
}

export function LorePage() {
  const { loreId } = useParams();
  const data = useCampaign();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const [editing, setEditing] = useState(false);
  const [beatOpen, setBeatOpen] = useState(false);
  const [memory, setMemory] = useState(false);
  const [show, setShow] = useState<"all" | Certainty>("all");
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const l = data.lore.find((x) => x.id === loreId);
  if (!l) return <PageFrame><EmptyState title="Lore entry not found" /></PageFrame>;

  const ord = (id: string | null) => (id ? (index.get(id) ?? 0) : Infinity);
  const beats = [...l.facts].filter((f) => show === "all" || f.certainty === show).sort((a, b) => ord(a.episodeId) - ord(b.episodeId));
  const events = data.events.filter((e) => e.loreIds.includes(l.id)).sort((a, b) => ord(a.episodeId) - ord(b.episodeId));
  const chars = data.characters.filter((c) => l.characterIds.includes(c.id) || c.affiliations.includes(l.id));
  const locIds = new Set([...l.locationIds, ...l.facts.map((f) => f.locationId).filter(Boolean) as string[], ...events.map((e) => e.locationId).filter(Boolean) as string[]]);
  const places = data.locations.filter((x) => locIds.has(x.id));
  const related = data.lore.filter((x) => l.relatedLoreIds.includes(x.id) || x.relatedLoreIds.includes(l.id));
  const notes = data.notes.filter((n) => n.loreId === l.id);
  const episode = (id: string | null) => data.episodes.find((e) => e.id === id);
  const counts = l.facts.reduce<Record<string, number>>((acc, f) => ({ ...acc, [f.certainty]: (acc[f.certainty] ?? 0) + 1 }), {});

  return (
    <PageFrame wide>
      <Link to="/lore" className="text-[13px] text-ink-faint hover:text-forest">← All lore</Link>
      <p className="eyebrow mt-4">{KIND_LABEL[l.kind]}</p>
      <h1 className="font-serif text-[34px] leading-tight font-semibold">{l.title}</h1>
      {l.aliases.length > 0 && <p className="text-[14px] text-ink-soft italic">Also: {l.aliases.join(" · ")}</p>}
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{l.summary}</p>
      {l.identityFlag && (
        <p className="mt-3 flex max-w-2xl items-start gap-2 rounded-lg bg-gold-wash/80 px-3 py-2 text-[13px] text-gold-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {l.identityFlag}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        {canEdit && <Button size="sm" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
        {canEdit && <Button size="sm" variant="subtle" onClick={() => setMemory(true)}><Plus /> Add a memory</Button>}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-8">
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-[26px] font-semibold">{l.kind === "thread" ? "Following the thread" : "What we've learned"}</h2>
              <div className="flex items-center gap-2">
                {l.facts.length > 0 && (
                  <Select value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="h-8 w-auto text-[13px]" aria-label="Filter by certainty">
                    <option value="all">All beats ({l.facts.length})</option>
                    {(["fact", "rumor", "theory", "vision"] as const).map((c) => counts[c] ? <option key={c} value={c}>{c} ({counts[c]})</option> : null)}
                  </Select>
                )}
                {canEdit && <button className="text-[12.5px] font-medium text-forest" onClick={() => setBeatOpen(true)}>+ Add beat</button>}
              </div>
            </div>
            {l.facts.length > 1 && (
                <div className="mb-5 rounded-xl border border-line bg-panel px-4 pt-4 pb-2">
                  <ThreadStrip
                    beats={l.facts}
                    episodes={data.episodes}
                    onPick={(id) => document.getElementById(`beat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                  />
                </div>
              )}
            {beats.length === 0 ? (
              <p className="text-[13.5px] text-ink-faint">No beats recorded{show !== "all" ? " of this kind" : ""}.</p>
            ) : (
              <ol className="space-y-3 border-l border-line pl-5">
                {beats.map((b) => {
                  const where = data.locations.find((x) => x.id === b.locationId);
                  return (
                    <li key={b.id} id={`beat-${b.id}`} className="relative scroll-mt-24">
                      <span className={`absolute top-1.5 -left-[26px] size-3 rounded-full border-2 border-panel ${b.certainty === "vision" ? "bg-plum" : b.certainty === "fact" ? "bg-forest" : b.certainty === "rumor" ? "bg-gold" : "bg-sky"}`} />
                      <div className="flex flex-wrap items-center gap-2">
                        <EpisodeTag episode={episode(b.episodeId)} />
                        <CertaintyBadge certainty={b.certainty} />
                        {where && (
                          <Link to={`/?loc=${where.id}`} className="inline-flex items-center gap-1 text-[12px] text-ink-faint hover:text-forest"><MapPin className="size-3" />{where.name}</Link>
                        )}
                      </div>
                      <p className={`mt-0.5 text-[14.5px] ${b.certainty === "vision" ? "text-ink-soft italic" : ""}`}>{b.text}</p>
                      <SourceLink source={b.sourceRefs[0]} />
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
          {events.length > 0 && (
            <section>
              <h2 className="mb-3 font-serif text-[26px] font-semibold">Related events</h2>
              <ul className="space-y-2">
                {events.map((e) => (
                  <li key={e.id} className="rounded-xl border border-line bg-panel p-3">
                    <EpisodeTag episode={episode(e.episodeId)} />
                    <p className="font-book text-[17px] font-semibold">{e.title}</p>
                    <p className="text-[13px] text-ink-soft">{e.summary}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {notes.length > 0 && (
            <section>
              <h2 className="mb-3 font-serif text-[26px] font-semibold">Memories</h2>
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-xl border border-gold/40 bg-gold-wash/40 p-3 text-[13.5px]">
                    <UserNoteMark private={n.private} /> <span className="text-[12px] text-ink-faint">{n.authorName}</span>
                    <p className="mt-1 font-hand text-[20px] leading-snug whitespace-pre-wrap">{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="space-y-6">
          {chars.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">People</h3>
              <ul className="space-y-1.5">
                {chars.map((c) => (
                  <li key={c.id}><Link to={`/characters/${c.id}`} className="flex items-center gap-2 text-[13.5px] hover:text-forest"><CharacterAvatar character={c} size={26} />{c.name}</Link></li>
                ))}
              </ul>
            </section>
          )}
          {places.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Places</h3>
              <ul className="space-y-1">{places.map((p) => <li key={p.id}><Link to={`/?loc=${p.id}`} className="font-book text-[17px] font-semibold hover:text-forest">{p.name}</Link></li>)}</ul>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Connected</h3>
              <div className="flex flex-wrap gap-1.5">{related.map((r) => <Link key={r.id} to={`/lore/${r.id}`}><Badge tone="gold">{r.title}</Badge></Link>)}</div>
            </section>
          )}
        </aside>
      </div>
      {editing && <LoreEditor open onOpenChange={setEditing} entry={l} />}
      {memory && <MemoryDialog open onOpenChange={setMemory} target={{ loreId: l.id, label: l.title }} />}
      {beatOpen && <FactDialog open onOpenChange={setBeatOpen} onSave={(f) => m.upsert("lore", [LoreSchema.parse({ ...l, facts: [...l.facts, f], editedByUser: l.origin === "source" || l.editedByUser })], "Adding beat…")} />}
    </PageFrame>
  );
}

function LoreEditor({ open, onOpenChange, entry }: { open: boolean; onOpenChange: (o: boolean) => void; entry?: Lore }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<Lore["kind"]>(entry?.kind ?? "mystery");
  const [summary, setSummary] = useState(entry?.summary ?? "");
  const [aliases, setAliases] = useState(entry?.aliases.join(", ") ?? "");
  const [chars, setChars] = useState<string[]>(entry?.characterIds ?? []);
  const [places, setPlaces] = useState<string[]>(entry?.locationIds ?? []);
  const [related, setRelated] = useState<string[]>(entry?.relatedLoreIds ?? []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = entry?.id ?? uniqueId(title, new Set(data.lore.map((x) => x.id)));
    await m.upsert("lore", [LoreSchema.parse({
      ...(entry ?? { origin: "user" }), id, title: title.trim(), kind, summary,
      aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean),
      characterIds: chars, locationIds: places, relatedLoreIds: related,
      editedByUser: entry ? entry.origin === "source" || entry.editedByUser : false,
    })], "Saving lore…");
    onOpenChange(false);
    if (!entry) navigate(`/lore/${id}`);
  }
  const multi = (value: string[], set: (v: string[]) => void, opts: { id: string; label: string }[]) => (
    <select multiple value={value} onChange={(e) => set([...e.target.selectedOptions].map((o) => o.value))} className="h-24 w-full rounded-lg border border-line bg-card p-1 text-sm">
      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={entry ? `Edit ${entry.title}` : "New lore entry"}>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_170px] gap-3">
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></Field>
            <Field label="Kind"><Select value={kind} onChange={(e) => setKind(e.target.value as Lore["kind"])}>{LoreKind.options.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>
          </div>
          <Field label="Summary"><Textarea value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
          <Field label="Other names" hint="Comma-separated"><Input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="People">{multi(chars, setChars, [...data.characters].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })))}</Field>
            <Field label="Places">{multi(places, setPlaces, [...data.locations].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })))}</Field>
            <Field label="Connected">{multi(related, setRelated, data.lore.filter((x) => x.id !== entry?.id).map((c) => ({ id: c.id, label: c.title })))}</Field>
          </div>
          <div className="flex justify-between gap-2">
            {entry ? <Button variant="ghost" size="sm" onClick={async () => { await m.remove("lore", [entry.id]); onOpenChange(false); navigate("/lore"); }}>Delete</Button> : <span />}
            <div className="flex gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!title.trim()}>Save</Button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
