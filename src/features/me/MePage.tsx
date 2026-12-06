import { Lock, Send, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { CertaintyBadge, CharacterAvatar, EpisodeTag } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { ThreadStrip } from "@/components/ThreadStrip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { isOwnNote } from "@/domain/access";
import { isMemory } from "@/domain/sessionNotes";
import { indexEpisodes } from "@/domain/timeline";
import { cn } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { MemoryCard, newMemory, useMyCharacter } from "../memories/memories";
import { CharacterChoices } from "./CharacterPicker";

type Filter = "all" | "shared" | "private";

/** My character: who I play, what's happened to them, and every memory I've written. */
export function MePage() {
  const data = useCampaign();
  const { viewer, user, characterId } = useSession();
  const me = useMyCharacter();
  const m = useCampaignMutations();
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const [changing, setChanging] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [body, setBody] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const [busy, setBusy] = useState(false);

  const mine = data.notes
    .filter((n) => isMemory(n) && n.origin === "user" && isOwnNote(viewer, n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = mine.filter((n) => filter === "all" || (filter === "private") === n.private);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await m.upsert(
        "notes",
        [newMemory({ body, private: isPrivate }, { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId })],
        isPrivate ? "Saving private note…" : "Saving memory…",
      );
      setBody("");
    } finally {
      setBusy(false);
    }
  }

  const ord = (id: string | null) => (id ? (index.get(id) ?? 0) : Infinity);
  const moments = me ? [...me.facts].sort((a, b) => ord(a.episodeId) - ord(b.episodeId)) : [];
  const encounters = me
    ? data.events.filter((e) => e.characterIds.includes(me.id)).sort((a, b) => ord(b.episodeId) - ord(a.episodeId) || b.sequence - a.sequence)
    : [];
  const threads = me
    ? data.lore.filter((l) => l.kind === "thread" && (l.characterIds.includes(me.id) || l.facts.some((f) => f.characterIds.includes(me.id))))
    : [];
  const char = (id: string) => data.characters.find((c) => c.id === id);
  const episode = (id: string | null) => data.episodes.find((e) => e.id === id);

  return (
    <PageFrame wide>
      {!me ? (
        <section className="max-w-2xl">
          <EditorialHeader title="Who do you play?" intro="Your memories carry your character's name and portrait." />
          <div className="mt-4">
            <CharacterChoices />
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-start gap-4 sm:gap-5">
          <CharacterAvatar character={me} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-[24px] leading-tight font-semibold sm:text-[28px]">{me.name}</h1>
            {me.aliases.length > 0 && <p className="text-[14px] text-ink-soft italic">Also: {me.aliases.join(" · ")}</p>}
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{me.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" asChild><Link to={`/characters/${me.id}`}>Full character page</Link></Button>
              <Button size="sm" variant="ghost" onClick={() => setChanging(true)}><UserRound /> Not you?</Button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-8">
          <section className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="font-serif text-[22px] font-semibold">Quick note</h2>
            <form onSubmit={save} className="mt-2 space-y-2">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(e as unknown as FormEvent);
                }}
                placeholder="A theory, a secret, something to ask the DM…"
                rows={3}
                aria-label="Quick note"
                className="font-hand text-[21px] leading-snug"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="accent-[var(--color-forest)]" />
                  <Lock className="size-3.5" /> Only me
                </label>
                <Button type="submit" variant="primary" disabled={busy || !body.trim()}><Send /> Save</Button>
              </div>
            </form>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-[26px] font-semibold">My memories <span className="text-[16px] font-normal text-ink-faint">{mine.length}</span></h2>
              <div role="tablist" aria-label="Show" className="flex rounded-full border border-line bg-card p-0.5 text-[12.5px]">
                {(["all", "shared", "private"] as const).map((f) => (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={filter === f}
                    onClick={() => setFilter(f)}
                    className={cn("rounded-full px-3 py-1 capitalize", filter === f ? "bg-forest text-white" : "text-ink-soft hover:text-ink")}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="text-[13.5px] text-ink-faint">
                {mine.length === 0 ? "Nothing yet. Add a memory from any place, person or lore page, or jot one down in Session mode." : "None of these."}
              </p>
            ) : (
              <ul className="space-y-2">{shown.map((n) => <MemoryCard key={n.id} note={n} />)}</ul>
            )}
          </section>
        </div>

        {me && (
          <aside className="space-y-6">
            <section>
              <h3 className="eyebrow mb-2">Key moments</h3>
              {moments.length > 0 ? (
                <ol className="space-y-2 border-l border-line pl-4">
                  {moments.map((f) => (
                    <li key={f.id} className="relative">
                      <span className="absolute top-2 -left-[21px] size-2.5 rounded-full bg-forest" />
                      <EpisodeTag episode={episode(f.episodeId)} />
                      <p className="text-[13.5px]">{f.text} {f.certainty !== "fact" && <CertaintyBadge certainty={f.certainty} />}</p>
                    </li>
                  ))}
                </ol>
              ) : encounters.length > 0 ? (
                <ol className="space-y-1.5">
                  {encounters.slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <EpisodeTag episode={episode(e.episodeId)} />
                      <p className="text-[13.5px] font-medium">{e.title}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[13px] text-ink-faint">Nothing recorded yet.</p>
              )}
            </section>
            {me.relationships.length > 0 && (
              <section>
                <h3 className="eyebrow mb-2">Bonds</h3>
                <ul className="space-y-1.5">
                  {me.relationships.map((r) => {
                    const other = char(r.characterId);
                    return other ? (
                      <li key={r.characterId}>
                        <Link to={`/characters/${other.id}`} className="flex items-center gap-2 text-[13.5px] hover:text-forest">
                          <CharacterAvatar character={other} size={26} />
                          <span><span className="font-medium">{other.name}</span> <span className="text-ink-faint">— {r.label}</span></span>
                        </Link>
                      </li>
                    ) : null;
                  })}
                </ul>
              </section>
            )}
            {threads.length > 0 && (
              <section>
                <h3 className="eyebrow mb-2">Threads</h3>
                <ul className="space-y-3">
                  {threads.map((l) => (
                    <li key={l.id} className="rounded-xl border border-line bg-panel p-3">
                      <Link to={`/lore/${l.id}`} className="font-book text-[16px] font-semibold hover:text-forest">{l.title}</Link>
                      <ThreadStrip beats={l.facts} episodes={data.episodes} compact className="mt-2" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>

      {changing && (
        <Dialog open onOpenChange={setChanging}>
          <DialogContent title="Who do you play?">
            <div className="mt-4"><CharacterChoices onPicked={() => setChanging(false)} /></div>
          </DialogContent>
        </Dialog>
      )}
    </PageFrame>
  );
}
