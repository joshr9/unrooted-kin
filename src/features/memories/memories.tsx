// Player memories: the dialog to add or edit one, and the card that shows one everywhere
// (places, characters, lore, journal, session, My character).
import { MapPin, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar, UserNoteMark } from "@/components/campaign";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { canDeleteNote, canEditNote, isOwnNote, sortedInto } from "@/domain/access";
import { epName, playedOnText } from "@/domain/labels";
import { parseNotes, type EntityKind } from "@/domain/parseNotes";
import { Note as NoteSchema, type Character, type Note } from "@/domain/schema";
import { cn, uniqueId } from "@/lib/utils";
import { EpisodeSelect } from "../location/editors";

const AUTHOR_KEY = "unrooted-kin:author";

/** The character I play, if linked and still in the campaign. */
export function useMyCharacter(): Character | null {
  const data = useCampaign();
  const { characterId } = useSession();
  return (characterId && data.characters.find((c) => c.id === characterId)) || null;
}

/** Build a new memory. The database re-stamps author and author character in shared mode. */
export function newMemory(
  fields: Pick<Note, "body"> & Partial<Pick<Note, "locationId" | "characterId" | "loreId" | "episodeId" | "private">>,
  ctx: { takenIds: Iterable<string>; userId: string | null; userEmail: string | null; characterId: string | null },
): Note {
  return NoteSchema.parse({
    id: uniqueId(`note-${Date.now().toString(36)}`, new Set(ctx.takenIds)),
    origin: "user",
    authorName: localStorage.getItem(AUTHOR_KEY) || ctx.userEmail || "",
    authorId: ctx.userId,
    authorCharacterId: ctx.characterId,
    locationId: null,
    characterId: null,
    loreId: null,
    episodeId: null,
    private: false,
    createdAt: new Date().toISOString(),
    ...fields,
    body: fields.body.trim(),
  });
}

/** "as Luna" with the avatar; a nudge to pick a character when there isn't one. */
export function WritingAs({ className }: { className?: string }) {
  const me = useMyCharacter();
  const { user, mode } = useSession();
  if (me)
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-sm text-ink-soft", className)}>
        <CharacterAvatar character={me} size={22} /> as <strong className="font-semibold text-ink">{me.name}</strong>
      </span>
    );
  return (
    <span className={cn("text-sm text-ink-faint", className)}>
      {mode === "supabase" ? <>as {user?.email} · </> : null}
      <Link to="/me" className="font-medium text-forest hover:underline">Pick your character</Link>
    </span>
  );
}

