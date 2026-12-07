// `/lore`: the B+ Chronicle board. Every lore entry is a lane on one shared timeline, session
// 1 → N. Spec: docs/lore-redesign/lore-redesign/README.md. Logic lives in src/domain/lore.ts.
import { Info, Plus, Search } from "lucide-react";
import { Popover } from "radix-ui";
import { useCallback, useMemo, useRef, useState, type PointerEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useSession } from "@/app/session";
import { useReturnPosition, useStoredPrefs } from "@/app/useReturnPosition";
import { AxisChapters } from "@/components/CampaignAxis";
import { EditorialHeader, FilterPills, MyCharacterLens, PillRow, type Pill } from "@/components/editorial";
import { shortName } from "@/domain/characters";
import {
  LORE_GROUPS,
  axisDomain,
  groupCounts,
  inZoom,
  lorePrefsKey,
  parseKindFilter,
  parseLorePrefs,
  searchLore,
  sessionAt,
  sortLanes,
  statusLine,
  pct,
  type KindFilter,
  type LoreGroupKey,
  type LorePrefs,
} from "@/domain/lore";
import { cn } from "@/lib/utils";
import { useCast } from "../characters/cast";
import { LoreEditor } from "./editors";
import { FoesSection } from "./Foes";
import { LoreLane } from "./LoreLane";
import { useLoreModel } from "./model";
import "./lore.css";

export { LoreEntryPage } from "./LoreEntryPage";

const LEGEND = [
  ["fact", "Fact"],
  ["rumor", "Rumor"],
  ["theory", "Theory"],
  ["vision", "Vision"],
] as const;

