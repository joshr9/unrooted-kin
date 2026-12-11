// The note taker's page for a whole play session: write as usual, "@" for a name, "!" to start a
// line that belongs in the recap, saved as you
// type (to this device first, then the campaign), and "Done for tonight" hands the notes over to
// be sorted into an episode. Only the author edits; everyone else reads.
import { ArrowLeft, Check, CloudOff, Loader2, PenLine, Sparkles, User, MapPin } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { EditorialHeader } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { canSeeNote, isOwnNote } from "@/domain/access";
import { parseNotes, type EntityKind } from "@/domain/parseNotes";
import { Note as NoteSchema, type CampaignData, type Note } from "@/domain/schema";
import { finishedTonight, isFinished, isSessionNotes, lastWritten, openNotes, sortedNoteIds, stripTags, tableStage, tagAtCaret, wordCount } from "@/domain/sessionNotes";
import { cn, uniqueId } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { MemoryRail, MySheet, Reference, TableTop, useTonightsMemories } from "./table";
import { TurnStrip } from "./TurnStrip";

const AUTHOR_KEY = "unrooted-kin:author";
const SAVE_AFTER_MS = 1500;
const RETRY_MS = 10_000;

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });

/** /session/notes → my open notes (or a fresh page); /session/notes/:id → those notes. */
export function SessionNotesPage() {
  const data = useCampaign();
  const { viewer } = useSession();
  const { notesId } = useParams();
  const mine = openNotes(data.notes, data.episodes).find((n) => isOwnNote(viewer, n));
  const note = notesId ? data.notes.find((n) => n.id === notesId && isSessionNotes(n)) : mine;

  if (notesId && (!note || !canSeeNote(viewer, note)))
    return <PageFrame><EmptyState title="These notes aren't here">They may have been deleted. <Link to="/session" className="text-forest underline">Back to the table</Link></EmptyState></PageFrame>;
  if (note && !isOwnNote(viewer, note)) return <ReadNotes note={note} />;
  // Keyed by the address, not the record: the first save creates the record, and that mustn't
  // remount the editor under her fingers.
  return <NotesEditor key={notesId ?? "mine"} initial={note ?? null} />;
}

/**
 * The note taker's table: her notes are the page. Tonight's open notes, else tonight's finished
 * ones (ready to sort), else a fresh page that becomes a record on the first save.
 */
export function NoteTakerTable() {
  const data = useCampaign();
  const { viewer } = useSession();
  const own = (n: Note) => isOwnNote(viewer, n);
  const mine = openNotes(data.notes, data.episodes).find(own) ?? finishedTonight(data.notes, data.episodes).filter(own).at(-1) ?? null;
  // A fixed key: the first save creates the record, and that mustn't remount the editor.
  return <NotesEditor key="table" initial={mine} atTable />;
}

// ── Saving: this device first, then the campaign ───────────────────────────
type Backup = { body: string; at: string };
const backupKey = (campaignId: string | null, id: string) => `unrooted-kin:session-notes:${campaignId}:${id}`;
function readBackup(key: string): Backup | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Backup) : null;
  } catch {
    return null;
  }
}

type SaveState = { state: "saved" | "saving" | "pending" | "offline"; at: string | null };

