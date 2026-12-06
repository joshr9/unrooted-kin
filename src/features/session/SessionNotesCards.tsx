// Session notes on other pages: the card at the table (start, continue or read tonight's notes)
// and the banner that offers finished notes for sorting into an episode.
import { BookOpenText, NotebookPen, Wand2 } from "lucide-react";
import { Link } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { canSeeNote, isOwnNote } from "@/domain/access";
import type { CampaignData, Note } from "@/domain/schema";
import { lastWritten, notesToSort, openNotes, wordCount } from "@/domain/sessionNotes";
import { cn } from "@/lib/utils";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
const authorOf = (data: CampaignData, n: Note) =>
  (n.authorCharacterId && data.characters.find((c) => c.id === n.authorCharacterId)?.name.split(" ")[0]) || n.authorName || "The note taker";

/** At the table: tonight's notes being written, and a way to start your own. */
export function SessionNotesCard() {
  const data = useCampaign();
  const { viewer } = useSession();
  const open = openNotes(data.notes, data.episodes).filter((n) => canSeeNote(viewer, n));
  const mine = open.find((n) => isOwnNote(viewer, n));
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-[22px] font-semibold">Session notes</h2>
        <Button variant={mine ? "secondary" : "primary"} size="sm" asChild>
          <Link to="/session/notes"><NotebookPen /> {mine ? "Keep writing" : "Start tonight's notes"}</Link>
        </Button>
      </div>
      <p className="text-[13px] text-ink-soft">The full write-up of tonight, by whoever is taking notes. Saved as they type; sorted into an episode afterwards.</p>
      {open.length > 0 && (
        <ul className="mt-3 space-y-2">
          {open.map((n) => (
            <li key={n.id}>
              <Link to={`/session/notes/${n.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3.5 py-2.5 hover:border-forest">
                <BookOpenText className="size-4 shrink-0 text-forest" />
                <span className="min-w-0 flex-1">
                  <span className="block font-book text-[16px] font-semibold">{isOwnNote(viewer, n) ? "Your notes" : `${authorOf(data, n)}'s notes`}</span>
                  <span className="block text-[12.5px] text-ink-faint">
                    Writing · {wordCount(n.body).toLocaleString()} words · saved {time(lastWritten(n))}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** For editors: finished notes waiting to become an episode. Renders nothing when there are none. */
export function SortNotesBanner({ className }: { className?: string }) {
  const data = useCampaign();
  const { canEdit, viewer } = useSession();
  if (!canEdit) return null;
  const ready = notesToSort(data.notes, data.episodes).filter((n) => canSeeNote(viewer, n));
  if (!ready.length) return null;
  const next = Math.max(0, ...data.episodes.map((e) => e.order)) + 1;
  return (
    <div className={cn("space-y-2", className)}>
      {ready.map((n) => (
        <div key={n.id} role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gold/50 bg-gold-wash px-4 py-2.5">
          <Wand2 className="size-4 shrink-0 text-gold-ink" />
          <span className="min-w-0 flex-1 text-[14px] text-ink">
            <strong className="font-semibold">Sort tonight's notes.</strong> {isOwnNote(viewer, n) ? "Your" : `${authorOf(data, n)}'s`} notes from {day(n.createdAt)} ({wordCount(n.body).toLocaleString()} words)
            {n.status === "done" ? " are finished" : " have gone quiet"} and ready to become an episode.
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="ghost" asChild><Link to={`/session/notes/${n.id}`}>Read</Link></Button>
            <Button size="sm" variant="primary" asChild><Link to={`/journal/new?notes=${n.id}`}>Sort into Episode {next}</Link></Button>
          </span>
        </div>
      ))}
    </div>
  );
}
