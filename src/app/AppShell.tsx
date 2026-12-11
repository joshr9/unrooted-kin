import { AlertTriangle, BookOpen, House, Check, Flame, HardDrive, Layers, LogOut, Map as MapIcon, PanelLeftClose, PanelLeftOpen, Settings, Sun, UserRound, Users, Link2, NotebookTabs } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useAutoSeed, useCampaign, useSaveStatus } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { D20 } from "@/components/icons";
import { Spinner } from "@/components/ui/states";
import { FirstRunCharacterPrompt, useJoinLink } from "@/features/me/CharacterPicker";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "./GlobalSearch";
import { UndoToast } from "./UndoToast";
import { useHideOnScroll } from "./useHideOnScroll";

/** The main sections: the phone top bar and the desktop side nav list the same ones. */
type NavItem = { to: string; label: string; icon: typeof MapIcon; end?: boolean };
const NAV: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/session", label: "At the table", icon: D20 },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/characters", label: "Characters", icon: Users },
  { to: "/lore", label: "Lore", icon: Layers },
  { to: "/me", label: "My character", icon: UserRound },
];
const DM_DESK: NavItem = { to: "/dm", label: "DM desk", icon: NotebookTabs };
/** The DM (owner of a signed-in campaign) has no character of their own: the DM desk takes that slot. Demo mode keeps its demo character. */
function useNav() {
  const { mode, role } = useSession();
  return mode === "supabase" && role === "owner" ? NAV.map((n) => (n.to === "/me" ? DM_DESK : n)) : NAV;
}
/** The compass is the way into the map (it sits in the header, so the menu has no Map tab). */
function CompassLink({ to, className }: { to: string | { pathname: string; search: string }; className?: string }) {
  return (
    <NavLink
      to={to}
      aria-label="Map"
      title="Open the map"
      className={({ isActive }) =>
        cn(
          "flex shrink-0 items-center justify-center rounded-full transition-[background-color,transform] duration-200 hover:rotate-[-20deg] motion-reduce:hover:rotate-0",
          isActive ? "bg-forest-wash ring-1 ring-forest/40" : "hover:bg-ink/5",
          className,
        )
      }
    >
      <img src="/compass.svg" alt="" className="size-[78%]" />
    </NavLink>
  );
}
const SECONDARY = [{ to: "/settings", label: "Settings", icon: Settings }];