function NotesEditor({ initial, atTable }: { initial: Note | null; atTable?: boolean }) {
  const data = useCampaign();
  const { user, characterId, campaignId, mode } = useSession();
  const m = useCampaignMutations();
  const navigate = useNavigate();

  // The id is fixed up front so the device backup has a home before the first save.
  const [id] = useState(() => initial?.id ?? uniqueId(`notes-${Date.now().toString(36)}`, new Set(data.notes.map((n) => n.id))));
  // The stored record as it is now (absent until the first save).
  const note = data.notes.find((n) => n.id === id) ?? initial;
  const key = backupKey(campaignId, id);
  const [text, setText] = useState(() => {
    // A newer copy on this device (the tab closed before the save went out) wins.
    const b = readBackup(key);
    if (b && (!note || (b.at > lastWritten(note) && b.body !== note.body))) return b.body;
    return note?.body ?? "";
  });
  const [status, setStatus] = useState<"writing" | "done">(note?.status ?? "writing");
  const [save, setSave] = useState<SaveState>(() => ({
    state: note && text === note.body ? "saved" : text.trim() ? "pending" : "saved",
    at: note ? lastWritten(note) : null,
  }));

  // Latest values for the save loop, which runs outside React's render.
  const latest = useRef({ text, status, created: !!note, inFlight: false, again: false });
  latest.current.text = text;
  latest.current.status = status;
  const saved = useRef(note?.body ?? "");
  const savedStatus = useRef(note?.status ?? "writing");

  const record = useCallback(
    (body: string, st: "writing" | "done"): Note =>
      NoteSchema.parse({
        ...(note ?? {}),
        id,
        kind: "session",
        status: st,
        origin: "user",
        authorName: note?.authorName ?? (localStorage.getItem(AUTHOR_KEY) || user?.email || ""),
        authorId: note?.authorId ?? user?.id ?? null,
        authorCharacterId: note?.authorCharacterId ?? characterId,
        private: false,
        createdAt: note?.createdAt ?? new Date().toISOString(),
        body,
      }),
    [note, id, user, characterId],
  );

  const flush = useCallback(async () => {
    const l = latest.current;
    if (l.inFlight) {
      l.again = true;
      return;
    }
    const body = l.text;
    const st = l.status;
    if (!body.trim() || (body === saved.current && st === savedStatus.current)) {
      setSave((s) => (s.state === "saved" ? s : { ...s, state: "saved" }));
      return;
    }
    l.inFlight = true;
    setSave((s) => ({ ...s, state: "saving" }));
    try {
      // The first save and Done show up in the history; the saves in between stay quiet.
      const loud = !l.created || st !== savedStatus.current;
      await m.upsert("notes", [record(body, st)], "Saving session notes…", { quiet: !loud });
      l.created = true;
      saved.current = body;
      savedStatus.current = st;
      setSave({ state: latest.current.text === body ? "saved" : "pending", at: new Date().toISOString() });
    } catch (e) {
      console.warn("Session notes not saved yet", e);
      setSave((s) => ({ ...s, state: "offline" }));
    } finally {
      l.inFlight = false;
      if (l.again) {
        l.again = false;
        void flush();
      }
    }
  }, [m, record]);

  // Every change goes to this device straight away, then to the campaign once typing pauses.
  useEffect(() => {
    if (text === saved.current && status === savedStatus.current) return;
    if (text.trim()) localStorage.setItem(key, JSON.stringify({ body: text, at: new Date().toISOString() } satisfies Backup));
    setSave((s) => (s.state === "offline" ? s : { ...s, state: "pending" }));
    const t = setTimeout(() => void flush(), SAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [text, status, key, flush]);

  // Offline: keep trying, and try again as soon as the connection is back.
  useEffect(() => {
    if (save.state !== "offline") return;
    const t = setInterval(() => void flush(), RETRY_MS);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", online);
    };
  }, [save.state, flush]);

  // Leaving the tab or the page saves at once.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", flush);
      void flush();
    };
  }, [flush]);

  // The device copy can go once the campaign has exactly what was typed.
  useEffect(() => {
    if (save.state === "saved" && saved.current === text) localStorage.removeItem(key);
  }, [save.state, text, key]);

  const words = wordCount(text);
  const sorted = sortedNoteIds(data.episodes).has(id);
  const done = status === "done";

  const { viewer } = useSession();
  const tonight = useTonightsMemories();
  const stage = tableStage(data.notes.filter((n) => canSeeNote(viewer, n)), data.episodes, tonight.length);
  const add = (line: string) => setText((t) => `${t.trimEnd()}${t.trim() ? "\n\n" : ""}${line}\n\n`);

  async function finish() {
    setStatus("done");
    latest.current.status = "done";
    await flush();
  }

  return (
    <PageFrame wide={!done}>
      {atTable ? (
        <TableTop stage={stage} />
      ) : (
        <>
          <Link to="/session" className="inline-flex items-center gap-1 text-sm text-ink-faint hover:text-forest"><ArrowLeft className="size-3.5" /> At the table</Link>
          <div className="mt-2">
            <EditorialHeader title={done ? "Tonight's notes" : "Session notes"} />
          </div>
        </>
      )}

      <div className="sticky top-0 z-10 -mx-1 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-ivory/95 px-1 py-2 backdrop-blur">
        {!done && <TurnStrip className="basis-full" />}
        <SaveBadge save={save} demo={mode === "demo"} />
        <span className="text-sm text-ink-faint">{words.toLocaleString()} words</span>
        <span className="ml-auto flex gap-2">
          {done ? (
            !sorted && (
              <Button size="sm" variant="ghost" onClick={() => setStatus("writing")}>
                <PenLine /> Reopen
              </Button>
            )
          ) : (
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={finish}>
              <Check /> Done for tonight
            </Button>
          )}
        </span>
      </div>

      {done ? (
        <div className="mt-4">
          <p className="rounded-xl border border-forest/30 bg-forest-wash/40 px-4 py-3 text-ui text-forest-deep">
            {save.state === "saved"
              ? sorted
                ? "These notes have been sorted into an episode."
                : `Saved, ${words.toLocaleString()} words. They're ready to sort into an episode.`
              : "Finishing the save…"}
            {!sorted && save.state === "saved" && (
              <button className="ml-2 font-medium underline" onClick={() => navigate(`/journal/new?notes=${id}`)}>Sort them now</button>
            )}
          </p>
          <NotesProse text={text} />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div className="min-w-0">
            <details className="mt-3 rounded-xl border border-line bg-panel lg:hidden">
              <summary className="cursor-pointer px-4 py-2 text-ui text-ink-soft">From the party tonight ({tonight.filter((n) => !n.private).length})</summary>
              <MemoryRail text={text} onAdd={add} className="px-4 pb-4" />
            </details>
            <details className="mt-2 rounded-xl border border-line bg-panel lg:hidden">
              <summary className="cursor-pointer px-4 py-2 text-ui text-ink-soft">The party</summary>
              <Reference className="px-4 pb-4" />
            </details>
            <p className="mt-3 text-sm text-ink-soft">
              Write the way you always do; a blank line starts a new beat. Type <kbd className="rounded border border-line px-1 font-mono text-xs">@</kbd> to pick a person or place, or to mark a new name. Saved as you type.
            </p>
            <TaggingEditor value={text} onChange={setText} data={data} />
          </div>
          <div className="mt-3 hidden space-y-6 lg:sticky lg:top-16 lg:block lg:max-h-[calc(var(--dvh)*100-10rem)] lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:thin]">
            <MemoryRail text={text} onAdd={add} />
            <MySheet />
            <Reference />
          </div>
        </div>
      )}
    </PageFrame>
  );
}

