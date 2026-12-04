import { AlertTriangle, ImagePlus, Pencil, Plus, Search } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useCampaign, useCampaignMutations, useUpload } from "@/app/data";
import { useSession } from "@/app/session";
import { CertaintyBadge, CharacterAvatar, EpisodeTag, SourceLink, UserNoteMark } from "@/components/campaign";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { Character as CharacterSchema, type Character, type Fact } from "@/domain/schema";
import { indexEpisodes } from "@/domain/timeline";
import { matches, uniqueId } from "@/lib/utils";
import { EpisodeSelect, MemoryDialog } from "../location/editors";
import { PageFrame } from "../journal/JournalPage";
import { epName } from "@/domain/labels";

const KIND_LABEL: Record<Character["kind"], string> = { party: "The Kin", npc: "People", deity: "Gods & powers", creature: "Creatures & companions" };

export function CharactersPage() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | Character["kind"]>("all");
  const [creating, setCreating] = useState(false);
  const appearances = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.events) for (const c of e.characterIds) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  }, [data.events]);
  const list = data.characters
    .filter((c) => (kind === "all" || c.kind === kind) && matches(q, c.name, ...c.aliases, c.description))
    .sort((a, b) => (appearances.get(b.id) ?? 0) - (appearances.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  const groups = (["party", "npc", "deity", "creature"] as const).map((k) => [k, list.filter((c) => c.kind === k)] as const).filter(([, l]) => l.length);

  return (
    <PageFrame wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Characters</p>
          <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">Who we've met</h1>
        </div>
        {canEdit && <Button variant="primary" onClick={() => setCreating(true)}><Plus /> New character</Button>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <label className="flex min-w-[240px] flex-1 items-center gap-2 sm:max-w-sm">
          <Search className="size-4 text-ink-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, alias or description…" aria-label="Search characters" />
        </label>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="w-auto">
          <option value="all">Everyone</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      {groups.length === 0 && <EmptyState title="No one matches" className="mt-6" />}
      {groups.map(([k, chars]) => (
        <section key={k} className="mt-7">
          <h2 className="eyebrow mb-3">{KIND_LABEL[k]} · {chars.length}</h2>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {chars.map((c) => (
              <li key={c.id}>
                <Link to={`/characters/${c.id}`} className="flex h-full gap-3 rounded-xl border border-line bg-panel p-3.5 hover:border-line-strong">
                  <CharacterAvatar character={c} size={44} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-book text-[18px] font-semibold">{c.name}</span>
                      {c.identityFlag && <AlertTriangle className="size-3.5 shrink-0 text-gold" aria-label="Identity uncertain" />}
                    </span>
                    {c.aliases.length > 0 && <span className="block truncate text-[12px] text-ink-faint italic">also {c.aliases.join(", ")}</span>}
                    <span className="mt-0.5 line-clamp-2 text-[13px] text-ink-soft">{c.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {creating && <CharacterEditor open onOpenChange={setCreating} />}
    </PageFrame>
  );
}

export function CharacterPage() {
  const { characterId } = useParams();
  const data = useCampaign();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const upload = useUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [memory, setMemory] = useState(false);
  const [factOpen, setFactOpen] = useState(false);
  const c = data.characters.find((x) => x.id === characterId);
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  if (!c) return <PageFrame><EmptyState title="Character not found" /></PageFrame>;

  const ord = (id: string | null) => (id ? (index.get(id) ?? 0) : Infinity);
  const encounters = data.events.filter((e) => e.characterIds.includes(c.id)).sort((a, b) => ord(a.episodeId) - ord(b.episodeId) || a.sequence - b.sequence);
  const facts = [...c.facts].sort((a, b) => ord(a.episodeId) - ord(b.episodeId));
  const places = [...new Map(encounters.filter((e) => e.locationId).map((e) => [e.locationId!, data.locations.find((l) => l.id === e.locationId)])).values()].filter(Boolean);
  const loreIds = new Set([...c.affiliations, ...encounters.flatMap((e) => e.loreIds)]);
  for (const l of data.lore) if (l.characterIds.includes(c.id)) loreIds.add(l.id);
  const lore = data.lore.filter((l) => loreIds.has(l.id));
  const notes = data.notes.filter((n) => n.characterId === c.id);
  const episode = (id: string | null) => data.episodes.find((e) => e.id === id);
  const char = (id: string) => data.characters.find((x) => x.id === id);

  async function setPortrait(file: File) {
    const path = await upload.mutateAsync({ kind: "portraits", file });
    await m.upsert("characters", [CharacterSchema.parse({ ...c, portraitPath: path, editedByUser: c!.origin === "source" || c!.editedByUser })], "Saving portrait…");
  }

  return (
    <PageFrame wide>
      <Link to="/characters" className="text-[13px] text-ink-faint hover:text-forest">← All characters</Link>
      <div className="mt-4 flex flex-wrap items-start gap-5">
        <div className="relative">
          <CharacterAvatar character={c} size={96} />
          {canEdit && (
            <>
              <button onClick={() => fileRef.current?.click()} className="absolute -right-1 -bottom-1 rounded-full border border-line bg-panel p-1.5 text-ink-soft shadow-soft hover:text-forest" aria-label="Upload portrait" title="Upload portrait">
                <ImagePlus className="size-4" />
              </button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && setPortrait(e.target.files[0])} />
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{KIND_LABEL[c.kind]}</p>
          <h1 className="font-serif text-[34px] leading-tight font-semibold">{c.name}</h1>
          {c.aliases.length > 0 && <p className="text-[14px] text-ink-soft italic">Also: {c.aliases.join(" · ")}</p>}
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{c.description}</p>
          {c.identityFlag && (
            <p className="mt-3 flex max-w-2xl items-start gap-2 rounded-lg bg-gold-wash/80 px-3 py-2 text-[13px] text-gold-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> <span><strong>Uncertain identity.</strong> {c.identityFlag}</span>
            </p>
          )}
          <div className="mt-3 flex gap-2">
            {canEdit && <Button size="sm" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
            {canEdit && <Button size="sm" variant="subtle" onClick={() => setMemory(true)}><Plus /> Add a memory</Button>}
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-8">
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-serif text-[26px] font-semibold">What we know, over time</h2>
              {canEdit && <button className="text-[12.5px] font-medium text-forest" onClick={() => setFactOpen(true)}>+ Add fact</button>}
            </div>
            {facts.length === 0 ? (
              <p className="text-[13.5px] text-ink-faint">No dated facts yet — see encounters below.</p>
            ) : (
              <ol className="space-y-2 border-l border-line pl-4">
                {facts.map((f) => (
                  <li key={f.id} className="relative">
                    <span className="absolute top-2 -left-[21px] size-2.5 rounded-full bg-forest" />
                    <EpisodeTag episode={episode(f.episodeId)} />
                    <p className="text-[14px]">{f.text} {f.certainty !== "fact" && <CertaintyBadge certainty={f.certainty} />}</p>
                    <SourceLink source={f.sourceRefs[0]} />
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section>
            <h2 className="mb-3 font-serif text-[26px] font-semibold">Encounters</h2>
            {encounters.length === 0 ? (
              <p className="text-[13.5px] text-ink-faint">No events record this character yet.</p>
            ) : (
              <ol className="space-y-2">
                {encounters.map((e) => (
                  <li key={e.id} className="rounded-xl border border-line bg-panel p-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <EpisodeTag episode={episode(e.episodeId)} />
                      {e.locationId && (
                        <Link to={`/?loc=${e.locationId}`} className="text-[12.5px] text-ink-faint hover:text-forest">
                          {data.locations.find((l) => l.id === e.locationId)?.name}
                        </Link>
                      )}
                    </div>
                    <p className="font-book text-[18px] font-semibold">{e.title}</p>
                    <p className="text-[13.5px] text-ink-soft">{e.summary}</p>
                    <SourceLink source={e.sourceRefs[0]} />
                  </li>
                ))}
              </ol>
            )}
          </section>

          {(notes.length > 0 || c.notes) && (
            <section>
              <h2 className="mb-3 font-serif text-[26px] font-semibold">Notes</h2>
              {c.notes && <p className="mb-3 text-[14px] text-ink-soft">{c.notes}</p>}
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-xl border border-gold/40 bg-gold-wash/40 p-3 text-[13.5px]">
                    <UserNoteMark private={n.private} /> <span className="text-[12px] text-ink-faint">{n.authorName} · {n.episodeId ? epName(episode(n.episodeId)) : "no episode"}</span>
                    <p className="mt-1 font-hand text-[20px] leading-snug whitespace-pre-wrap">{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          {c.relationships.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Relationships</h3>
              <ul className="space-y-1.5">
                {c.relationships.map((r) => {
                  const other = char(r.characterId);
                  return other ? (
                    <li key={r.characterId}>
                      <Link to={`/characters/${other.id}`} className="flex items-center gap-2 text-[13.5px] hover:text-forest">
                        <CharacterAvatar character={other} size={26} />
                        <span><span className="font-medium">{other.name}</span> <span className="text-ink-faint">— {r.label}</span></span>
                      </Link>
                    </li>
                  ) : null;
                })}
              </ul>
            </section>
          )}
          {lore.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Affiliations & lore</h3>
              <div className="flex flex-wrap gap-1.5">
                {lore.map((l) => (
                  <Link key={l.id} to={`/lore/${l.id}`}><Badge tone={l.kind === "faction" ? "forest" : l.kind === "thread" ? "gold" : "neutral"}>{l.title}</Badge></Link>
                ))}
              </div>
            </section>
          )}
          {places.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Places</h3>
              <ul className="space-y-1">
                {places.map((p) => (
                  <li key={p!.id}><Link to={`/?loc=${p!.id}`} className="font-book text-[17px] font-semibold hover:text-forest">{p!.name}</Link></li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
      {editing && <CharacterEditor open onOpenChange={setEditing} character={c} />}
      {memory && <MemoryDialog open onOpenChange={setMemory} target={{ characterId: c.id, label: c.name }} />}
      {factOpen && <FactDialog open onOpenChange={setFactOpen} onSave={(f) => m.upsert("characters", [CharacterSchema.parse({ ...c, facts: [...c.facts, f], editedByUser: c.origin === "source" || c.editedByUser })], "Adding fact…")} />}
    </PageFrame>
  );
}

/** Appends a dated fact. Existing facts are never overwritten, preserving history. */
export function FactDialog({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (f: Fact) => Promise<void> }) {
  const [text, setText] = useState("");
  const [episodeId, setEpisodeId] = useState<string | null>(null);
  const [certainty, setCertainty] = useState<Fact["certainty"]>("fact");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add a fact" description="Added to the history — earlier facts stay as they were.">
        <form
          className="space-y-4"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            await onSave({ id: `fact-user-${Date.now().toString(36)}`, text: text.trim(), episodeId, certainty, locationId: null, characterIds: [], loreIds: [], sourceRefs: [] });
            onOpenChange(false);
          }}
        >
          <Field label="Fact"><Textarea value={text} onChange={(e) => setText(e.target.value)} required autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="As of"><EpisodeSelect value={episodeId} onChange={setEpisodeId} noneLabel="Undated" /></Field>
            <Field label="How sure">
              <Select value={certainty} onChange={(e) => setCertainty(e.target.value as Fact["certainty"])}>
                <option value="fact">Fact — happened at the table</option>
                <option value="rumor">Rumor — someone told us</option>
                <option value="theory">Theory — our guess</option>
                <option value="vision">Vision — dream or nightmare</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!text.trim()}>Add</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CharacterEditor({ open, onOpenChange, character }: { open: boolean; onOpenChange: (o: boolean) => void; character?: Character }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const [name, setName] = useState(character?.name ?? "");
  const [aliases, setAliases] = useState(character?.aliases.join(", ") ?? "");
  const [kind, setKind] = useState<Character["kind"]>(character?.kind ?? "npc");
  const [description, setDescription] = useState(character?.description ?? "");
  const [notes, setNotes] = useState(character?.notes ?? "");
  const [identityFlag, setIdentityFlag] = useState(character?.identityFlag ?? "");
  const [affiliations, setAffiliations] = useState<string[]>(character?.affiliations ?? []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = character?.id ?? uniqueId(name, new Set(data.characters.map((c) => c.id)));
    await m.upsert("characters", [
      CharacterSchema.parse({
        ...(character ?? { origin: "user" }),
        id,
        name: name.trim(),
        aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean),
        kind,
        description,
        notes,
        identityFlag,
        affiliations,
        editedByUser: character ? character.origin === "source" || character.editedByUser : false,
      }),
    ], "Saving character…");
    onOpenChange(false);
    if (!character) navigate(`/characters/${id}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={character ? `Edit ${character.name}` : "New character"}>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_160px] gap-3">
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
            <Field label="Kind">
              <Select value={kind} onChange={(e) => setKind(e.target.value as Character["kind"])}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Aliases & spellings" hint="Comma-separated"><Input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
          <Field label="Description"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Field label="Affiliations" hint="Hold ⌘/Ctrl to pick several">
            <select multiple value={affiliations} onChange={(e) => setAffiliations([...e.target.selectedOptions].map((o) => o.value))} className="h-28 w-full rounded-lg border border-line bg-card p-1 text-sm">
              {data.lore.filter((l) => l.kind === "faction").map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </Field>
          <Field label="Identity question" hint="Leave empty if this person's identity is settled"><Input value={identityFlag} onChange={(e) => setIdentityFlag(e.target.value)} /></Field>
          <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <div className="flex justify-between gap-2">
            {character ? (
              <Button variant="ghost" size="sm" onClick={async () => { await m.remove("characters", [character.id]); onOpenChange(false); navigate("/characters"); }}>Delete</Button>
            ) : <span />}
            <div className="flex gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!name.trim()}>Save</Button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
