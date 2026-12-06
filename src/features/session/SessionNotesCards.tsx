// The banner that offers finished session notes for sorting into an episode (Journal and the table).
import { Wand2 } from "lucide-react";
import { Link } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { canSeeNote, isOwnNote } from "@/domain/access";
import type { CampaignData, Note } from "@/domain/schema";
import { notesToSort, wordCount } from "@/domain/sessionNotes";
import { cn } from "@/lib/utils";

const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
const authorOf = (data: CampaignData, n: Note) =>
  (n.authorCharacterId && data.characters.find((c) => c.id === n.authorCharacterId)?.name.split(" ")[0]) || n.authorName || "The note taker";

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