function SaveBadge({ save, demo }: { save: SaveState; demo: boolean }) {
  if (save.state === "offline")
    return (
      <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-gold-wash px-2.5 py-0.5 text-sm font-medium text-gold-ink">
        <CloudOff className="size-3.5" /> No connection: kept on this device, will save when back online
      </span>
    );
  if (save.state === "saving" || save.state === "pending")
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-sm text-ink-soft">
        <Loader2 className="size-3.5 animate-spin" /> Saving…
      </span>
    );
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-sm text-forest">
      <Check className="size-3.5" /> {save.at ? `Saved${demo ? " in this browser" : ""} · ${time(save.at)}` : "Nothing written yet"}
    </span>
  );
}

// ── The editor: a plain textarea with names underlined behind it, and the @ picker ──
type Candidate = { kind: EntityKind; id: string; name: string; hint?: string };

function candidatesFrom(data: CampaignData): Candidate[] {
  const out: Candidate[] = [];
  for (const c of data.characters) out.push({ kind: "character", id: c.id, name: c.name.replace(/\s*\(.*\)\s*$/, ""), hint: c.kind === "party" ? "the Kin" : undefined });
  for (const l of data.locations) out.push({ kind: "location", id: l.id, name: l.name });
  for (const l of data.lore) out.push({ kind: "lore", id: l.id, name: l.title });
  return out;
}