// ── Add / edit ────────────────────────────────────────────────────────────
export function MemoryDialog({
  open,
  onOpenChange,
  target,
  note,
  defaultEpisodeId,
  defaultPrivate = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** What a new memory is about. */
  target?: { locationId?: string; characterId?: string; loreId?: string; label: string };
  /** Edit this memory instead of adding one. */
  note?: Note;
  defaultEpisodeId?: string | null;
  defaultPrivate?: boolean;
}) {
  const data = useCampaign();
  const { user, mode, characterId, viewer } = useSession();
  const me = useMyCharacter();
  const m = useCampaignMutations();
  // The DM editing someone else's shared memory can't make it private.
  const othersNote = !!note && !isOwnNote(viewer, note);
  const [body, setBody] = useState(note?.body ?? "");
  const [author, setAuthor] = useState(() => localStorage.getItem(AUTHOR_KEY) ?? "");
  const [episodeId, setEpisodeId] = useState<string | null>(note ? note.episodeId : (defaultEpisodeId ?? null));
  const [locationId, setLocationId] = useState<string | null>(note ? note.locationId : (target?.locationId ?? null));
  const [aboutCharacterId, setAboutCharacterId] = useState<string | null>(note ? note.characterId : (target?.characterId ?? null));
  const [isPrivate, setIsPrivate] = useState(note?.private ?? defaultPrivate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askName = mode === "demo" && !me;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (askName) localStorage.setItem(AUTHOR_KEY, author);
      const fields = { body, episodeId, locationId, characterId: aboutCharacterId, private: isPrivate };
      const record = note
        ? NoteSchema.parse({ ...note, ...fields, body: body.trim() })
        : newMemory(
            { ...fields, loreId: target?.loreId ?? null },
            { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId },
          );
      await m.upsert("notes", [record], note ? "Saving memory…" : isPrivate ? "Saving private note…" : "Saving memory…");
      onOpenChange(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const places = [...data.locations].sort((a, b) => a.name.localeCompare(b.name));
  const people = [...data.characters].sort((a, b) => (a.kind === "party" ? 0 : 1) - (b.kind === "party" ? 0 : 1) || a.name.localeCompare(b.name));
  const title = note ? "Edit memory" : "Add a memory";
  const description = note ? undefined : target ? `About ${target.label}. Memories are marked as player-added, not part of the original notes.` : "Memories are marked as player-added, not part of the original notes.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description}>
        <form onSubmit={submit} className="space-y-4">
          {!askName && <WritingAs />}
          <Field label="What do you remember?">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} required autoFocus rows={5} className="font-hand text-xl leading-snug" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Where">
              <Select value={locationId ?? ""} onChange={(e) => setLocationId(e.target.value || null)}>
                <option value="">No particular place</option>
                {places.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </Select>
            </Field>
            <Field label="About someone">
              <Select value={aboutCharacterId ?? ""} onChange={(e) => setAboutCharacterId(e.target.value || null)}>
                <option value="">No one in particular</option>
                {people.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="When" hint="Leave blank if it doesn't belong to one episode">
              <EpisodeSelect value={episodeId} onChange={setEpisodeId} />
            </Field>
            {askName && (
              <Field label="Your name">
                <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="e.g. Luna's player" />
              </Field>
            )}
          </div>
          {!othersNote && (
          <label className="flex items-start gap-2.5 rounded-lg border border-line bg-card px-3 py-2.5">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="mt-0.5 accent-[var(--color-forest)]" />
            <span className="text-ui">
              <span className="font-medium">Only me</span>
              <span className="block text-sm text-ink-faint">A private note: secrets and theories no one else sees, not even the DM.</span>
            </span>
          </label>
          )}
          {error && <p role="alert" className="text-sm text-rust">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={busy || !body.trim()}>
              {note ? "Save" : isPrivate ? "Save private note" : "Save memory"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const hrefFor = (kind: EntityKind, id: string) => (kind === "character" ? `/characters/${id}` : kind === "lore" ? `/lore/${id}` : `/map?loc=${id}`);

/**
 * A memory's text with the names the atlas knows (people, places, lore) linked, found the same
 * way the note taker's editor finds them. Names that are also ordinary words stay plain.
 */
function LinkedNames({ text }: { text: string }) {
  const data = useCampaign();
  const spans = useMemo(() => parseNotes(text, data).spans.filter((x) => !x.ambiguous), [text, data]);
  if (!spans.length) return text;
  const out: ReactNode[] = [];
  let at = 0;
  for (const x of spans) {
    if (x.start < at) continue;
    out.push(text.slice(at, x.start));
    out.push(
      <Link key={x.start} to={hrefFor(x.kind, x.id)} className="underline decoration-ink-faint/50 decoration-1 underline-offset-[3px] hover:text-forest hover:decoration-forest">
        {text.slice(x.start, x.end)}
      </Link>,
    );
    at = x.end;
  }
  out.push(text.slice(at));
  return out;
}

// ── Card ──────────────────────────────────────────────────────────────────
/**
 * One memory: who wrote it (their character's portrait and name), when, what it's about, and
 * edit/delete for its author (owners may also remove a shared one).
 */
export function MemoryCard({
  note,
  hide = [],
  size = "md",
  when = "episode",
  showAuthor = true,
}: {
  note: Note;
  /** Off where every card is the viewer's own (the DM's notes). */
  showAuthor?: boolean;
  /** Tags not worth repeating on this page (e.g. the place on that place's panel). */
  hide?: ("place" | "character")[];
  size?: "sm" | "md";
  /** Show the episode, or the time it was written (tonight's notes). */
  when?: "episode" | "time";
}) {
  const data = useCampaign();
  const { viewer } = useSession();
  const m = useCampaignMutations();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const author = note.authorCharacterId ? data.characters.find((c) => c.id === note.authorCharacterId) : undefined;
  const place = note.locationId && !hide.includes("place") ? data.locations.find((l) => l.id === note.locationId) : undefined;
  const about = note.characterId && !hide.includes("character") ? data.characters.find((c) => c.id === note.characterId) : undefined;
  // Filed under an episode, or carried into the one sorted the night it was jotted.
  const episode = note.episodeId ? data.episodes.find((e) => e.id === note.episodeId) : sortedInto(note, data.episodes, data.notes);
  // The day it happened (the session's play date, else the day it was written), and the
  // episode it belongs to when there is one: "Episode 55 · Dec 10".
  const written = new Date(note.createdAt);
  const dayOpts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", ...(written.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) };
  const day = episode?.playedOn ? playedOnText(episode.playedOn, dayOpts) : written.toLocaleDateString(undefined, dayOpts);
  const whenText =
    when === "time"
      ? written.toLocaleTimeString(undefined, { timeStyle: "short" })
      : episode
        ? `${epName(episode)} · ${day}`
        : `No session yet · ${day}`;
  const canEdit = canEditNote(viewer, note);
  const canDelete = canDeleteNote(viewer, note);

  return (
    <li className={cn("list-none rounded-xl border", size === "sm" ? "p-2.5" : "p-3.5", note.private ? "border-plum/40 bg-plum-wash/50" : "border-gold/40 bg-gold-wash/40")}>
      <div className="flex items-center gap-2">
        {author ? (
          <Link to={`/characters/${author.id}`} className="flex min-w-0 items-center gap-1.5 hover:text-forest">
            <CharacterAvatar character={author} size={size === "sm" ? 22 : 26} />
            <span className="truncate text-sm font-semibold">{author.name}</span>
          </Link>
        ) : showAuthor ? (
          <span className="truncate text-sm text-ink-soft">{note.authorName || "A player"}</span>
        ) : null}
        <span className="shrink-0 text-xs text-ink-faint">{showAuthor || author ? "· " : ""}{whenText}</span>
        <span className="ml-auto shrink-0"><UserNoteMark private={note.private} /></span>
      </div>
      <p className={cn("mt-1 font-hand leading-snug whitespace-pre-wrap text-ink", size === "sm" ? "text-xl" : "text-xl")}><LinkedNames text={note.body} /></p>
      {(place || about || canEdit || canDelete) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {place && (
            <Link to={`/map?loc=${place.id}`} className="inline-flex items-center gap-1 text-ink-soft hover:text-forest">
              <MapPin className="size-3.5" /> {place.name}
            </Link>
          )}
          {about && (
            <Link to={`/characters/${about.id}`} className="inline-flex items-center gap-1 text-ink-soft hover:text-forest">
              <CharacterAvatar character={about} size={16} /> {about.name}
            </Link>
          )}
          <span className="ml-auto flex items-center gap-3">
            {canEdit && (
              <button className="inline-flex items-center gap-1 text-ink-faint hover:text-forest" onClick={() => setEditing(true)}>
                <Pencil className="size-3.5" /> Edit
              </button>
            )}
            {canDelete &&
              (confirming ? (
                <span className="inline-flex items-center gap-2">
                  <button className="font-medium text-rust" onClick={() => m.remove("notes", [note.id], "Deleting memory…").catch(() => undefined)}>Delete it</button>
                  <button className="text-ink-faint" onClick={() => setConfirming(false)}>Keep</button>
                </span>
              ) : (
                <button className="inline-flex items-center gap-1 text-ink-faint hover:text-rust" onClick={() => setConfirming(true)}>
                  <Trash2 className="size-3.5" /> Delete
                </button>
              ))}
          </span>
        </div>
      )}
      {editing && <MemoryDialog open onOpenChange={setEditing} note={note} />}
    </li>
  );
}
