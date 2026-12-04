import { ArrowLeft, ArrowRight, Flag, MapPin, Pencil, Plus, ScrollText, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Markdown from "react-markdown";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { Episode as EpisodeSchema } from "@/domain/schema";
import { useSession } from "@/app/session";
import { CertaintyBadge, CharacterAvatar, EpisodeTag, UserNoteMark } from "@/components/campaign";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { cn, matches } from "@/lib/utils";
import { parseNotes } from "@/domain/parseNotes";
import { epName } from "@/domain/labels";

export function PageFrame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className={`mx-auto px-4 py-6 sm:px-8 sm:py-8 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>{children}</div>
    </div>
  );
}

/** Edit an episode's title and summary, or delete it (with its notes, route and events). */
function EpisodeEditButton({ episodeId }: { episodeId: string }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const ep = data.episodes.find((e) => e.id === episodeId)!;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(ep.title);
  const [summary, setSummary] = useState(ep.summary);
  const [confirm, setConfirm] = useState(false);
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
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Pencil /> Edit</Button>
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

/** A recap for the start of a session: the last two episodes and where the Kin are now. */
export function PreviouslyOn({ compact }: { compact?: boolean }) {
  const data = useCampaign();
  const eps = [...data.episodes].sort((a, b) => b.order - a.order).slice(0, 2).reverse();
  const last = eps[eps.length - 1];
  if (!last) return null;
  const lastStop = [...data.visits]
    .filter((v) => v.episodeId === last.id)
    .sort((a, b) => b.sequence - a.sequence)[0];
  const where = lastStop ? data.locations.find((l) => l.id === lastStop.locationId) : undefined;
  return (
    <section className={cn("mt-6 overflow-hidden rounded-2xl border border-gold/40 bg-gradient-to-br from-gold-wash/80 to-panel", compact && "mt-0")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gold/30 px-5 pt-4 pb-2">
        <h2 className="flex items-center gap-2 font-serif text-[20px] font-semibold"><ScrollText className="size-5 text-gold-ink" /> Previously on…</h2>
        {where && (
          <Link to={`/?loc=${where.id}`} className="text-[13px] text-ink-soft hover:text-forest">
            The Kin are in <span className="font-book font-semibold text-ink">{where.name}</span>
          </Link>
        )}
      </div>
      <ol className="grid gap-4 px-5 py-4 sm:grid-cols-2">
        {eps.map((e) => (
          <li key={e.id}>
            <Link to={`/journal/${e.id}`} className="group block">
              <EpisodeTag episode={e} />
              <p className="font-book text-[18px] leading-snug font-semibold group-hover:text-forest">{e.title}</p>
              <p className="mt-0.5 line-clamp-3 text-[14px] text-ink-soft">{e.summary}</p>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function JournalPage() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const [q, setQ] = useState("");
  const texts = useMemo(() => new Map(data.episodeTexts.map((t) => [t.episodeId, t.text])), [data.episodeTexts]);
  const episodes = useMemo(
    () =>
      [...data.episodes]
        .sort((a, b) => a.order - b.order)
        .filter((e) => matches(q, e.title, e.label, e.summary) || (q.trim().length > 2 && matches(q, texts.get(e.id)))),
    [data.episodes, q, texts],
  );
  const fullTextHit = (id: string) => q.trim().length > 2 && !matches(q, ...[data.episodes.find((e) => e.id === id)?.title]) && matches(q, texts.get(id));

  return (
    <PageFrame>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Journal</p>
          <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">The Campaign</h1>
          <p className="mt-1 max-w-2xl text-[14px] text-ink-soft">
            {data.episodes.length} sessions in order. Summaries are short; the full original notes are one click away.
          </p>
        </div>
        {canEdit && (
          <Link to="/journal/new" className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest px-4 text-[14px] font-medium text-white shadow-sm hover:bg-forest-deep">
            <Plus className="size-4" /> Add episode
          </Link>
        )}
      </div>
      <PreviouslyOn />
      <label className="mt-5 flex max-w-md items-center gap-2">
        <Search className="size-4 text-ink-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, summaries and the full notes…" aria-label="Search episodes" />
      </label>

      <ol className="mt-6 space-y-2.5">
        {episodes.length === 0 && <EmptyState title="No episodes match" />}
        {episodes.map((e) => (
          <li key={e.id}>
            <Link to={`/journal/${e.id}`} className="group flex gap-4 rounded-xl border border-line bg-panel p-4 transition-colors hover:border-line-strong">
              <span className="w-10 shrink-0 pt-0.5 text-right font-serif text-[26px] leading-none font-semibold text-ink-faint tabular-nums group-hover:text-forest">
                {e.number ?? "—"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-book text-[20px] leading-snug font-semibold">{e.title}</span>
                  {e.flags.length > 0 && <Badge tone="gold" title={e.flags.join(" ")}><Flag /> label note</Badge>}
                  {fullTextHit(e.id) && <Badge tone="sky">in full notes</Badge>}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-[13.5px] text-ink-soft">{e.summary}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </PageFrame>
  );
}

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

export function EpisodePage() {
  const { episodeId } = useParams();
  const data = useCampaign();
  const { canEdit } = useSession();
  const { hash } = useLocation();
  const episodes = useMemo(() => [...data.episodes].sort((a, b) => a.order - b.order), [data.episodes]);
  const ep = episodes.find((e) => e.id === episodeId);
  const text = data.episodeTexts.find((t) => t.episodeId === episodeId);

  const line = hash.startsWith("#L") ? Number(hash.slice(2)) : null;
  useEffect(() => {
    if (line) document.getElementById("passage-target")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [line, episodeId]);

  // Split original text into paragraphs, tracking source line numbers so passage links can land.
  const paragraphs = useMemo(() => {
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
  }, [text]);
  if (!ep) return <PageFrame><EmptyState title="Episode not found" /></PageFrame>;
  const idx = episodes.indexOf(ep);
  const prev = episodes[idx - 1];
  const next = episodes[idx + 1];

  const events = data.events.filter((e) => e.episodeId === ep.id).sort((a, b) => a.sequence - b.sequence);
  const visits = data.visits.filter((v) => v.episodeId === ep.id).sort((a, b) => a.sequence - b.sequence);
  const charIds = new Set(events.flatMap((e) => e.characterIds));
  const loreIds = new Set(events.flatMap((e) => e.loreIds));
  for (const l of data.lore) if (l.facts.some((f) => f.episodeId === ep.id)) loreIds.add(l.id);
  const people = data.characters.filter((c) => charIds.has(c.id));
  const lore = data.lore.filter((l) => loreIds.has(l.id));
  const notes = data.notes.filter((n) => n.episodeId === ep.id);
  const loc = (id: string | null) => data.locations.find((l) => l.id === id);

  const targetIndex = line ? paragraphs.findLastIndex((p) => p.line <= line) : -1;

  return (
    <PageFrame wide>
      <Link to="/journal" className="text-[13px] text-ink-faint hover:text-forest">← All episodes</Link>
      <div className="mt-3 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article>
          <EpisodeTag episode={ep} />
          <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">{ep.title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{ep.summary}</p>
          {ep.flags.map((f) => (
            <p key={f} className="mt-2 flex items-start gap-1.5 rounded-lg bg-gold-wash/70 px-3 py-2 text-[12.5px] text-gold-ink">
              <Flag className="mt-0.5 size-3.5 shrink-0" /> {f}
            </p>
          ))}
          <div className="mt-3 flex gap-2">
            <Link to={`/?t=episode&ep=${ep.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-[13px] font-medium text-forest hover:border-forest">
              <MapPin className="size-3.5" /> See on the map
            </Link>
            {canEdit && <EpisodeEditButton episodeId={ep.id} />}
          </div>

          <h2 className="mt-8 mb-1 font-serif text-[24px] font-semibold">Original notes</h2>
          <p className="mb-4 text-[12px] text-ink-faint">
            {ep.sourceFile.split("/").pop()} · heading “{ep.label}” · lines {ep.lineStart}–{ep.lineEnd} · unedited
          </p>
          <div className="notes-prose rounded-2xl border border-line bg-panel px-5 py-5 font-book text-[17px] text-ink sm:px-7">
            {paragraphs.length === 0 && <p className="text-ink-faint">No text recorded.</p>}
            {paragraphs.map((p, i) => (
              <div
                key={p.line}
                id={i === targetIndex ? "passage-target" : `L${p.line}`}
                className={i === targetIndex ? "-mx-3 rounded-lg bg-gold-wash/70 px-3 py-1" : undefined}
              >
                <Markdown skipHtml components={MD_COMPONENTS}>{linkNames(tidy(p.body), data)}</Markdown>
              </div>
            ))}
          </div>

          <nav className="mt-6 flex justify-between gap-3">
            {prev ? (
              <Link to={`/journal/${prev.id}`} className="flex items-center gap-2 text-[13px] text-ink-soft hover:text-forest"><ArrowLeft className="size-4" /> {epName(prev)}: {prev.title}</Link>
            ) : <span />}
            {next && (
              <Link to={`/journal/${next.id}`} className="flex items-center gap-2 text-right text-[13px] text-ink-soft hover:text-forest">{epName(next)}: {next.title} <ArrowRight className="size-4" /></Link>
            )}
          </nav>
        </article>

        <aside className="space-y-6 lg:sticky lg:top-0 lg:self-start">
          {visits.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Route this episode</h3>
              <ol className="space-y-1">
                {visits.map((v) => (
                  <li key={v.id} className="flex items-center gap-2 text-[14px]">
                    <span className="flex size-5 items-center justify-center rounded-full bg-gold-wash text-[11px] font-semibold text-gold-ink">{v.sequence}</span>
                    <Link to={`/?loc=${v.locationId}&t=episode&ep=${ep.id}`} className="font-book text-[17px] font-semibold hover:text-forest">{loc(v.locationId)?.name}</Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {events.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Events</h3>
              <ul className="space-y-2">
                {events.map((e) => (
                  <li key={e.id} className="text-[13.5px]">
                    <a href={e.sourceRefs[0]?.line ? `#L${e.sourceRefs[0].line}` : undefined} className="font-medium hover:text-forest">{e.title}</a>
                    {e.locationId && (
                      <Link to={`/?loc=${e.locationId}`} className="block text-[12px] text-ink-faint hover:text-forest">{loc(e.locationId)?.name}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {people.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">People</h3>
              <div className="flex flex-wrap gap-1.5">
                {people.map((c) => (
                  <Link key={c.id} to={`/characters/${c.id}`} className="flex items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pr-2.5 pl-0.5 text-[12.5px] hover:border-forest">
                    <CharacterAvatar character={c} size={22} /> {c.name}
                  </Link>
                ))}
              </div>
            </section>
          )}
          {lore.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Lore & threads</h3>
              <ul className="space-y-1.5">
                {lore.map((l) => {
                  const beat = l.facts.find((f) => f.episodeId === ep.id);
                  return (
                    <li key={l.id} className="text-[13.5px]">
                      <Link to={`/lore/${l.id}`} className="font-medium hover:text-forest">{l.title}</Link>
                      {beat && <span className="ml-1.5"><CertaintyBadge certainty={beat.certainty} /></span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {notes.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2">Memories</h3>
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg border border-gold/40 bg-gold-wash/40 p-2.5 text-[13px]">
                    <UserNoteMark private={n.private} /> <span className="text-ink-faint">{n.authorName}</span>
                    <p className="mt-1 font-hand text-[19px] leading-snug whitespace-pre-wrap">{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </PageFrame>
  );
}