export function LorePage() {
  const { canEdit, campaignId, user } = useSession();
  const model = useLoreModel();
  const { axis, lanes, me } = model;
  const cast = useCast().byId;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = parseKindFilter(params.get("kind"));
  const q = params.get("q") ?? "";
  const zoom = params.get("zoom");
  const [prefs, setPrefs] = useStoredPrefs<LorePrefs>(lorePrefsKey(campaignId, user?.id ?? null), parseLorePrefs);
  const [creating, setCreating] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const scroller = useReturnPosition("lore");
  const track = useRef<HTMLElement | null>(null);
  const trackRef = useCallback((el: HTMLElement | null) => void (track.current = el), []);

  const setParam = (key: "kind" | "q" | "zoom", value: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (value && !(key === "kind" && value === "all")) n.set(key, value);
        else n.delete(key);
        return n;
      },
      { replace: true },
    );

  const domain = useMemo(() => axisDomain(axis, zoom), [axis, zoom]);
  const lensOn = prefs.lens && !!me;
  const searching = !!q.trim();
  const matches = useMemo(() => new Map(lanes.map((l) => [l.entry.id, searchLore(l.entry, q)])), [lanes, q]);
  const counts = useMemo(() => groupCounts(lanes.map((l) => l.entry)), [lanes]);

  const groups = useMemo(
    () =>
      LORE_GROUPS.filter((g) => kind === "all" || kind === g.key).map((g) => ({
        ...g,
        lanes: sortLanes(
          lanes.filter((l) => l.group === g.key && matches.get(l.entry.id)!.shown && inZoom(l.timeline, domain)),
          prefs.order,
        ),
      })).filter((g) => g.lanes.length > 0),
    [lanes, kind, matches, domain, prefs.order],
  );
  const shown = groups.reduce((a, g) => a + g.lanes.length, 0);

  const pills: Pill<KindFilter>[] = [
    { key: "all", label: "Everything", count: lanes.length },
    ...LORE_GROUPS.filter((g) => g.key !== "other" || counts.other > 0).map((g) => ({ key: g.key, label: g.title, count: counts[g.key] })),
  ];

  const onOpen = useCallback(
    (id: string, beatId?: string) => {
      setPrefs({ last: id });
      if (beatId) navigate(`/lore/${id}?beat=${encodeURIComponent(beatId)}`);
    },
    [navigate, setPrefs],
  );
  const toggleGroup = (k: LoreGroupKey) =>
    setPrefs({ hidden: prefs.hidden.includes(k) ? prefs.hidden.filter((x) => x !== k) : [...prefs.hidden, k] });

  // The session guide: one amber line through every lane at the session under the pointer.
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !track.current) return;
    const r = track.current.getBoundingClientRect();
    const n = r.width ? sessionAt((e.clientX - r.left) / r.width, domain) : null;
    const inside = e.clientX >= r.left && e.clientX <= r.right;
    const next = inside ? n : null;
    if (next !== hover) setHover(next);
  };
  const hoverSession = hover != null ? (axis.byN.get(hover) ?? null) : null;
  const status = statusLine({
    hover: hoverSession,
    query: q,
    shown,
    lens: lensOn && me ? { name: shortName(me.name), count: lanes.filter((l) => l.mine).length } : null,
  });

  const legendItems = (
    <>
      {[...LEGEND, ["mention", "Mentioned"] as const].map(([c, label]) => (
        <span key={c} className="inline-flex items-center gap-1.5">
          <span className="lore-key size-[9px] rounded-full" data-c={c} aria-hidden />
          {label}
        </span>
      ))}
    </>
  );

  return (
    <div ref={scroller} className="lore h-full overflow-x-hidden overflow-y-auto">
      <div className="mx-auto max-w-[1440px] px-[14px] pt-4 pb-14 sm:px-10 sm:pt-6 sm:pb-20">
        <EditorialHeader
          title="Threads, mysteries & factions"
          action={
            canEdit && (
              <button type="button" onClick={() => setCreating(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-[14px] text-forest hover:bg-forest-wash">
                <Plus className="size-4" aria-hidden /> <span className="max-sm:sr-only">New entry</span>
              </button>
            )
          }
        />

        <div className="mt-4 flex flex-wrap items-center gap-1.5 font-sans">
          <PillRow bleed={14}>
            <FilterPills items={pills} value={kind} onChange={(k) => setParam("kind", k)} label="Kind of lore" />
            {me && <span className="mx-1.5 hidden h-5 w-px bg-line sm:block" aria-hidden />}
            <MyCharacterLens character={me} on={lensOn} onToggle={() => setPrefs({ lens: !prefs.lens })} />
          </PillRow>
          <span className="hidden flex-1 sm:block" />
          <label className="relative min-w-0 flex-1 sm:w-[240px] sm:flex-none">
            <Search className="pointer-events-none absolute top-[9px] left-3 size-[15px] text-ink-faint" aria-hidden />
            <input
              type="search"
              aria-label="Search lore and beats"
              placeholder="Search lore and beats"
              value={q}
              onChange={(e) => setParam("q", e.target.value)}
              className="h-[34px] w-full rounded-[17px] border border-line bg-panel pr-3 pl-[34px] text-[14px] text-ink placeholder:text-ink-faint focus:border-forest focus:outline-none"
            />
          </label>
          <select
            aria-label="Order"
            value={prefs.order}
            onChange={(e) => setPrefs({ order: e.target.value === "campaign" ? "campaign" : "latest" })}
            className="h-[34px] rounded-lg bg-transparent px-1 text-[14px] text-ink-soft"
          >
            <option value="latest">Latest activity</option>
            <option value="campaign">Campaign order</option>
          </select>
          <Popover.Root>
            <Popover.Trigger className="inline-flex h-[34px] items-center gap-1 rounded-lg px-1.5 text-[14px] text-ink-soft hover:text-ink sm:hidden">
              <Info className="size-4" aria-hidden /> Key
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content align="end" sideOffset={6} className="z-[900] w-[260px] rounded-xl border border-line bg-panel p-3 font-sans text-[13px] text-ink-soft shadow-float">
                <div className="flex flex-col gap-1.5">{legendItems}</div>
                <p className="mt-2.5 border-t border-line pt-2 text-ink-faint">Nightmares and guesses are never treated as facts.</p>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>

        {/* The key sits inline from `sm` up; on phones it's behind the Key button above. */}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-sans text-[13px] text-ink-soft empty:hidden max-sm:mt-2 sm:mt-3.5">
          <span className="hidden sm:contents">
            {legendItems}
            <span className="text-ink-faint">· nightmares and guesses are never treated as facts</span>
          </span>
          <span role="status" aria-live="polite" className={cn("lore-status font-medium sm:ml-auto", status && `lore-status-${status.tone}`)}>
            {status?.text}
          </span>
        </p>

        <div className="lore-axis sticky top-0 z-10 mt-6 flex items-end border-b border-line-strong bg-ivory pt-2.5 pb-2">
          <span className="lore-lab-w flex-none pl-2 font-sans text-[11px] tracking-[0.14em] text-ink-faint uppercase">
            {domain.chapter ? `${domain.chapter.title} · ${domain.chapter.from}–${domain.chapter.to}` : `Sessions 1 → ${axis.n}`}
            {domain.chapter && (
              <button type="button" onClick={() => setParam("zoom", null)} className="mt-[3px] block text-[13px] tracking-normal text-forest normal-case underline underline-offset-[3px]">
                Show all {axis.n} sessions
              </button>
            )}
          </span>
          <AxisChapters axis={axis} domain={domain} onZoom={(id) => setParam("zoom", id)} trackRef={trackRef} className="mr-2 flex-1" />
        </div>

        <div
          onPointerMove={onMove}
          onPointerLeave={() => hover != null && setHover(null)}
          data-guide={hover != null || undefined}
          style={hover != null ? ({ "--guide-x": `${pct(hover, domain)}%` } as React.CSSProperties) : undefined}
        >
          {groups.map((g) => {
            const open = searching || !prefs.hidden.includes(g.key);
            return (
              <section key={g.key} aria-labelledby={`lore-${g.key}`}>
                <button
                  type="button"
                  onClick={() => toggleGroup(g.key)}
                  aria-expanded={open}
                  className="mt-[34px] mb-2 flex w-full flex-wrap items-baseline gap-x-3 text-left"
                >
                  <h2 id={`lore-${g.key}`} className="font-serif text-[22px] font-semibold">
                    {g.title}
                  </h2>
                  <span className="font-sans text-[14px] text-ink-faint">{g.lanes.length}</span>
                  <span className="font-book text-[16px] text-ink-faint italic">{g.note}</span>
                  <span className="flex-1" />
                  <span className="font-sans text-[13px] text-ink-faint">{open ? "Hide" : "Show"}</span>
                </button>
                {open &&
                  g.lanes.map((l) => (
                    <LoreLane
                      key={l.entry.id}
                      lane={l}
                      axis={axis}
                      domain={domain}
                      match={matches.get(l.entry.id)!}
                      searching={searching}
                      current={prefs.last === l.entry.id}
                      dim={lensOn && !l.mine && prefs.last !== l.entry.id}
                      cast={cast}
                      onOpen={onOpen}
                    />
                  ))}
              </section>
            );
          })}
        </div>
        {kind === "all" && !domain.chapter && <FoesSection query={q} />}
        {shown === 0 && (
          <p className="mt-10 font-book text-[22px] text-ink-soft italic">
            {searching ? "Nothing in the lore matches. Try a name, a place, or a word from a beat." : "Nothing in this chapter yet."}
          </p>
        )}
      </div>
      {creating && <LoreEditor open onOpenChange={setCreating} />}
    </div>
  );
}
