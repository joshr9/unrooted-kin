import { BookOpenText, Lock, NotebookPen, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { canSeeNote, isOwnNote } from "@/domain/access";
import { finishedTonight, openNotes, tableStage, wordCount, type TableStage } from "@/domain/sessionNotes";
import { PageFrame } from "../journal/JournalPage";
import { cn } from "@/lib/utils";
import { MemoryCard, newMemory, useMyCharacter, WritingAs } from "../memories/memories";
import { NoteTakerTable } from "./SessionNotesPage";
import { MySheet, Reference, TableHeader, TableRecap, useTableRefresh, useTonightsMemories, useWhereTheKinAre, VitalsBar } from "./table";

/**
 * At the table, each role gets one job. The note taker's page is her notes; everyone else
 * jots memories into tonight's feed, with the composer always in reach.
 */
export function SessionPage() {
  const { role } = useSession();
  useTableRefresh();
  return role === "editor" ? <NoteTakerTable /> : <CaptureTable />;
}

type View = "tonight" | "sheet" | "party";

/**
 * Players' view of the table. On a phone it's three views (tonight's feed, your sheet, the
 * party) under a bar of your vitals that stays put; switching keeps a half-written memory. On a
 * wide screen the feed and a sticky column with your sheet sit side by side.
 */
function CaptureTable() {
  const data = useCampaign();
  const { viewer } = useSession();
  const me = useMyCharacter();
  const tonight = useTonightsMemories();
  const visible = data.notes.filter((n) => canSeeNote(viewer, n));
  const stage = tableStage(visible, data.episodes, tonight.length);
  const [view, setView] = useState<View>("tonight");
  const views: [View, string][] = [["tonight", "Tonight"], ...(me?.kind === "party" ? ([["sheet", "My sheet"]] as [View, string][]) : []), ["party", "Party"]];
  const shown = views.some(([v]) => v === view) ? view : "tonight";
  // Hidden rather than unmounted on a phone, so the composer keeps what's being written.
  const only = (v: View) => shown !== v && "max-lg:hidden";
  const openSheet = () => {
    setView("sheet");
    requestAnimationFrame(() => document.getElementById("my-sheet")?.scrollIntoView({ block: "start" }));
  };

  return (
    <PageFrame wide>
      <TableHeader />
      <div className="sticky top-0 z-20 -mx-4 mt-2 border-b border-line bg-ivory/95 px-4 pb-2 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
        <VitalsBar onOpen={openSheet} />
        <div role="tablist" aria-label="At the table" className="mt-1 flex gap-1 rounded-lg bg-parchment/70 p-1">
          {views.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={shown === v}
              onClick={() => setView(v)}
              className={cn("flex-1 rounded-md px-2 py-1.5 font-ledger text-[14px] tracking-[0.04em]", shown === v ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <TableRecap stage={stage} className={cn(only("tonight"))} />

      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start">
        <div className={cn("flex min-w-0 flex-col", only("tonight"))}>
          <NotesPresence stage={stage} />
          <h2 className="eyebrow mt-4 mb-2">Tonight</h2>
          {tonight.length > 0 ? (
            <ul className="space-y-2">
              {tonight.map((n) => <MemoryCard key={n.id} note={n} when="time" />)}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-[14px] text-ink-soft">
              Nothing jotted yet. When something matters (a name, a clue, a promise), write it below.
            </p>
          )}
          <Composer />
        </div>
        <aside className="min-w-0 space-y-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:thin]">
          <MySheet id="my-sheet" className={cn("scroll-mt-32", only("sheet"))} />
          <Reference className={cn(only("party"))} />
        </aside>
      </div>
    </PageFrame>
  );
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
              <span className="min-w-0 flex-1 text-[14px]">
                {isOwnNote(viewer, n) ? <strong className="font-semibold">Your notes</strong> : <><strong className="font-semibold">{who(n)}</strong> is taking tonight's notes</>}
                <span className="text-ink-faint"> · {wordCount(n.body).toLocaleString()} words</span>
              </span>
              <span className="text-[13px] font-medium text-forest">{isOwnNote(viewer, n) ? "Keep writing" : "Read"}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  if (stage === "after") {
    const done = finishedTonight(visible, data.episodes).at(-1);
    return (
      <p className="rounded-xl border border-forest/30 bg-forest-wash/40 px-4 py-2.5 text-[14px] text-forest-deep">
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
function Composer() {
  const data = useCampaign();
  const { user, characterId } = useSession();
  const m = useCampaignMutations();
  const here = useWhereTheKinAre();
  const [body, setBody] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);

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
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={jot}
      className="sticky bottom-0 z-10 -mx-1 mt-4 border-t border-line bg-ivory/95 px-1 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <WritingAs />
        <label className="flex items-center gap-1.5 text-[13px] text-ink-soft">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="accent-[var(--color-forest)]" />
          <Lock className="size-3.5" /> Only me
        </label>
      </div>
      <div className="flex items-end gap-2">
        <Textarea
          aria-label="Jot a memory"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) jot(e as unknown as FormEvent);
          }}
          placeholder={here ? `Jot it down (filed under ${here.name})…` : "Jot it down…"}
          rows={2}
          className="min-h-14 flex-1 font-hand text-[20px] leading-snug"
        />
        <Button type="submit" variant="primary" disabled={busy || !body.trim()} aria-label="Save memory">
          <Send /> <span className="max-sm:hidden">Save</span>
        </Button>
      </div>
    </form>
  );
}
