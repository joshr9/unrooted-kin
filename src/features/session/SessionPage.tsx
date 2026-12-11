import { BookOpenText, Lock, NotebookPen, Send, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { canSeeNote, isOwnNote } from "@/domain/access";
import { finishedTonight, lastWritten, openNotes, tableStage, wordCount, type TableStage } from "@/domain/sessionNotes";
import { PageFrame } from "../journal/JournalPage";
import { cn } from "@/lib/utils";
import { MemoryCard, newMemory, useMyCharacter, WritingAs } from "../memories/memories";
import { NoteTakerTable } from "./SessionNotesPage";
import { DmScreen } from "./DmScreen";
import { TurnStrip } from "./TurnStrip";
import { sheetTabsFor, type SheetTab } from "../characters/SheetSection";
import { MySheet, Reference, TableHeader, TableRecap, useTableRefresh, useTonightsMemories, useWhereTheKinAre, VitalsBar } from "./table";

/**
 * At the table, each role gets one job. The DM (owner) runs the fight from the DM screen; the
 * note taker's page is her notes; players jot memories into tonight's feed and, during a fight,
 * follow the turn order the DM screen shares.
 */
export function SessionPage() {
  const { role } = useSession();
  useTableRefresh();
  return role === "owner" ? <DmScreen /> : role === "editor" ? <NoteTakerTable /> : <CaptureTable />;
}

type View = "tonight" | SheetTab | "party";

/**
 * Players' view of the table. On a phone: a pinned bar with your vitals and a switch between
 * tonight's feed and your sheet's tabs (Stats, then Actions and Spells; the party sits
 * under Stats). Views are hidden rather than unmounted, so a half-written memory survives. On a
 * wide screen: the recap and feed on the left, your sheet in a sticky column from the top.
 */
function CaptureTable() {
  const data = useCampaign();
  const { viewer } = useSession();
  const me = useMyCharacter();
  const tonight = useTonightsMemories();
  const visible = data.notes.filter((n) => canSeeNote(viewer, n));
  const stage = tableStage(visible, data.episodes, tonight.length);
  const [moment, skipMoment] = useMomentPrompt(stage);
  const stats = me?.kind === "party" ? (me.sheet?.stats ?? null) : null;
  const sheetTabs = stats ? sheetTabsFor(stats) : [];
  const order: SheetTab[] = ["stats", "actions", "spells"];
  const views: [View, string][] = [
    ["tonight", "Tonight"],
    ...order.flatMap((t) => sheetTabs.filter(([x]) => x === t)),
    ...(stats ? [] : ([["party", "Party"]] as [View, string][])),
  ];
  const [view, setView] = useState<View>("tonight");
  const [sheetTab, setSheetTab] = useState<SheetTab>("stats");
  const shown = views.some(([v]) => v === view) ? view : "tonight";
  const pick = (v: View) => {
    setView(v);
    if (v !== "tonight" && v !== "party") setSheetTab(v);
    document.querySelector("main .overflow-y-auto")?.scrollTo({ top: 0 });
  };
  const onSheet = shown !== "tonight" && shown !== "party";
  // On a phone only the current view shows; on a wide screen everything does.
  const phone = (show: boolean) => !show && "max-lg:hidden";

  return (
    <PageFrame wide>
      <TableHeader className="max-lg:hidden" />
      <TurnStrip className="mt-3 max-lg:hidden" />
      <div className="sticky top-0 z-20 -mx-4 -mt-4 border-b border-line bg-ivory/95 px-4 pt-0.5 pb-1.5 backdrop-blur sm:-mx-8 sm:-mt-6 sm:px-8 lg:hidden">
        <TurnStrip className="mt-1.5 mb-0.5" />
        <VitalsBar onOpen={() => pick("stats")} />
        <div role="tablist" aria-label="At the table" className="flex gap-1 rounded-lg bg-parchment/70 p-0.5">
          {views.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={shown === v}
              onClick={() => pick(v)}
              className={cn("min-h-8 flex-1 rounded-md px-1.5 py-1 font-ledger text-ui tracking-[0.03em]", shown === v ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 lg:mt-5 lg:grid-cols-2 lg:items-start">
        <div className={cn("flex min-h-[calc(var(--dvh)*100-134px-env(safe-area-inset-top))] min-w-0 flex-col max-lg:-mb-6 sm:max-lg:-mb-8 lg:min-h-0", phone(shown === "tonight"))}>
          <TableRecap stage={stage} />
          <NotesPresence stage={stage} />
          <h2 className="eyebrow mt-4 mb-2">Tonight <span className="text-ink-faint">· {new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</span></h2>
          {tonight.length > 0 ? (
            <ul className="space-y-2">
              {tonight.map((n) => <MemoryCard key={n.id} note={n} when="time" />)}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-ui text-ink-soft">
              Nothing jotted yet. When something matters (a name, a clue, a promise), write it below.
            </p>
          )}
          <div className="flex-1" />
          {moment && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-gold/40 bg-gold-wash/40 px-4 py-2.5">
              <Sparkles className="size-4 shrink-0 text-gold-ink" aria-hidden />
              <p className="min-w-0 flex-1 text-ui">
                <strong className="font-semibold">Before you go:</strong> what was your moment tonight? It goes into the episode.
              </p>
              <button type="button" onClick={skipMoment} className="shrink-0 text-sm text-ink-soft hover:text-ink">Not tonight</button>
            </div>
          )}
          <Composer placeholder={moment ? "My moment tonight…" : undefined} onSaved={moment ? skipMoment : undefined} />
        </div>
        <aside className={cn("min-w-0 space-y-6 max-lg:pt-3 lg:sticky lg:top-0 lg:max-h-[calc(var(--dvh)*100-7rem)] lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:thin]", phone(shown !== "tonight"))}>
          <MySheet
            className={cn(phone(onSheet || shown === "party"))}
            headingClassName="max-lg:sr-only"
            tabsClassName="max-lg:hidden"
            tab={sheetTab}
            onTab={setSheetTab}
          />
          <Reference className={cn(phone(shown === "stats" || shown === "party"))} />
        </aside>
      </div>
    </PageFrame>
  );
}

const MOMENT_KEY = (notesId: string) => `unrooted-kin:moment-skipped:${notesId}`;

/**
 * Once tonight's notes are finished, each player is asked once for their moment of the night;
 * it's an ordinary memory, so it reaches the episode with the rest. Gone once they've jotted
 * anything since the notes closed, or said "Not tonight". Returns the finished notes' id.
 */
function useMomentPrompt(stage: TableStage): [string | null, () => void] {
  const data = useCampaign();
  const { viewer } = useSession();
  const tonight = useTonightsMemories();
  const [skipped, setSkipped] = useState<string | null>(null);
  const done = stage === "after" ? finishedTonight(data.notes.filter((n) => canSeeNote(viewer, n)), data.episodes).at(-1) : undefined;
  const id = done?.id ?? null;
  const skip = () => {
    if (!id) return;
    localStorage.setItem(MOMENT_KEY(id), "1");
    setSkipped(id);
  };
  if (!done || !id || skipped === id || localStorage.getItem(MOMENT_KEY(id))) return [null, skip];
  const closed = lastWritten(done);
  if (tonight.some((n) => isOwnNote(viewer, n) && n.createdAt > closed)) return [null, skip];
  return [id, skip];
}

/** Who's taking tonight's notes, or (for the DM) a way to start them; after, that they're done. */
function NotesPresence({ stage }: { stage: TableStage }) {
  const data = useCampaign();
  const { viewer, canEdit } = useSession();
  const visible = data.notes.filter((n) => canSeeNote(viewer, n));
  const open = openNotes(visible, data.episodes);
  const who = (n: (typeof open)[number]) =>
    (n.authorCharacterId && data.characters.find((c) => c.id === n.authorCharacterId)?.name.split(" ")[0]) || n.authorName || "The note taker";

  if (open.length)
    return (
      <ul className="space-y-2">
        {open.map((n) => (
          <li key={n.id}>
            <Link to={`/session/notes/${n.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-card px-4 py-2.5 hover:border-forest">
              <BookOpenText className="size-4 shrink-0 text-forest" />
              <span className="min-w-0 flex-1 text-ui">
                {isOwnNote(viewer, n) ? <strong className="font-semibold">Your notes</strong> : <><strong className="font-semibold">{who(n)}</strong> is taking tonight's notes</>}
                <span className="text-ink-faint"> · {wordCount(n.body).toLocaleString()} words</span>
              </span>
              <span className="text-sm font-medium text-forest">{isOwnNote(viewer, n) ? "Keep writing" : "Read"}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  if (stage === "after") {
    const done = finishedTonight(visible, data.episodes).at(-1);
    return (
      <p className="rounded-xl border border-forest/30 bg-forest-wash/40 px-4 py-2.5 text-ui text-forest-deep">
        Tonight's notes are finished{done ? ` (${wordCount(done.body).toLocaleString()} words)` : ""}.{" "}
        {canEdit ? "Sort them into an episode from the banner above." : "Thanks for playing: they become the next episode in the Journal."}
      </p>
    );
  }
  if (!canEdit) return null;
  return (
    <div>
      <Button variant="ghost" size="sm" asChild>
        <Link to="/session/notes"><NotebookPen /> Take tonight's notes</Link>
      </Button>
    </div>
  );
}

/** Pinned to the bottom of the screen once the feed is long, so a memory is one tap away. */
function Composer({ placeholder, onSaved }: { placeholder?: string; onSaved?: () => void }) {
  const data = useCampaign();
  const { user, characterId } = useSession();
  const m = useCampaignMutations();
  const here = useWhereTheKinAre();
  const [body, setBody] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // Who it's from and "Only me" show while writing (or while a private note is set up).
  const active = focused || !!body || isPrivate;

  // One line until there's more to say, then it grows with the text (to a point).
  useLayoutEffect(() => {
    const t = field.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight + 2, 168)}px`;
  }, [body]);

  async function jot(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await m.upsert(
        "notes",
        [
          newMemory(
            { body, locationId: here?.id ?? null, private: isPrivate },
            { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId },
          ),
        ],
        isPrivate ? "Saving private note…" : "Saving…",
      );
      setBody("");
      onSaved?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={jot}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className="sticky bottom-0 z-10 -mx-1 mt-4 border-t border-line bg-ivory/95 px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      {active && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <WritingAs />
          <label className="flex items-center gap-1.5 text-sm text-ink-soft">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="accent-[var(--color-forest)]" />
            <Lock className="size-3.5" /> Only me
          </label>
        </div>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={field}
          aria-label="Jot a memory"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) jot(e as unknown as FormEvent);
          }}
          placeholder={placeholder ?? (here ? `Jot it down (${here.name})…` : "Jot it down…")}
          rows={1}
          className="min-h-11 flex-1 resize-none overflow-y-auto rounded-[22px] px-4 py-1.5 font-hand text-xl leading-snug max-md:text-xl"
        />
        <Button type="submit" variant="primary" disabled={busy || !body.trim()} aria-label="Save memory" className="size-11 rounded-full p-0">
          <Send />
        </Button>
      </div>
    </form>
  );
}
