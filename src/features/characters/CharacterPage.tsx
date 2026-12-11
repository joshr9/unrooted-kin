import { ChevronLeft } from "lucide-react";
import { ShareButton } from "@/app/share";
import { Fragment, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useCampaign, useCampaignMutations, useUpload } from "@/app/data";
import { useSession } from "@/app/session";
import {
  eyebrowFor,
  mostScenesWith,
  relationToMe,
  relationshipsBothWays,
  shortName,
  threadsFor,
} from "@/domain/characters";
import { canEditOwnCharacter, canSeeNote, isTableMemory } from "@/domain/access";
import { isMemory } from "@/domain/sessionNotes";
import { sessionNumber } from "@/domain/journal";
import { Character as CharacterSchema, type Certainty, type Character, type CharacterSheet, type Episode, type Fact } from "@/domain/schema";
import { indexEpisodes } from "@/domain/timeline";
import { cn } from "@/lib/utils";
import { MemoryDialog } from "../location/editors";
import { MemoryCard, useMyCharacter } from "../memories/memories";
import { useCast } from "./cast";
import { RETURN_STATE, returnUrl } from "@/app/useReturnPosition";
import { CharacterPortrait } from "./CharacterPortrait";
import { CharacterEditor, FactDialog } from "./editors";
import { Goals, OwnWords } from "./PlayerSections";
import { SheetSection } from "./SheetSection";

const CERTAINTY_TONE: Record<Exclude<Certainty, "fact">, string> = {
  rumor: "text-gold-ink",
  theory: "text-sky",
  vision: "text-plum",
};

const sideHeading = "mb-3 font-ledger text-sm tracking-[0.06em] text-ink-soft";
const textAction = "font-sans text-ui text-forest underline-offset-4 hover:underline";

