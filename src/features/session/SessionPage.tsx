import { Lock, Map as MapIcon, Send } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations, useImageUrl } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar, UserNoteMark } from "@/components/campaign";
import { ThreadStrip } from "@/components/ThreadStrip";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Note as NoteSchema } from "@/domain/schema";
import { indexEpisodes } from "@/domain/timeline";
import { cn, uniqueId } from "@/lib/utils";
import { PageFrame, PreviouslyOn } from "../journal/JournalPage";

/** One screen for the table: the recap, where we are, and a quick way to jot things down. */
export function SessionPage() {
  const data = useCampaign();
  const { user } = useSession();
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

  const today = new Date().toDateString();
  const tonight = data.notes
    .filter((n) => new Date(n.createdAt).toDateString() === today)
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
          NoteSchema.parse({
            id: uniqueId(`note-${Date.now().toString(36)}`, new Set(data.notes.map((n) => n.id))),
            origin: "user",
            body: body.trim(),
            authorName: localStorage.getItem("unrooted-kin:author") || user?.email || "",
            authorId: user?.id ?? null,
            locationId: here?.id ?? null,
            episodeId: null,
            private: isPrivate,
            createdAt: new Date().toISOString(),
          }),
        ],
        "Saving…",
      );
      setBody("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame wide>
      <p className="eyebrow">Session</p>
      <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">At the table</h1>
      <div className="mt-2">
        <PreviouslyOn compact />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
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
            <h2 className="font-serif text-[22px] font-semibold">Jot it down</h2>
            <p className="text-[13px] text-ink-soft">Quick memories during play{here ? `, filed under ${here.name}` : ""}. Tidy them up or move them later.</p>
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
                {tonight.map((n) => (
                  <li key={n.id} className={cn("rounded-xl border p-3", n.private ? "border-plum/40 bg-plum-wash/50" : "border-gold/40 bg-gold-wash/40")}>
                    <div className="flex items-center justify-between gap-2">
                      <UserNoteMark private={n.private} />
                      <span className="text-[11.5px] text-ink-faint">
                        {n.authorName || "A player"} · {new Date(n.createdAt).toLocaleTimeString(undefined, { timeStyle: "short" })}
                      </span>
                    </div>
                    <p className="mt-1 font-hand text-[20px] leading-snug whitespace-pre-wrap">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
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