export function AppShell() {
  const data = useCampaign();
  const { mode } = useSession();
  const nav = useNav();
  const loc = useLocation();
  const seed = useAutoSeed();
  const keepSearch = (to: string) => (to === "/map" ? { pathname: "/map", search: loc.pathname === "/map" ? loc.search : "" } : to);
  const [collapsed, setCollapsed] = useNavCollapsed();
  const headerRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const barHidden = useHideOnScroll(mainRef, headerRef, loc.pathname);

  return (
    <div className="flex h-[calc(var(--dvh)*100)] flex-col bg-ivory">
      {/* Padded by the safe areas: with viewport-fit=cover the page runs under the status bar and
          camera (on a closed Duo the whole header sat behind Safari's blurred top edge). */}
      {/* Phones: slides away while reading down and returns on the first scroll up (useHideOnScroll).
          Height, not a transform, so the page below grows into the space; the safe-area padding stays. */}
      <header
        ref={headerRef}
        inert={barHidden}
        className={cn(
          "parchment box-content flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel pt-[env(safe-area-inset-top)] pr-[max(12px,env(safe-area-inset-right))] pl-[max(12px,env(safe-area-inset-left))] transition-[height,opacity] duration-200 ease-out motion-reduce:transition-none sm:h-16 sm:pr-[max(20px,env(safe-area-inset-right))] sm:pl-[max(20px,env(safe-area-inset-left))]",
          barHidden && "h-0 overflow-hidden opacity-0 sm:h-0",
        )}
      >
        {/* Phones: the sections live here, so the bottom stays free for content and Safari's own bar. */}
        <nav aria-label="Main" className="flex min-w-0 items-center gap-0.5 md:hidden">
          <CompassLink to={keepSearch("/map")} className="size-9" />
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={keepSearch(n.to)}
              end={n.end}
              aria-label={n.label}
              className={({ isActive }) =>
                cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
                  isActive ? "bg-forest-wash text-forest-deep" : "text-ink-soft hover:bg-ink/5",
                )
              }
            >
              {/* Seven tabs don't fit a 375px bar with labels, so the active one is the tinted icon (each page has its heading). */}
              <n.icon className="size-[19px] shrink-0" strokeWidth={1.7} aria-hidden />
            </NavLink>
          ))}
        </nav>
        <span className="hidden items-center gap-1.5 md:flex">
          <CompassLink to={keepSearch("/map")} className="size-10" />
          <NavLink to="/" className="font-gothic text-3xl leading-none font-bold hover:text-forest">
            Unrooted Kin
          </NavLink>
        </span>
        <span className="hidden h-7 w-px bg-line md:block" />
        <nav aria-label="You are here" className="hidden min-w-0 items-baseline gap-2 md:flex">
          <NavLink to="/" className="font-serif text-2xl font-semibold hover:text-forest">{data.campaign.worldName || data.campaign.name}</NavLink>
          {crumbs(loc.pathname, data).map((c, i, all) => (
            <span key={i} className="flex min-w-0 items-baseline gap-2">
              <span className="text-ink-faint">›</span>
              {c.to && i < all.length - 1 ? (
                <NavLink to={c.to} className="font-book text-lg text-ink-soft italic hover:text-forest">{c.label}</NavLink>
              ) : (
                <span className="max-w-[28ch] truncate font-book text-lg text-ink-soft italic">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
          <GlobalSearch />
          <SaveIndicator />
          <span className="hidden md:contents">
            <ThemeToggle />
          </span>
          {mode === "demo" && (
            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold/50 bg-gold-wash p-1.5 sm:px-2.5 sm:py-1 text-xs font-medium text-gold-ink"
              title="Edits are saved in this browser only. Nothing is shared with the party until Supabase is configured."
            >
              <HardDrive className="size-3.5" /> <span className="hidden sm:inline">Demo · this browser only</span>
            </span>
          )}
          <UserMenu />
        </div>
      </header>
      {seed.state === "running" && (
        <p role="status" className="flex items-center justify-center gap-2 border-b border-line bg-gold-wash px-4 py-1.5 text-sm text-gold-ink">
          <Spinner className="size-3.5" /> Loading Episodes 1–54 and the atlas from the source notes… keep this tab open for a moment.
        </p>
      )}
      {seed.state === "done" && (
        <p role="status" className="flex flex-wrap items-center justify-center gap-x-3 border-b border-line bg-forest-wash px-4 py-1.5 text-sm text-forest-deep">
          The atlas is ready: Episodes 1–54 are in. Next, invite the Kin:
          <NavLink to="/settings" className="font-semibold underline">Settings → Party members → join link</NavLink>
        </p>
      )}
      {seed.state === "error" && (
        <p role="alert" className="border-b border-line bg-rust-wash px-4 py-1.5 text-center text-sm text-rust">
          Loading the source notes didn't finish: {seed.error}. Try Settings → Source notes → Import.
        </p>
      )}
      <FirstRunCharacterPrompt />

      <div className="flex min-h-0 flex-1">
        <nav
          id="main-nav"
          aria-label="Main"
          className={cn(
            "parchment hidden shrink-0 flex-col gap-1 overflow-hidden border-r border-line bg-panel p-2.5 transition-[width] duration-200 motion-reduce:transition-none md:flex",
            collapsed ? "w-16" : "w-[196px]",
          )}
        >
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={keepSearch(n.to)}
              end={n.end}
              title={collapsed ? n.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl py-2.5 font-book text-xl whitespace-nowrap transition-colors",
                  collapsed ? "justify-center px-0" : "px-3",
                  isActive ? "bg-forest text-on-accent shadow-soft" : "text-ink hover:bg-ink/5",
                )
              }
            >
              <n.icon className="size-[19px] shrink-0" strokeWidth={1.6} aria-hidden />
              <span className={cn(collapsed && "sr-only")}>{n.label}</span>
            </NavLink>
          ))}
          <div className="mt-auto space-y-1">
            {SECONDARY.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                title={collapsed ? n.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg py-2 text-ui whitespace-nowrap",
                    collapsed ? "justify-center px-0" : "px-3",
                    isActive ? "bg-forest-wash text-forest-deep" : "text-ink-soft hover:bg-ink/5",
                  )
                }
              >
                <n.icon className="size-4 shrink-0" aria-hidden />
                <span className={cn(collapsed && "sr-only")}>{n.label}</span>
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-controls="main-nav"
              aria-expanded={!collapsed}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg border-t border-line py-2 text-ui whitespace-nowrap text-ink-faint hover:bg-ink/5 hover:text-ink",
                collapsed ? "justify-center px-0" : "px-3",
              )}
            >
              {collapsed ? <PanelLeftOpen className="size-4 shrink-0" aria-hidden /> : <PanelLeftClose className="size-4 shrink-0" aria-hidden />}
              <span className={cn(collapsed && "sr-only")}>{collapsed ? "Expand sidebar" : "Collapse sidebar"}</span>
            </button>
          </div>
        </nav>

        <main ref={mainRef} className="min-h-0 min-w-0 flex-1">
          <Outlet />
        </main>
        <UndoToast />
        <ViewingAsPill />
      </div>

    </div>
  );
}