export function CharacterPage() {
  const { characterId } = useParams();
  const data = useCampaign();
  const cast = useCast();
  const { canEdit, viewer } = useSession();
  const me = useMyCharacter();
  const m = useCampaignMutations();
  const upload = useUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [memory, setMemory] = useState(false);
  const [factOpen, setFactOpen] = useState(false);
  const latest = useRef<Character | null>(null);
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const backTo = returnUrl("characters", "/characters");
  const entry = characterId ? cast.byId.get(characterId) : undefined;

  if (!entry) {
    return (
      <div className="characters h-full overflow-y-auto">
        <div className="mx-auto max-w-[1180px] px-[18px] pt-8 sm:px-14">
          <BackLink to={backTo} />
          <p className="mt-10 font-book text-3xl text-ink-soft italic">No one by that name in the atlas.</p>
        </div>
      </div>
    );
  }

  const c = entry.character;
  const ord = (id: string | null) => (id ? (index.get(id) ?? Infinity) : Infinity);
  const episode = (id: string | null) => (id ? data.episodes.find((e) => e.id === id) : undefined);
  const facts = [...c.facts].sort((a, b) => ord(a.episodeId) - ord(b.episodeId));
  const encounters = data.events.filter((e) => e.characterIds.includes(c.id));
  const places = [...new Set(encounters.flatMap((e) => (e.locationId ? [e.locationId] : [])))].flatMap((id) => data.locations.find((l) => l.id === id) ?? []);
  const factions = c.affiliations.flatMap((id) => data.lore.find((l) => l.id === id) ?? []);
  const threads = threadsFor(c.id, data.lore);
  const shownLore = new Set([...factions, ...threads].map((l) => l.id));
  const otherLoreIds = new Set([...c.affiliations, ...encounters.flatMap((e) => e.loreIds)]);
  for (const l of data.lore) if (l.characterIds.includes(c.id)) otherLoreIds.add(l.id);
  const otherLore = data.lore.filter((l) => otherLoreIds.has(l.id) && !shownLore.has(l.id));
  // Memories about them, and the ones their player wrote at the table once the night's notes
  // were sorted (until then they sit in tonight's feed).
  const notes = data.notes
    .filter((n) => isMemory(n) && canSeeNote(viewer, n) && (n.characterId === c.id || (n.authorCharacterId === c.id && !isTableMemory(n, data.episodes, data.notes))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rels = relationshipsBothWays(c, data.characters);
  const scenes = mostScenesWith(c.id, data);
  const toMe = relationToMe(c, me);
  const name = shortName(c.name);
  const sceneCount = entry.sceneEpisodes.length;
  const hasPortrait = !!c.portraitPath;
  // The Kin's players write their own character's words, goals and portrait.
  const isKin = c.kind === "party";
  const canEditSheet = isKin && canEditOwnCharacter(viewer, c.id);
  latest.current = c;
  const save = (next: Partial<typeof c>, message: string, opts?: { quiet?: boolean }) => {
    // Builds on the newest copy: a sheet refresh can land after other edits made while it ran.
    const base = latest.current ?? c;
    return m.upsert("characters", [CharacterSchema.parse({ ...base, ...next, editedByUser: base.origin === "source" || base.editedByUser })], message, opts);
  };
  const saveSheet = (sheet: CharacterSheet | null, opts: { quiet?: boolean; label?: string } = {}) =>
    save({ sheet }, opts.label ?? "Saving sheet…", { quiet: opts.quiet });

  async function setPortrait(file: File) {
    const path = await upload.mutateAsync({ kind: "portraits", file });
    await save({ portraitPath: path }, "Saving portrait…");
  }

  return (
    // Keyed so moving between profiles starts each at the top.
    <div key={c.id} className="characters h-full overflow-y-auto">
      <article className="mx-auto max-w-[1180px] px-[18px] pt-4 pb-14 sm:px-8 sm:pt-6 lg:px-14 lg:pb-24">
        <BackLink to={backTo} />

        <div className="mt-7 grid grid-cols-1 items-end gap-8 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-14">
          <div className="w-full sm:max-w-[320px] lg:max-w-none">
            <CharacterPortrait entry={entry} size="hero" />
            <div className="mt-2.5 flex items-center justify-between gap-3 font-sans text-sm text-ink-faint">
              <span>{hasPortrait ? "" : entry.metArea ? `Placeholder: the atlas around ${entry.metArea.name}` : "No portrait yet"}</span>
              {(canEdit || canEditSheet) && (
                <>
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={upload.isPending} className="shrink-0 font-medium text-forest hover:underline disabled:opacity-60">
                    {upload.isPending ? "Uploading…" : hasPortrait ? "Change portrait" : "Add portrait"}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void setPortrait(f);
                      e.target.value = "";
                    }}
                  />
                </>
              )}
            </div>
            {upload.isError && <p role="alert" className="mt-1 font-sans text-sm text-rust">The portrait didn’t upload: {(upload.error as Error).message}</p>}
          </div>

          <div className="lg:pb-9">
            <p className="font-ledger text-sm tracking-[0.06em] text-ink-soft">{eyebrowFor(entry)}</p>
            <h1 className="mt-2 font-book text-4xl leading-[1.02] font-bold tracking-[-0.01em] sm:text-6xl">{c.name}</h1>
            {c.aliases.length > 0 && <p className="mt-2.5 font-book text-xl text-ink-faint italic">also {c.aliases.join(", ")}</p>}
            {c.description && <p className="mt-5 max-w-[620px] font-book text-xl leading-[1.45] sm:text-2xl">{c.description}</p>}
            {toMe && <p className="mt-4 font-sans text-base font-medium text-forest">{toMe}</p>}
            <p className="mt-5 font-sans text-base leading-[1.8] text-ink-soft">
              {entry.first ? (
                <>
                  First met in session {sessionNumber(entry.first)},{" "}
                  <Link to={`/journal/${entry.first.id}`} className="underline decoration-line-strong underline-offset-4 hover:text-forest">{entry.first.title}</Link>
                  {entry.metPlace && <>, at {entry.metPlace.name}</>}.
                </>
              ) : (
                "Not yet seen in a session."
              )}
              {entry.last && (
                <>
                  <br />
                  Last seen in session {sessionNumber(entry.last)}
                  {sceneCount > 0 && <> · {sceneCount} {sceneCount === 1 ? "session" : "sessions"} with recorded scenes</>}
                </>
              )}
              {factions.length > 0 && (
                <>
                  <br />
                  {factions.map((f, i) => (
                    <Fragment key={f.id}>
                      {i > 0 && " · "}
                      <Link to={`/lore/${f.id}`} className="hover:text-forest hover:underline">{f.title}</Link>
                    </Fragment>
                  ))}
                </>
              )}
            </p>
            {c.identityFlag && (
              <p className="mt-4 font-sans text-ui text-gold-ink">
                <strong className="font-bold">Uncertain identity.</strong> {c.identityFlag}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-x-[18px] gap-y-1">
              {canEdit && <button type="button" className={textAction} onClick={() => setEditing(true)}>Edit</button>}
              {canEdit && <button type="button" className={textAction} onClick={() => setFactOpen(true)}>Add a fact</button>}
              <button type="button" className={textAction} onClick={() => setMemory(true)}>Add a memory</button>
              <ShareButton path={`/characters/${c.id}`} title={c.name} className={textAction} variant="text" />
            </div>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 items-start gap-14 lg:mt-[72px] lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-[72px]">
          <div>
            {isKin && <OwnWords name={name} text={c.ownWords} editable={canEditSheet} onSave={(ownWords) => save({ ownWords }, "Saving…")} />}
            <h2 className="mb-3 font-serif text-3xl font-semibold">Memories</h2>
            {notes.length > 0 && (
              <ul className="mb-4 space-y-2">
                {notes.map((n) => <MemoryCard key={n.id} note={n} hide={n.characterId === c.id ? ["character"] : []} />)}
              </ul>
            )}
            <button type="button" onClick={() => setMemory(true)} className="rounded-md text-left font-hand text-4xl leading-tight text-ink-faint hover:text-forest">
              What do you remember about {name}?
            </button>

            <h2 className="mt-14 mb-1.5 font-serif text-3xl font-semibold">What we know, over time</h2>
            {facts.length === 0 ? (
              <p className="mt-3 font-book text-xl text-ink-faint italic">Nothing dated yet. Their encounters are below.</p>
            ) : (
              <ol>
                {facts.map((f) => <FactRow key={f.id} fact={f} episode={episode(f.episodeId)} />)}
              </ol>
            )}

            <h2 className="mt-14 mb-3.5 font-serif text-3xl font-semibold">Encounters</h2>
            {sceneCount > 0 ? (
              <ul className="flex flex-wrap gap-x-[18px] font-book text-xl leading-[1.9]">
                {[...entry.sceneEpisodes].reverse().map((e) => (
                  <li key={e.id}>
                    <Link to={`/journal/${e.id}`} className="underline decoration-line-strong underline-offset-[5px] hover:text-forest">
                      <span className="font-bold text-forest">{sessionNumber(e)}</span> {e.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-book text-xl text-ink-faint italic">
                {entry.first ? `Mentioned in session ${sessionNumber(entry.first)}, not yet in a key moment.` : "No events record this character yet."}
              </p>
            )}

            {c.notes && (
              <>
                <h2 className="mt-14 mb-3 font-serif text-3xl font-semibold">Notes</h2>
                <p className="font-book text-xl leading-relaxed whitespace-pre-wrap text-ink-soft">{c.notes}</p>
              </>
            )}

          </div>

          <aside className="flex flex-col gap-10">
            {isKin && <SheetSection name={name} sheet={c.sheet} editable={canEditSheet} autoRefresh={canEditSheet} onSave={saveSheet} headingClass={sideHeading} />}
            {isKin && <Goals name={name} goals={c.goals} editable={canEditSheet} onSave={(goals, message) => save({ goals }, message)} headingClass={sideHeading} />}
            {rels.length > 0 && (
              <section>
                <h3 className={sideHeading}>Relationships</h3>
                <ul>
                  {rels.map((r) => {
                    const other = cast.byId.get(r.character.id);
                    return (
                      <li key={r.character.id}>
                        <Link to={`/characters/${r.character.id}`} className="ch-row flex items-center gap-3 rounded-md px-1.5 py-2">
                          {other && <CharacterPortrait entry={other} size="rel" />}
                          <span className="min-w-0">
                            <span className="ch-name block font-book text-lg font-bold">{r.character.name}</span>
                            <span className="block font-sans text-ui text-ink-soft">{r.label}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {scenes.length > 0 && (
              <section>
                <h3 className={sideHeading}>Most scenes with</h3>
                <ul>
                  {scenes.map((s) => (
                    <li key={s.character.id} className="border-b border-line">
                      <Link to={`/characters/${s.character.id}`} className="ch-row flex items-baseline justify-between gap-3 py-[7px]">
                        <span className="ch-name font-book text-lg font-bold">{s.character.name}</span>
                        <span className="font-sans text-ui text-ink-faint">{s.count} {s.count === 1 ? "scene" : "scenes"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {places.length > 0 && (
              <section>
                <h3 className={sideHeading}>Places</h3>
                <LinkList items={places.map((p) => ({ id: p.id, to: `/map?loc=${p.id}`, label: p.name }))} />
              </section>
            )}
            {threads.length > 0 && (
              <section>
                <h3 className={sideHeading}>Threads</h3>
                <LinkList items={threads.map((l) => ({ id: l.id, to: `/lore/${l.id}`, label: l.title }))} className="text-forest" />
              </section>
            )}
            {otherLore.length > 0 && (
              <section>
                <h3 className={sideHeading}>Lore</h3>
                <LinkList items={otherLore.map((l) => ({ id: l.id, to: `/lore/${l.id}`, label: l.title }))} />
              </section>
            )}
          </aside>
        </div>
      </article>
      {editing && <CharacterEditor open onOpenChange={setEditing} character={c} />}
      {memory && <MemoryDialog open onOpenChange={setMemory} target={{ characterId: c.id, label: c.name }} />}
      {factOpen && <FactDialog open onOpenChange={setFactOpen} onSave={(f) => save({ facts: [...c.facts, f] }, "Adding fact…")} />}
    </div>
  );
}

function BackLink({ to }: { to: string }) {
  return (
    <Link to={to} state={RETURN_STATE} className="inline-flex items-center gap-2 rounded-md font-sans text-base text-ink-soft hover:text-forest">
      <ChevronLeft className="size-4" aria-hidden /> Who we’ve met
    </Link>
  );
}

function FactRow({ fact, episode }: { fact: Fact; episode: Episode | undefined }) {
  const line = fact.sourceRefs[0]?.line;
  return (
    <li className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-b border-line py-[18px] sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-[18px]">
      {episode ? (
        <Link
          to={`/journal/${episode.id}${line ? `#L${line}` : ""}`}
          title={`${episode.title}: read the original`}
          className="self-start rounded-sm pt-[3px] font-sans text-sm font-medium tracking-[0.06em] text-forest hover:underline"
        >
          SESSION {sessionNumber(episode)}
        </Link>
      ) : (
        <span className="self-start pt-[3px] font-sans text-sm tracking-[0.06em] text-ink-faint">UNDATED</span>
      )}
      <span className="font-book text-xl leading-normal">
        {fact.text}
        {fact.certainty !== "fact" && (
          <span className={cn("ml-2.5 font-sans text-xs tracking-[0.08em] uppercase", CERTAINTY_TONE[fact.certainty])}>{fact.certainty}</span>
        )}
      </span>
    </li>
  );
}

function LinkList({ items, className }: { items: { id: string; to: string; label: string }[]; className?: string }) {
  return (
    <p className={cn("font-book text-lg leading-[1.7]", className)}>
      {items.map((x, i) => (
        <Fragment key={x.id}>
          {i > 0 && " · "}
          <Link to={x.to} className="hover:text-forest hover:underline">{x.label}</Link>
        </Fragment>
      ))}
    </p>
  );
}
