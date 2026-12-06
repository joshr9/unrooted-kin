// Command palette: ⌘K / Ctrl+K or "/" anywhere. Finds places, people, lore and episodes, and
// runs common actions ("Add episode", "Turn on Our journey", "Candlelight"…).
import { Dialog as D } from "radix-ui";
import {
  BookOpen,
  CornerDownLeft,
  Flame,
  Layers,
  Map as MapIcon,
  MapPin,
  Plus,
  Route,
  ScrollText,
  Search,
  Settings,
  Shield,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { epName } from "@/domain/labels";
import { cn, matches } from "@/lib/utils";
import { toggleTheme } from "./AppShell";

type Item = {
  id: string;
  group: "Actions" | "Places" | "People" | "Lore" | "Episodes" | "Session notes";
  title: string;
  sub?: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const vv = useVisibleViewport(open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((x) => !x);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-black/5 md:h-9 md:w-full md:max-w-[300px] md:min-w-0 md:shrink md:justify-start md:gap-2 md:border md:border-line md:bg-card md:px-2.5 md:text-left md:text-sm md:text-ink-faint md:hover:border-line-strong md:hover:bg-card"
        aria-label="Search or run a command"
      >
        <Search className="size-5 shrink-0 md:size-4" />
        <span className="hidden min-w-0 flex-1 truncate md:block">Search the atlas…</span>
        <kbd className="hidden shrink-0 rounded border border-line px-1.5 font-sans text-[11px] sm:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-[1200] bg-ink/30 backdrop-blur-[2px] max-md:bg-panel max-md:backdrop-blur-none" />
          {/* Phones: a full-screen sheet sized to the part of the screen the keyboard leaves visible,
              so results are never hidden behind it. Wider screens: a centred card. */}
          <D.Content
            aria-describedby={undefined}
            style={vv ? ({ "--vv-top": `${vv.top}px`, "--vv-h": `${vv.height}px` } as React.CSSProperties) : undefined}
            className="fixed z-[1201] flex flex-col overflow-hidden bg-panel focus:outline-none max-md:inset-x-0 max-md:top-[var(--vv-top,0px)] max-md:h-[var(--vv-h,100dvh)] max-md:pt-[env(safe-area-inset-top)] md:top-[12vh] md:left-1/2 md:w-[min(620px,calc(100vw-24px))] md:-translate-x-1/2 md:rounded-2xl md:border md:border-line md:shadow-float"
          >
            <D.Title className="sr-only">Search the atlas</D.Title>
            {open && <Palette close={() => setOpen(false)} />}
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}

function Palette({ close }: { close: () => void }) {
  const data = useCampaign();
  const { canEdit } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const go = (to: string) => () => navigate(to);

  const items = useMemo<Item[]>(() => {
    const episodes = [...data.episodes].sort((a, b) => b.order - a.order);
    const latest = episodes[0];
    const actions: Item[] = [
      { id: "a-map", group: "Actions", title: "Go to the map", icon: MapIcon, run: go("/") },
      { id: "a-journal", group: "Actions", title: "Go to the journal", icon: BookOpen, run: go("/journal") },
      { id: "a-party", group: "Actions", title: "Go to the Kin", sub: "The party and companions", icon: Shield, keywords: "party", run: go("/characters?tier=kin") },
      { id: "a-chars", group: "Actions", title: "Go to characters", icon: Users, run: go("/characters") },
      { id: "a-lore", group: "Actions", title: "Go to lore", icon: Layers, run: go("/lore") },
      { id: "a-session", group: "Actions", title: "Start session mode", sub: "Recap, where we are, quick memories", icon: ScrollText, keywords: "previously recap table", run: go("/session") },
      ...(canEdit ? [{ id: "a-add", group: "Actions" as const, title: "Add an episode", sub: "Paste notes", icon: Plus, keywords: "new session notes", run: go("/journal/new") }] : []),
      { id: "a-journey", group: "Actions", title: "Show our journey on the map", sub: latest ? `Through ${epName(latest, true)}` : undefined, icon: Route, keywords: "routes travel timeline", run: go(latest ? `/?journey=1&t=through&ep=${latest.id}` : "/?journey=1") },
      { id: "a-theme", group: "Actions", title: "Switch theme (daylight / candlelight)", icon: Flame, keywords: "dark mode night", run: toggleTheme },
      { id: "a-settings", group: "Actions", title: "Open settings", sub: "Maps, history, export", icon: Settings, run: go("/settings") },
    ];
    const query = q.trim();
    if (!query) return actions;
    // "31", "ep 31", "episode 31" → that episode first.
    const num = /^(?:ep(?:isode)?\.?\s*)?(\d{1,3})$/i.exec(query)?.[1];
    const byNum = num ? data.episodes.filter((e) => e.number === Number(num)) : [];
    const out: Item[] = [
      ...byNum.map((e) => ({ id: `e-${e.id}`, group: "Episodes" as const, title: `${epName(e)}: ${e.title}`, icon: BookOpen, run: go(`/journal/${e.id}`) })),
      ...actions.filter((a) => matches(query, a.title, a.sub, a.keywords)),
    ];
    for (const l of data.locations)
      if (matches(query, l.name, ...l.aliases)) out.push({ id: `l-${l.id}`, group: "Places", title: l.name, sub: l.type, icon: MapPin, run: go(`/?loc=${l.id}`) });
    for (const c of data.characters)
      if (matches(query, c.name, ...c.aliases)) out.push({ id: `c-${c.id}`, group: "People", title: c.name, sub: c.kind === "party" ? "Unrooted Kin" : c.kind === "npc" ? "NPC" : c.kind, icon: User, run: go(`/characters/${c.id}`) });
    for (const l of data.lore)
      if (matches(query, l.title, ...l.aliases)) out.push({ id: `r-${l.id}`, group: "Lore", title: l.title, sub: l.kind === "thread" ? "story thread" : l.kind, icon: Layers, run: go(`/lore/${l.id}`) });
    for (const e of episodes)
      if (!byNum.includes(e) && matches(query, e.title, e.label, epName(e)))
        out.push({ id: `e-${e.id}`, group: "Episodes", title: e.title, sub: epName(e, true), icon: BookOpen, run: go(`/journal/${e.id}`) });
    // Names and titles only above; the full text of the notes is searched in the Journal.
    const notes: Item = { id: "a-notes", group: "Session notes", title: `Search the session notes for “${query}”`, icon: Search, run: () => navigate("/journal", { state: { q: query } }) };
    return [...out.slice(0, 29), notes];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, canEdit]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (it: Item | undefined) => {
    if (!it) return;
    close();
    it.run();
  };

  let lastGroup = "";
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5 md:px-4 md:py-0">
        <label className="palette-field flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 max-md:bg-card max-md:ring-1 max-md:ring-line md:h-14 md:px-0">
          <Search className="size-[18px] shrink-0 text-ink-faint md:size-5" aria-hidden />
          <input
            autoFocus
            type="search"
            enterKeyHint="go"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === "Enter") { e.preventDefault(); choose(items[active]); }
            }}
            placeholder="Search the atlas"
            aria-label="Search places, people, lore and episodes, or type a command"
            className="palette-input h-full w-full min-w-0 bg-transparent font-book text-[17px] placeholder:text-ink-faint [&::-webkit-search-cancel-button]:hidden"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `pal-${items[active]!.id}` : undefined}
          />
          {q && (
            <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-full text-ink-faint hover:text-ink">
              <X className="size-4" aria-hidden />
            </button>
          )}
        </label>
        <button type="button" onClick={close} className="shrink-0 px-1 font-sans text-[15px] text-forest md:hidden">
          Cancel
        </button>
      </div>
      <ul id="palette-list" ref={listRef} role="listbox" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 md:max-h-[min(60vh,460px)]">
        {items.length === 0 && <li className="px-3 py-6 text-center text-[14px] text-ink-faint">Nothing matches “{q}”.</li>}
        {items.map((it, i) => {
          const header = it.group !== lastGroup ? it.group : null;
          lastGroup = it.group;
          return (
            <li key={it.id} role="presentation">
              {header && <p className="px-3 pt-3 pb-1 font-sans text-[11px] font-medium tracking-[0.14em] text-ink-faint uppercase">{header}</p>}
              <button
                id={`pal-${it.id}`}
                data-index={i}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(it)}
                className={cn("flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left", i === active && "md:bg-forest-wash", "max-md:active:bg-forest-wash")}
              >
                <it.icon className="size-4 shrink-0 text-ink-faint" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-book text-[16px] font-medium">{it.title}</span>
                  {it.sub && <span className="block truncate text-[12px] text-ink-faint first-letter:uppercase md:hidden">{it.sub}</span>}
                </span>
                {it.sub && <span className="hidden shrink-0 text-[12px] text-ink-faint capitalize md:inline">{it.sub}</span>}
                {i === active && <CornerDownLeft className="hidden size-3.5 shrink-0 text-ink-faint md:block" />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="hidden shrink-0 border-t border-line px-4 py-2 text-[11.5px] text-ink-faint md:block">
        ↑↓ to move · Enter to open · Esc to close · <kbd className="font-sans">{isMac ? "⌘K" : "Ctrl K"}</kbd> or <kbd className="font-sans">/</kbd> from anywhere
      </p>
    </>
  );
}

/** The part of the screen the on-screen keyboard leaves visible (phones), while `on`. */
function useVisibleViewport(on: boolean) {
  const [vv, setVv] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!on || !v) return setVv(null);
    const sync = () => setVv({ top: v.offsetTop, height: v.height });
    sync();
    v.addEventListener("resize", sync);
    v.addEventListener("scroll", sync);
    return () => {
      v.removeEventListener("resize", sync);
      v.removeEventListener("scroll", sync);
    };
  }, [on]);
  return vv;
}