/** Header breadcrumb: Dirge › Journal › Episode 31. */
function crumbs(path: string, data: ReturnType<typeof useCampaign>): { label: string; to?: string }[] {
  const [, section, id] = path.split("/");
  const byId = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === id);
  switch (section) {
    case "":
    case undefined:
      return [];
    case "map":
      return [{ label: "Map" }];
    case "journal": {
      if (!id) return [{ label: "Journal" }];
      if (id === "new") return [{ label: "Journal", to: "/journal" }, { label: "Add episode" }];
      const ep = byId(data.episodes);
      return [{ label: "Journal", to: "/journal" }, { label: ep ? `Episode ${ep.number}` : "Episode" }];
    }
    case "characters":
      return id ? [{ label: "Characters", to: "/characters" }, { label: byId(data.characters)?.name ?? "Character" }] : [{ label: "Characters" }];
    case "lore":
      return id ? [{ label: "Lore", to: "/lore" }, { label: byId(data.lore)?.title ?? "Lore" }] : [{ label: "Lore" }];
    case "session":
      return [{ label: "At the table" }];
    case "me":
      return [{ label: "My character" }];
    case "dm":
      return [{ label: "DM desk" }];
    case "settings":
      return [{ label: "Settings" }];
    default:
      return [];
  }
}

