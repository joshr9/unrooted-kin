import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, Play, Route } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useTimeline } from "@/app/atlas";
import { cn } from "@/lib/utils";
import { epName } from "@/domain/labels";

const MODES = [
  { id: "all", label: "All history", short: "All" },
  { id: "through", label: "Through episode", short: "Through" },
  { id: "episode", label: "This episode", short: "Only" },
] as const;

/** The "Our journey" switch: on, the timeline controls and travel routes appear. */
function JourneySwitch({ on, onChange, compact }: { on: boolean; onChange: (on: boolean) => void; compact?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn("group inline-flex shrink-0 items-center gap-2.5", compact ? "py-0.5" : "")}
    >
      <Route className={cn("size-4", on ? "text-forest" : "text-ink-faint")} />
      <span className={cn("font-serif font-semibold whitespace-nowrap", compact ? "text-[17px]" : "text-[20px]")}>Our journey</span>
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors",
          on ? "bg-forest" : "bg-line-strong group-hover:bg-ink-faint",
        )}
      >
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-card shadow transition-transform", on ? "translate-x-[18px]" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

export function TimelineBar({
  className,
  journeyOn,
  onJourneyChange,
}: {
  className?: string;
  journeyOn: boolean;
  onJourneyChange: (on: boolean) => void;
}) {
  const { filter, current, episodes, setFilter } = useTimeline();
  const [expanded, setExpanded] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  const last = episodes[episodes.length - 1];
  const pos = current ?? last;
  const idx = pos ? episodes.indexOf(pos) : -1;

  const go = (i: number, mode: "through" | "episode" = filter.mode === "episode" ? "episode" : "through") => {
    const ep = episodes[Math.max(0, Math.min(episodes.length - 1, i))];
    if (ep) setFilter({ mode, episodeId: ep.id });
  };

  // Replay: step through the episodes, one leg at a time.
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (idx >= episodes.length - 1 && filter.mode !== "all") {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => go(filter.mode === "all" ? 0 : idx + 1, filter.mode === "episode" ? "episode" : "through"), filter.mode === "all" ? 50 : 1700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, idx, filter.mode]);
  useEffect(() => {
    if (!journeyOn) setPlaying(false);
  }, [journeyOn]);

  // Arrow keys step through episodes when nothing else has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      if (e.key === "[" || (e.key === "ArrowLeft" && e.altKey)) go(idx - 1);
      if (e.key === "]" || (e.key === "ArrowRight" && e.altKey)) go(idx + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!journeyOn) {
    // Off: a small pill, so the artwork has the whole screen. Any active filter stays visible.
    return (
      <section aria-label="Journey timeline" className={cn("pointer-events-auto flex justify-center", className)}>
        <div className="flex items-center gap-3 rounded-full border border-line bg-panel/95 py-1.5 pr-2 pl-4 shadow-float backdrop-blur">
          <JourneySwitch on={false} onChange={onJourneyChange} compact />
          {filter.mode !== "all" && (
            <button
              onClick={() => setFilter({ mode: "all" })}
              title="Showing places known by this episode — click to show all history"
              className="rounded-full bg-gold-wash px-2.5 py-0.5 text-[12px] font-medium text-gold-ink hover:brightness-95"
            >
              {filter.mode === "through" ? "Through" : "Only"} {epName(pos, true)} ×
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Journey timeline"
      className={cn("pointer-events-auto rounded-2xl border border-line bg-panel/95 shadow-float backdrop-blur", className)}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4">
        <JourneySwitch on onChange={onJourneyChange} />
        <div role="radiogroup" aria-label="Timeline mode" className="flex rounded-lg border border-line bg-card p-0.5">
          {MODES.map((m) => {
            const on = filter.mode === m.id;
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={on}
                onClick={() => (m.id === "all" ? setFilter({ mode: "all" }) : go(idx, m.id))}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors",
                  on ? "bg-forest text-on-accent" : "text-ink-soft hover:text-ink",
                )}
              >
                <span className="hidden sm:inline">{m.label}</span>
                <span className="sm:hidden">{m.short}</span>
              </button>
            );
          })}
        </div>

        <div className="order-last flex min-w-0 basis-full items-center gap-1.5 sm:order-none sm:basis-auto sm:flex-1">
          <button
            aria-label={playing ? "Pause the replay" : "Replay the journey"}
            title={playing ? "Pause" : "Replay the journey"}
            onClick={() => {
              if (!playing && filter.mode !== "all" && idx >= episodes.length - 1) go(0, "through");
              setPlaying((x) => !x);
            }}
            className={cn("inline-flex size-8 items-center justify-center rounded-full", playing ? "bg-gold text-ink" : "bg-forest text-on-accent hover:bg-forest-deep")}
          >
            {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
          </button>
          <button
            aria-label="Previous episode"
            onClick={() => go(idx - 1)}
            disabled={idx <= 0 && filter.mode !== "all"}
            className="rounded-md p-1.5 text-ink-soft hover:bg-black/5 disabled:opacity-30"
          >
            <ChevronLeft className="size-4" />
          </button>
          <input
            type="range"
            className="timeline-range min-w-16 flex-1"
            min={0}
            max={Math.max(0, episodes.length - 1)}
            value={Math.max(0, idx)}
            aria-label="Episode"
            aria-valuetext={pos ? `${epName(pos)}: ${pos.title}` : undefined}
            onChange={(e) => go(Number(e.target.value))}
          />
          <button
            aria-label="Next episode"
            onClick={() => go(idx + 1)}
            disabled={idx >= episodes.length - 1 && filter.mode !== "all"}
            className="rounded-md p-1.5 text-ink-soft hover:bg-black/5 disabled:opacity-30"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1 sm:ml-0">
          <span className="min-w-[52px] text-right font-book text-[15px] font-semibold whitespace-nowrap tabular-nums sm:min-w-[88px] sm:text-[17px]">
            {filter.mode === "all" ? `${episodes.length} episodes` : epName(pos, true)}
          </span>
          <button
            aria-label={expanded ? "Hide episode summary" : "Show episode summary"}
            aria-expanded={expanded}
            onClick={() => setExpanded((x) => !x)}
            className="rounded-md p-1.5 text-ink-soft hover:bg-black/5"
          >
            {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-line px-4 py-2.5">
          {filter.mode === "all" || !pos ? (
            <p className="text-[13px] text-ink-soft">
              Showing the full recorded journey. Pick an episode to see where the Kin were up to that point —
              or switch to <em>This episode</em> to isolate one session.
            </p>
          ) : (
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-book text-[18px] leading-snug font-semibold">{pos.title}</p>
                <p className="line-clamp-2 text-[13px] text-ink-soft sm:line-clamp-3">{pos.summary}</p>
                {pos.flags.length > 0 && <p className="mt-1 text-[11.5px] text-gold-ink">⚑ {pos.flags[0]}</p>}
              </div>
              <Link
                to={`/journal/${pos.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] font-medium text-forest hover:border-forest"
              >
                <BookOpen className="size-3.5" /> Read episode
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
