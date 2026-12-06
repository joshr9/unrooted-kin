import { Check, ClipboardCopy, Lock, Map as MapIcon, Send } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations, useImageUrl } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { ThreadStrip } from "@/components/ThreadStrip";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { canSeeNote, isTonight, memoriesAsText, tonightsSharedMemories } from "@/domain/access";
import { isMemory } from "@/domain/sessionNotes";
import { indexEpisodes } from "@/domain/timeline";
import { PageFrame, PreviouslyOn } from "../journal/JournalPage";
import { MemoryCard, newMemory, WritingAs } from "../memories/memories";
import { SessionNotesCard, SortNotesBanner } from "./SessionNotesCards";

/** One screen for the table: the recap, where we are, and a quick way to jot things down. */
export function SessionPage() {
  const data = useCampaign();
  const { user, viewer, canEdit, characterId } = useSession();
  const m = useCampaignMutations();
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const world = data.maps.find((x) => x.kind === "world");
  const art = useImageUrl(world?.imagePath);

  // Where the Kin are: the latest recorded stop that has a place on the map.
  const here = useMemo(() => {
    const vs = [...data.visits].sort((a, b) => (index.get(b.episodeId)! - index.get(a.episodeId)!) || b.sequence - a.sequence);
    for (const v of vs) {
      const l = data.locations.find((x) => x.id === v.locationId);
      if (l?.position) return l;
    }
    return null;
  }, [data, index]);

  // Tonight's notes: everything written in the last few hours that I'm allowed to see.
  const tonight = data.notes
    .filter((n) => isMemory(n) && n.origin === "user" && isTonight(n.createdAt) && canSeeNote(viewer, n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Threads with the most recent beats.
  const threads = data.lore
    .filter((l) => l.kind === "thread" && l.facts.length)
    .map((l) => ({ l, latest: Math.max(...l.facts.map((f) => index.get(f.episodeId ?? "") ?? 0)) }))
    .sort((a, b) => b.latest - a.latest)
    .slice(0, 3);
  const party = data.characters.filter((c) => c.kind === "party");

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
    <PageFrame wide>
      <EditorialHeader title="At the table" />
      <SortNotesBanner className="mt-3" />
      <div className="mt-2">
        <PreviouslyOn compact />
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <SessionNotesCard />
          {here && world && (
            <Link to={`/?loc=${here.id}`} className="group relative block h-56 overflow-hidden rounded-2xl border border-line">
              {art.data && (
                <div
                  className="absolute inset-0 bg-cover transition-transform duration-500 group-hover:scale-105"
                  style={{ backgroundImage: `url(${art.data})`, backgroundSize: "300%", backgroundPosition: `${here.position!.x * 100}% ${here.position!.y * 100}%` }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2a2925] px-3 py-1 font-serif text-[13px] font-semibold tracking-wider text-[#f6e7bf] shadow-[0_0_0_2px_#eac76c,0_6px_14px_rgb(0_0_0/.5)]">
                THE KIN
              </span>
              <span className="absolute bottom-3 left-4 flex items-center gap-2 font-book text-[20px] font-semibold text-white">
                <MapIcon className="size-5" /> {here.name}
              </span>
            </Link>
          )}

          <section className="rounded-2xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-[22px] font-semibold">Jot it down</h2>
              <WritingAs />
            </div>
            <p className="text-[13px] text-ink-soft">
              Quick memories during play{here ? `, filed under ${here.name}` : ""}. Shared with the party unless you tick Only me. Tidy them up later.
            </p>
            <form onSubmit={jot} className="mt-3 space-y-2">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) jot(e as unknown as FormEvent);
                }}
                placeholder="Bobby knows where the pond is…"
                rows={3}
                className="font-hand text-[21px] leading-snug"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="accent-[var(--color-forest)]" />
                  <Lock className="size-3.5" /> Only me
                </label>
                <Button type="submit" variant="primary" disabled={busy || !body.trim()}>
                  <Send /> Save <span className="hidden text-[11px] opacity-70 sm:inline">⌘↵</span>
                </Button>
              </div>
            </form>
            {tonight.length > 0 && (
              <ul className="mt-4 space-y-2">
                {tonight.map((n) => <MemoryCard key={n.id} note={n} when="time" />)}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {canEdit && <ForTheWriteUp />}
          <section>
            <h2 className="eyebrow mb-2">The party</h2>
            <div className="flex flex-wrap gap-2">
              {party.map((c) => (
                <Link key={c.id} to={`/characters/${c.id}`} className="flex items-center gap-2 rounded-full border border-line bg-card py-1 pr-3 pl-1 hover:border-forest">
                  <CharacterAvatar character={c} size={28} />
                  <span className="font-book text-[15px] font-medium">{c.name.split(" ")[0]}</span>
                </Link>
              ))}
            </div>
          </section>
          <section>
            <h2 className="eyebrow mb-2">Threads in motion</h2>
            <ul className="space-y-3">
              {threads.map(({ l }) => (
                <li key={l.id} className="rounded-xl border border-line bg-panel p-3.5">
                  <Link to={`/lore/${l.id}`} className="font-book text-[17px] font-semibold hover:text-forest">{l.title}</Link>
                  <ThreadStrip beats={l.facts} episodes={data.episodes} compact className="mt-2" />
                  <p className="mt-1.5 line-clamp-2 text-[13px] text-ink-soft">
                    {[...l.facts].sort((a, b) => (index.get(b.episodeId ?? "") ?? 0) - (index.get(a.episodeId ?? "") ?? 0))[0]?.text}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </PageFrame>
  );
}

/**
 * Note-taker view: every player's shared memories from tonight in one list, oldest first, with
 * a copy button for folding them into the official write-up (Journal → Add episode).
 */
function ForTheWriteUp() {
  const data = useCampaign();
  const list = tonightsSharedMemories(data.notes);
  const [copied, setCopied] = useState(false);
  const text = memoriesAsText(list, {
    character: (id) => data.characters.find((c) => c.id === id)?.name,
    place: (id) => data.locations.find((l) => l.id === id)?.name,
  });
  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <section className="rounded-2xl border border-forest/30 bg-forest-wash/40 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="eyebrow">For the write-up</h2>
        <span className="text-[12px] text-ink-faint">{list.length} shared tonight</span>
      </div>
      {list.length === 0 ? (
        <p className="mt-2 text-[13px] text-ink-soft">Players' shared memories from tonight collect here, ready to fold into the episode notes.</p>
      ) : (
        <>
          <ul className="mt-2 space-y-2">{list.map((n) => <MemoryCard key={n.id} note={n} when="time" size="sm" />)}</ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={copy}>{copied ? <Check /> : <ClipboardCopy />} {copied ? "Copied" : "Copy as text"}</Button>
            <Button size="sm" variant="ghost" asChild><Link to="/journal/new?memories=tonight">Start the episode write-up</Link></Button>
          </div>
        </>
      )}
    </section>
  );
}