/** Who's signed in: their character (or initials), email and role, with My character and sign-out. */
function UserMenu() {
  const { mode, user, role, realRole, isAdmin, viewAs, setViewAs, signOut, campaignName, setCampaign } = useSession();
  const data = useCampaign();
  const me = useMyCharacterInShell(data);
  const label = me?.name ?? user?.email ?? "You";
  const candle = useCandle();
  return (
    <Popover.Root>
      <Popover.Trigger
        className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-card py-0.5 pr-0.5 pl-0.5 hover:border-forest sm:pr-2.5"
        aria-label={mode === "supabase" ? `Signed in as ${label}` : `Account menu (${label})`}
        title={user?.email ?? undefined}
      >
        {me ? (
          <CharacterAvatar character={me} size={28} />
        ) : (
          <span className="inline-flex size-7 items-center justify-center rounded-full bg-forest-wash text-xs font-semibold text-forest-deep uppercase">
            {(user?.email ?? "?").slice(0, 1)}
          </span>
        )}
        <span className="hidden max-w-[16ch] truncate text-sm font-medium sm:inline">{me ? me.name.split(" ")[0] : (user?.email?.split("@")[0] ?? "You")}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-[900] w-[260px] rounded-xl border border-line bg-panel p-1.5 text-ui shadow-float">
          <div className="px-2.5 py-2">
            {mode === "supabase" ? (
              <>
                <p className="text-xs text-ink-faint">Signed in as</p>
                <p className="truncate font-medium">{user?.email}</p>
                <p className="mt-1 text-xs text-ink-soft">
                  <span className="rounded-full bg-forest-wash px-2 py-0.5 font-medium text-forest-deep">{ROLE_LABEL[role]}</span>
                  {campaignName && <span className="ml-1.5">in {campaignName}</span>}
                </p>
                {isAdmin && (
                  <div className="mt-2.5">
                    <p className="font-ledger text-xs text-ink-faint">Admin · view as</p>
                    <div role="radiogroup" aria-label="View the app as" className="mt-1 flex rounded-lg border border-line p-0.5">
                      {(["owner", "editor", "viewer"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={role === r}
                          onClick={() => setViewAs(r)}
                          className={cn("flex-1 rounded-md px-2 py-1 text-xs", role === r ? "bg-plum-wash font-medium text-plum" : "text-ink-soft hover:bg-ink/5")}
                        >
                          {ROLE_LABEL[r]}
                          {r === realRole && <span className="sr-only"> (your role)</span>}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-ink-faint">
                      {viewAs ? `Only changes what you see. You're still ${ROLE_LABEL[realRole]} to everyone else.` : "Admins can edit anything; this picks which screens you see."}
                    </p>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-ink-soft">Demo mode: nobody is signed in and everything stays in this browser.</p>
            )}
          </div>
          <div className="my-1 h-px bg-line" />
          {/* Phones: the top bar holds the section tabs (Session and Me included), so theme and Settings move in here. */}
          <div className="md:hidden">
            <Popover.Close asChild>
              <button type="button" onClick={toggleTheme} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-ink/5">
                {candle ? <Sun className="size-4" /> : <Flame className="size-4" />} {candle ? "Daylight theme" : "Candlelight theme"}
              </button>
            </Popover.Close>
            {SECONDARY.filter((n) => n.to === "/settings").map((n) => (
              <Popover.Close asChild key={n.to}>
                <NavLink to={n.to} className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-ink/5">
                  <n.icon className="size-4" /> {n.label}
                </NavLink>
              </Popover.Close>
            ))}
          </div>
          {!(mode === "supabase" && role === "owner") && (
            <Popover.Close asChild>
              <NavLink to="/me" className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-ink/5">
                <UserRound className="size-4" /> {me ? `My character · ${me.name.split(" ")[0]}` : "Pick my character"}
              </NavLink>
            </Popover.Close>
          )}
          {mode === "supabase" && (
            <>
              <Popover.Close asChild>
                <button onClick={() => setCampaign(null)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-ink/5">
                  <Layers className="size-4" /> Switch campaign
                </button>
              </Popover.Close>
              {role === "owner" && <CopyJoinLink />}
              <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-rust hover:bg-rust-wash">
                <LogOut className="size-4" /> Sign out
              </button>
            </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** While an admin views as another role: a reminder, and the way back. */
function ViewingAsPill() {
  const { viewAs, realRole, setViewAs } = useSession();
  if (!viewAs) return null;
  return (
    <div role="status" className="fixed bottom-3 left-3 z-40 flex items-center gap-2 rounded-full border border-plum/40 bg-plum-wash py-1 pr-1 pl-3 text-sm text-plum shadow-sm">
      <span>Viewing as <strong>{ROLE_LABEL[viewAs]}</strong></span>
      <button type="button" onClick={() => setViewAs(null)} className="rounded-full bg-card px-2.5 py-0.5 text-xs font-medium text-ink hover:bg-ink/5">
        Back to {ROLE_LABEL[realRole]}
      </button>
    </div>
  );
}

/** DM: copy the party's join link from the header menu. */
function CopyJoinLink() {
  const link = useJoinLink();
  const [copied, setCopied] = useState(false);
  return (
    <button
      disabled={!link.url}
      onClick={async () => {
        await navigator.clipboard.writeText(link.url!);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-ink/5"
    >
      {copied ? <Check className="size-4 text-forest" /> : <Link2 className="size-4" />} {copied ? "Join link copied" : "Copy the party's join link"}
    </button>
  );
}

const ROLE_LABEL = { owner: "DM", editor: "Note taker", viewer: "Player" } as const;

function useMyCharacterInShell(data: ReturnType<typeof useCampaign>) {
  const { characterId } = useSession();
  return characterId ? data.characters.find((c) => c.id === characterId) : undefined;
}

const NAV_KEY = "unrooted-kin:nav";
const NARROW = "(max-width: 1100px)";

/**
 * Whether the side nav shows icons only. A choice the person made is remembered on this device;
 * until then it follows the window: icons only at tablet widths (≤1100px), full labels above.
 */
function useNavCollapsed() {
  const read = () => {
    try {
      return localStorage.getItem(NAV_KEY);
    } catch {
      return null;
    }
  };
  const [saved, setSaved] = useState<string | null>(read);
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const collapsed = saved === "collapsed" ? true : saved === "expanded" ? false : narrow;
  const setCollapsed = (c: boolean) => {
    const v = c ? "collapsed" : "expanded";
    setSaved(v);
    try {
      localStorage.setItem(NAV_KEY, v);
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  };
  return [collapsed, setCollapsed] as const;
}

const THEME_KEY = "unrooted-kin:theme";

const THEME_COLOR = { day: "#f6f2e9", candle: "#17140f" };

function setTheme(candle: boolean) {
  if (candle) document.documentElement.dataset.theme = "candle";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", candle ? THEME_COLOR.candle : THEME_COLOR.day);
}

function savedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

/** Apply the theme before first paint (called from main.tsx): the saved choice, else the system's light/dark setting. */
export function applySavedTheme() {
  const t = savedTheme();
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  setTheme(t ? t === "candle" : mq.matches);
  // Until the user picks a theme themselves, follow the system as it changes.
  mq.addEventListener("change", (e) => {
    if (savedTheme()) return;
    setTheme(e.matches);
    window.dispatchEvent(new Event("atlas-theme"));
  });
}

/** Flip daylight ↔ candlelight (also used by the command palette). */
export function toggleTheme() {
  const next = document.documentElement.dataset.theme !== "candle";
  setTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next ? "candle" : "day");
  } catch {
    // Storage blocked: the choice lasts for this visit.
  }
  window.dispatchEvent(new Event("atlas-theme"));
}

function useCandle() {
  const [candle, setCandle] = useState(() => document.documentElement.dataset.theme === "candle");
  useEffect(() => {
    const sync = () => setCandle(document.documentElement.dataset.theme === "candle");
    window.addEventListener("atlas-theme", sync);
    return () => window.removeEventListener("atlas-theme", sync);
  }, []);
  return candle;
}

function ThemeToggle() {
  const candle = useCandle();
  const toggle = toggleTheme;
  return (
    <button
      onClick={toggle}
      aria-pressed={candle}
      aria-label={candle ? "Switch to daylight theme" : "Switch to candlelight theme"}
      title={candle ? "Daylight" : "Candlelight"}
      className="shrink-0 rounded-lg p-1.5 text-ink-soft hover:bg-ink/6 hover:text-ink"
    >
      {candle ? <Sun className="size-5" /> : <Flame className="size-5" />}
    </button>
  );
}

function SaveIndicator() {
  const s = useSaveStatus();
  if (s.state === "idle") return null;
  return (
    <span
      role="status"
      aria-live="polite"
      title={s.message}
      className={cn(
        "inline-flex max-w-[220px] items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-xs",
        s.state === "error" ? "bg-rust-wash text-rust" : "text-ink-soft",
      )}
    >
      {s.state === "saving" && <Spinner className="size-3.5" />}
      {s.state === "saved" && <Check className="size-3.5 text-forest" />}
      {s.state === "error" && <AlertTriangle className="size-3.5" />}
      <span className="hidden truncate sm:inline">{s.state === "error" ? `Not saved: ${s.message}` : s.message}</span>
    </span>
  );
}
