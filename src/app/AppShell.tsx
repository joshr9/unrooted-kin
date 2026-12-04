import { AlertTriangle, BookOpen, Check, Flame, HardDrive, ScrollText, Layers, LogOut, Map as MapIcon, Settings, Shield, Sun, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useAutoSeed, useCampaign, useSaveStatus } from "@/app/data";
import { useSession } from "@/app/session";
import { Spinner } from "@/components/ui/states";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "./GlobalSearch";
import { UndoToast } from "./UndoToast";

const NAV = [
  { to: "/", label: "Map", icon: MapIcon, end: true },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/party", label: "Party", icon: Shield },
  { to: "/characters", label: "Characters", icon: Users },
  { to: "/lore", label: "Lore", icon: Layers },
];
const SECONDARY = [
  { to: "/session", label: "Session mode", icon: ScrollText },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const data = useCampaign();
  const { mode, user, signOut, role } = useSession();
  const loc = useLocation();
  useAutoSeed();
  const keepSearch = (to: string) => (to === "/" ? { pathname: "/", search: loc.pathname === "/" ? loc.search : "" } : to);

  return (
    <div className="flex h-dvh flex-col bg-ivory">
      <header className="parchment flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 sm:h-16 sm:px-5">
        <NavLink to="/" className="flex items-center gap-2.5">
          <img src="/compass.svg" alt="" className="size-7" />
          <span className="hidden font-wordmark text-[21px] font-bold tracking-wide sm:inline">Unrooted Kin</span>
        </NavLink>
        <span className="hidden h-7 w-px bg-line md:block" />
        <nav aria-label="You are here" className="hidden min-w-0 items-baseline gap-2 md:flex">
          <NavLink to="/" className="font-serif text-[22px] font-semibold hover:text-forest">{data.campaign.worldName || data.campaign.name}</NavLink>
          {crumbs(loc.pathname, data).map((c, i, all) => (
            <span key={i} className="flex min-w-0 items-baseline gap-2">
              <span className="text-ink-faint">›</span>
              {c.to && i < all.length - 1 ? (
                <NavLink to={c.to} className="font-book text-[17px] text-ink-soft italic hover:text-forest">{c.label}</NavLink>
              ) : (
                <span className="max-w-[28ch] truncate font-book text-[17px] text-ink-soft italic">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
          <GlobalSearch />
          <SaveIndicator />
          <ThemeToggle />
          <NavLink to="/settings" aria-label="Settings" className="rounded-lg p-1.5 text-ink-soft hover:bg-black/5 md:hidden">
            <Settings className="size-5" />
          </NavLink>
          {mode === "demo" ? (
            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold/50 bg-gold-wash px-2 py-1 text-[12px] font-medium text-gold-ink sm:px-2.5"
              title="Edits are saved in this browser only. Nothing is shared with the party until Supabase is configured."
            >
              <HardDrive className="size-3.5" /> <span className="sm:hidden">Demo</span><span className="hidden sm:inline">Demo · this browser only</span>
            </span>
          ) : (
            <span className="hidden items-center gap-2 text-[12px] text-ink-soft lg:inline-flex" title={user?.email ?? ""}>
              <span className="rounded-full bg-forest-wash px-2 py-0.5 font-medium text-forest-deep capitalize">{role}</span>
              <button onClick={signOut} aria-label="Sign out" className="rounded p-1 hover:bg-black/5"><LogOut className="size-4" /></button>
            </span>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="parchment hidden w-[168px] shrink-0 flex-col gap-1 border-r border-line bg-panel p-2.5 md:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={keepSearch(n.to)}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 font-book text-[18px] transition-colors",
                  isActive ? "bg-forest text-white shadow-soft" : "text-ink hover:bg-black/[0.04]",
                )
              }
            >
              <n.icon className="size-[19px]" strokeWidth={1.6} /> {n.label}
            </NavLink>
          ))}
          <div className="mt-auto space-y-1">
            {SECONDARY.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  cn("flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px]", isActive ? "bg-forest-wash text-forest-deep" : "text-ink-soft hover:bg-black/[0.04]")
                }
              >
                <n.icon className="size-4" /> {n.label}
              </NavLink>
            ))}
          </div>
        </nav>

        <main className="min-h-0 min-w-0 flex-1 pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
          <Outlet />
        </main>
        <UndoToast />
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-[650] flex border-t border-line bg-panel/97 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={keepSearch(n.to)}
            end={n.to === "/"}
            className={({ isActive }) =>
              cn("flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]", isActive ? "text-forest-deep" : "text-ink-faint")
            }
          >
            <n.icon className="size-5" strokeWidth={1.7} />
            {n.label}
          </NavLink>
        ))}
      </nav>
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
    case "party":
      return [{ label: "Party" }];
    case "session":
      return [{ label: "Session" }];
    case "settings":
      return [{ label: "Settings" }];
    default:
      return [];
  }
}

const THEME_KEY = "unrooted-kin:theme";

/** Apply the saved theme before first paint (called from main.tsx). */
export function applySavedTheme() {
  const t = localStorage.getItem(THEME_KEY);
  if (t === "candle") document.documentElement.dataset.theme = "candle";
}

/** Flip daylight ↔ candlelight (also used by the command palette). */
export function toggleTheme() {
  const next = document.documentElement.dataset.theme !== "candle";
  if (next) document.documentElement.dataset.theme = "candle";
  else delete document.documentElement.dataset.theme;
  localStorage.setItem(THEME_KEY, next ? "candle" : "day");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next ? "#201c16" : "#f6f2e9");
  window.dispatchEvent(new Event("atlas-theme"));
}

function ThemeToggle() {
  const [candle, setCandle] = useState(() => document.documentElement.dataset.theme === "candle");
  useEffect(() => {
    const sync = () => setCandle(document.documentElement.dataset.theme === "candle");
    window.addEventListener("atlas-theme", sync);
    return () => window.removeEventListener("atlas-theme", sync);
  }, []);
  const toggle = toggleTheme;
  return (
    <button
      onClick={toggle}
      aria-pressed={candle}
      aria-label={candle ? "Switch to daylight theme" : "Switch to candlelight theme"}
      title={candle ? "Daylight" : "Candlelight"}
      className="shrink-0 rounded-lg p-1.5 text-ink-soft hover:bg-black/5 hover:text-ink"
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
        "inline-flex max-w-[220px] items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-[12px]",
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