function search(all: Candidate[], data: CampaignData, q: string): Candidate[] {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const aliases = (c: Candidate) =>
    (c.kind === "character" ? data.characters.find((x) => x.id === c.id)?.aliases : c.kind === "location" ? data.locations.find((x) => x.id === c.id)?.aliases : data.lore.find((x) => x.id === c.id)?.aliases) ?? [];
  const score = (c: Candidate) => {
    const names = [c.name, ...aliases(c)].map((n) => n.toLowerCase());
    if (names.some((n) => n.startsWith(query))) return 0;
    if (names.some((n) => n.split(/[\s-]+/).some((w) => w.startsWith(query)))) return 1;
    return -1;
  };
  return all
    .map((c) => ({ c, s: score(c) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || (a.c.kind === "character" ? 0 : 1) - (b.c.kind === "character" ? 0 : 1) || a.c.name.length - b.c.name.length)
    .slice(0, 6)
    .map((x) => x.c);
}

const kindIcon = { character: User, location: MapPin, lore: Sparkles } as const;
const underline: Record<EntityKind, string> = {
  character: "decoration-forest/55",
  location: "decoration-gold/70",
  lore: "decoration-plum/55",
};

// Shared by the textarea and the layer behind it, so the underlines sit under the words.
const TEXT = "w-full font-book text-xl leading-[1.7] px-4 py-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]";

function TaggingEditor({ value, onChange, data }: { value: string; onChange: (v: string) => void; data: CampaignData }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const all = useMemo(() => candidatesFrom(data), [data]);
  const deferred = useDeferredValue(value);
  const parsed = useMemo(() => parseNotes(deferred, data), [deferred, data]);
  const tagged = useMemo(() => new Set(parsed.newNames.filter((n) => n.tagged).map((n) => n.text)), [parsed]);

  const tag = tagAtCaret(value, caret);
  const results = tag ? search(all, data, tag.query) : [];
  // A space after a word that matches nothing means it was just a word: stop suggesting.
  const open = !!tag && dismissed !== tag.start && (tag.query === "" || results.length > 0 || !/\s/.test(tag.query));

  // Grow with the text so the page scrolls, not the box (keeps the underline layer aligned).
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // Where the caret is, for placing the picker: measured in a hidden copy of the text.
  useLayoutEffect(() => {
    if (!open || !measure.current) return setPos(null);
    const marker = measure.current.querySelector("[data-caret]") as HTMLElement | null;
    if (marker) setPos({ top: marker.offsetTop + marker.offsetHeight + 4, left: Math.min(marker.offsetLeft, measure.current.clientWidth - 260) });
  }, [open, caret, value]);

  useEffect(() => setActive(0), [tag?.query]);

  function pick(c: Candidate) {
    if (!tag) return;
    const before = value.slice(0, tag.start);
    const after = value.slice(caret).replace(/^[\p{L}'’]*/u, "");
    const insert = `@${c.name}${/^\s/.test(after) ? "" : " "}`;
    const next = before + insert + after;
    onChange(next);
    const at = before.length + insert.length;
    requestAnimationFrame(() => {
      area.current?.setSelectionRange(at, at);
      setCaret(at);
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setDismissed(tag!.start);
    } else if (results.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (results.length && (e.key === "Enter" || e.key === "Tab")) {
      e.preventDefault();
      pick(results[active]!);
    }
  }

  // The layer behind the text: same words, invisible, with known names underlined.
  const layer = useMemo(() => {
    const out: React.ReactNode[] = [];
    let at = 0;
    for (const s of parsed.spans) {
      if (s.start < at) continue;
      out.push(deferred.slice(at, s.start));
      out.push(
        <span key={s.start} className={cn("underline decoration-2 underline-offset-[5px]", s.ambiguous ? "decoration-ink-faint/30 decoration-dotted" : underline[s.kind])}>
          {deferred.slice(s.start, s.end)}
        </span>,
      );
      at = s.end;
    }
    out.push(deferred.slice(at));
    return out;
  }, [parsed, deferred]);

  const sync = () => setCaret(area.current?.selectionStart ?? 0);

  return (
    <div className="relative mt-3 rounded-2xl border border-line bg-card focus-within:border-forest/50">
      <div aria-hidden className={cn(TEXT, "pointer-events-none absolute inset-0 text-transparent")}>
        {layer}
        {"​"}
      </div>
      <div aria-hidden ref={measure} className={cn(TEXT, "pointer-events-none invisible absolute inset-0")}>
        {value.slice(0, caret)}
        <span data-caret>{"​"}</span>
      </div>
      <textarea
        ref={area}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart);
        }}
        onSelect={sync}
        onClick={sync}
        onKeyUp={sync}
        onKeyDown={onKeyDown}
        rows={14}
        autoFocus
        spellCheck
        placeholder={"We wake in New Dark and head for the pond…\n\nType @ for a name. Start a line with ! to put it in the recap."}
        aria-label="Session notes"
        className={cn(TEXT, "relative block min-h-[calc(var(--dvh)*60)] resize-none overflow-hidden bg-transparent text-ink caret-forest outline-none placeholder:text-ink-faint")}
      />
      {open && pos && (
        <div role="listbox" aria-label="Names" className="absolute z-20 w-[260px] overflow-hidden rounded-xl border border-line bg-card shadow-lg" style={{ top: pos.top, left: Math.max(8, pos.left) }}>
          {results.map((c, i) => {
            const Icon = kindIcon[c.kind];
            return (
              <button
                key={`${c.kind}:${c.id}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
                className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-ui", i === active ? "bg-forest-wash text-forest-deep" : "hover:bg-panel")}
              >
                <Icon className="size-3.5 shrink-0 opacity-70" />
                <span className="truncate">{c.name}</span>
                {c.hint && <span className="ml-auto text-xs text-ink-faint">{c.hint}</span>}
              </button>
            );
          })}
          <p className="border-t border-line px-3 py-1.5 text-xs text-ink-faint">
            {tag!.query
              ? results.length
                ? "Enter to pick · keep typing for a new name"
                : `New name: “${tag!.query.trim()}” will be suggested when sorting`
              : "Start typing a name"}
          </p>
        </div>
      )}
      {tagged.size > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-ink-faint">
          New names so far: {[...tagged].join(", ")}
        </p>
      )}
    </div>
  );
}

// ── Reading someone else's notes ─────────────────────────────────────────
function NotesProse({ text }: { text: string }) {
  const paras = stripTags(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className="notes-prose mt-4 space-y-4 font-book text-xl leading-relaxed">
      {paras.map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>)}
    </div>
  );
}

function ReadNotes({ note }: { note: Note }) {
  const data = useCampaign();
  const { canEdit } = useSession();
  const sorted = sortedNoteIds(data.episodes).has(note.id);
  const episode = data.episodes.find((e) => e.fromNotesId === note.id);
  const who = (note.authorCharacterId && data.characters.find((c) => c.id === note.authorCharacterId)?.name) || note.authorName || "The note taker";
  return (
    <PageFrame>
      <Link to="/session" className="inline-flex items-center gap-1 text-sm text-ink-faint hover:text-forest"><ArrowLeft className="size-3.5" /> At the table</Link>
      <div className="mt-2"><EditorialHeader title="Session notes" /></div>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
        {who}'s notes from {day(note.createdAt)} · {wordCount(note.body).toLocaleString()} words · last saved {time(lastWritten(note))} ·{" "}
        {sorted ? "sorted" : note.status === "done" ? "finished" : "still writing"}
      </p>
      <p className="mt-1 text-xs text-ink-faint">Only {who} can edit these. Refresh to see what's been added since you opened them.</p>
      {episode ? (
        <p className="mt-3 text-ui">Sorted into <Link to={`/journal/${episode.id}`} className="font-medium text-forest underline">{episode.title}</Link>.</p>
      ) : (
        canEdit && isFinished(note) && (
          <Button className="mt-3" variant="primary" size="sm" asChild><Link to={`/journal/new?notes=${note.id}`}>Sort into an episode</Link></Button>
        )
      )}
      <NotesProse text={note.body} />
    </PageFrame>
  );
}
