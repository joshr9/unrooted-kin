// The original notes (unedited, names linked) and the episode edit dialog, shared by the reader.
import { Pencil, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Markdown from "react-markdown";
import { Link, useNavigate } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { epName } from "@/domain/labels";
import { parseNotes } from "@/domain/parseNotes";
import { Episode as EpisodeSchema, type EpisodeText } from "@/domain/schema";
import { cn } from "@/lib/utils";

const ENTITY_HREF = { location: (id: string) => `/?loc=${id}`, character: (id: string) => `/characters/${id}`, lore: (id: string) => `/lore/${id}` };

/**
 * Link the first mention of each known person, place or lore entry in a paragraph.
 * Only the names gain links; the words of the notes are untouched.
 */
function linkNames(md: string, data: Parameters<typeof parseNotes>[1]): string {
  const { spans } = parseNotes(md, data);
  const seen = new Set<string>();
  let out = "";
  let at = 0;
  for (const s of spans) {
    const key = `${s.kind}:${s.id}`;
    if (s.ambiguous || seen.has(key) || s.start < at) continue;
    // Don't link inside existing markdown links or emphasis markers.
    if (/[[\]*_`]/.test(md.slice(Math.max(0, s.start - 1), s.start))) continue;
    seen.add(key);
    out += md.slice(at, s.start) + `[${md.slice(s.start, s.end)}](${ENTITY_HREF[s.kind](s.id)})`;
    at = s.end;
  }
  return out + md.slice(at);
}

const MD_COMPONENTS = {
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) =>
    href?.startsWith("/") ? (
      <Link to={href} className="entity-link">{children}</Link>
    ) : (
      <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>
    ),
};

/** Notes use 3 blank lines between paragraphs and some escaped spaces; tidy for display only. */
function tidy(text: string) {
  return text.replace(/\\\s*\n/g, "\n").replace(/&#x20;/g, " ").replace(/&#xA0;/g, " ").replace(/\n{3,}/g, "\n\n");
}

/** Split the original text into paragraphs, tracking source lines so passage links (#L123) land. */
function paragraphsOf(text: EpisodeText | undefined) {
  if (!text) return [];
  const lines = text.text.split("\n");
  const out: { line: number; body: string }[] = [];
  let buf: string[] = [];
  let startLine = text.lineStart;
  lines.forEach((l, i) => {
    if (l.trim() === "") {
      if (buf.length) out.push({ line: startLine, body: buf.join("\n") });
      buf = [];
      startLine = text.lineStart + i + 1;
    } else {
      if (!buf.length) startLine = text.lineStart + i;
      buf.push(l);
    }
  });
  if (buf.length) out.push({ line: startLine, body: buf.join("\n") });
  return out;
}

export function OriginalNotes({ episodeId, line }: { episodeId: string; line: number | null }) {
  const data = useCampaign();
  const text = data.episodeTexts.find((t) => t.episodeId === episodeId);
  const paragraphs = useMemo(() => paragraphsOf(text), [text]);
  const targetIndex = line ? paragraphs.findLastIndex((p) => p.line <= line) : -1;
  useEffect(() => {
    if (targetIndex >= 0) document.getElementById("passage-target")?.scrollIntoView({ block: "center" });
  }, [targetIndex, episodeId]);

  if (!paragraphs.length) return <p className="text-(--j-faint)">No text recorded.</p>;
  return (
    <div className="j-notes max-w-[66ch] font-book text-[18px] leading-[1.75] text-(--j-body)">
      {paragraphs.map((p, i) => (
        <div
          key={p.line}
          id={i === targetIndex ? "passage-target" : `L${p.line}`}
          className={cn(i === 0 && "drop-cap", i === targetIndex && "-mx-3 rounded-lg bg-(--j-gold-wash) px-3 py-1 outline outline-(--j-gold-line)")}
        >
          <Markdown skipHtml components={MD_COMPONENTS}>{linkNames(tidy(p.body), data)}</Markdown>
        </div>
      ))}
    </div>
  );
}

/** Edit an episode's title and summary, or delete it (with its notes, route and events). */
export function EpisodeEditButton({ episodeId }: { episodeId: string }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const ep = data.episodes.find((e) => e.id === episodeId);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(ep?.title ?? "");
  const [summary, setSummary] = useState(ep?.summary ?? "");
  const [confirm, setConfirm] = useState(false);
  // Gone mid-render: just deleted here (before the page moves on) or by another player.
  if (!ep) return null;
  const save = async () => {
    await m.upsert("episodes", [EpisodeSchema.parse({ ...ep, title, summary, editedByUser: ep.origin === "source" || ep.editedByUser })], "Saving episode…");
    setOpen(false);
  };
  const remove = async () => {
    await m.group(`Deleted ${epName(ep)} “${ep.title}”`, async () => {
      await m.remove("events", data.events.filter((e) => e.episodeId === ep.id).map((e) => e.id));
      await m.remove("visits", data.visits.filter((v) => v.episodeId === ep.id).map((v) => v.id));
      await m.remove("episodeTexts", [ep.id]);
      await m.remove("episodes", [ep.id], "Deleting episode…");
    });
    navigate("/journal");
  };
  return (
    <>
      <button
        type="button"
        className="j-btn j-btn--ghost"
        aria-label="Edit episode"
        onClick={() => {
          setTitle(ep.title);
          setSummary(ep.summary);
          setConfirm(false);
          setOpen(true);
        }}
      >
        <Pencil className="size-3.5" aria-hidden /> <span className="j-hide-mobile">Edit</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Edit ${epName(ep)}`} description={ep.origin === "source" ? "From the notes. Your edits are kept if the notes are re-imported." : "Added in the app."}>
          <div className="space-y-4">
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Summary"><Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} /></Field>
            <div className="flex items-center justify-between gap-2">
              {confirm ? (
                <Button variant="danger" size="sm" onClick={remove}>Delete episode, its route and events</Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}><Trash2 /> Delete</Button>
              )}
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
                <Button variant="primary" onClick={save}>Save</Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
