import { Lock, Send, UserRound } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { CertaintyBadge, CharacterAvatar, EpisodeTag } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { ThreadStrip } from "@/components/ThreadStrip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { canEditOwnCharacter, isOwnNote } from "@/domain/access";
import { Character as CharacterSchema, type Character, type CharacterSheet } from "@/domain/schema";
import { isMemory } from "@/domain/sessionNotes";
import { indexEpisodes } from "@/domain/timeline";
import { cn } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { MemoryCard, newMemory, useMyCharacter } from "../memories/memories";
import { SheetSection, sheetTabsFor, type SheetTab } from "../characters/SheetSection";
import { VitalsBar } from "../session/table";
import { CharacterChoices } from "./CharacterPicker";

type Filter = "all" | "shared" | "private";
type View = "memories" | "sheet" | "story";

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
  const [view, setView] = useState<View>("memories");
  const [sheetTab, setSheetTab] = useState<SheetTab>("stats");
  const latest = useRef<Character | null>(null);
  latest.current = me;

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

  // The sheet saves onto the newest copy of the character: a refresh can land after other edits.
  const saveSheet = (sheet: CharacterSheet | null, opts: { quiet?: boolean; label?: string } = {}) => {
    const base = latest.current;
    if (!base) return Promise.resolve();
    return m.upsert(
      "characters",
      [CharacterSchema.parse({ ...base, sheet, editedByUser: base.origin === "source" || base.editedByUser })],
      opts.label ?? "Saving sheet…",
      { quiet: opts.quiet },
    );
  };
  const isKin = me?.kind === "party";
  const views: [View, string][] = [["memories", "Memories"], ...(isKin ? ([["sheet", "Sheet"]] as [View, string][]) : []), ["story", "Story"]];
  const shownView = views.some(([v]) => v === view) ? view : "memories";
  // On a phone one view at a time (hidden, not unmounted, so a half-written note stays). On a wide
  // screen memories stay on the left and the right column shows the story or the sheet.
  const phone = (show: boolean) => !show && "max-lg:hidden";
  const onSheet = shownView === "sheet";
  const stats = isKin ? (me?.sheet?.stats ?? null) : null;
  // The right column's tabs on a wide screen: the story, then the sheet's own tabs side by side
  // (one row of tabs, not tabs inside tabs). Without stats yet, one Sheet tab to link it.
  const sideTabs: { key: string; label: string; selected: boolean; pick: () => void }[] = [
    { key: "story", label: "Story", selected: !onSheet, pick: () => setView("story") },
    ...(stats
      ? sheetTabsFor(stats).map(([t, label]) => ({ key: t, label, selected: onSheet && sheetTab === t, pick: () => {
          setView("sheet");
          setSheetTab(t);
        } }))
      : isKin
        ? [{ key: "sheet", label: "Sheet", selected: onSheet, pick: () => setView("sheet") }]
        : []),
  ];
  const openSheet = () => {
    setView("sheet");
    setSheetTab("stats");
    requestAnimationFrame(() => document.getElementById("me-sheet")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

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
          <VitalsBar onOpen={openSheet} className="mt-1 rounded-lg border border-line bg-card px-3 py-1.5 hover:border-forest lg:max-w-xl" />
        </div>
      )}

      {me && (
        <div role="tablist" aria-label="My character" className="sticky top-0 z-20 -mx-4 mt-4 flex gap-1 border-b border-line bg-ivory/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
          {views.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={shownView === v}
              onClick={() => setView(v)}
              className={cn("min-h-8 flex-1 rounded-md px-2 py-1 font-ledger text-[14px] tracking-[0.03em]", shownView === v ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest")}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-8 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className={cn("min-w-0 space-y-8", me && phone(shownView === "memories"))}>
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
          <aside className="min-w-0 space-y-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:thin]">
            {sideTabs.length > 1 && (
              <div role="tablist" aria-label="Story and sheet" className="flex gap-1 rounded-lg bg-parchment/70 p-1 max-lg:hidden">
                {sideTabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={t.selected}
                    onClick={t.pick}
                    className={cn("flex-1 rounded-md px-2 py-1 font-ledger text-[14px] tracking-[0.04em]", t.selected ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest")}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            {isKin && (
              <div id="me-sheet" className={cn("scroll-mt-16", !onSheet && "hidden")}>
                <SheetSection
                  name={me.name}
                  sheet={me.sheet}
                  editable={canEditOwnCharacter(viewer, me.id)}
                  autoRefresh={canEditOwnCharacter(viewer, me.id)}
                  onSave={saveSheet}
                  headingClass="eyebrow mb-2 lg:sr-only"
                  tab={sheetTab}
                  onTab={setSheetTab}
                  tabsClassName="lg:hidden"
                />
              </div>
            )}
            <div className={cn("space-y-6", onSheet ? "hidden" : phone(shownView === "story"))}>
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
            </div>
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
