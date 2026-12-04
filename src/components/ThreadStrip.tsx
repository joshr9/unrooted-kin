import type { Certainty, Episode, Fact } from "@/domain/schema";
import { epName } from "@/domain/labels";
import { cn } from "@/lib/utils";

const COLOR: Record<Certainty, string> = {
  fact: "var(--color-forest)",
  rumor: "var(--color-gold)",
  theory: "var(--color-sky)",
  vision: "var(--color-plum)",
};

/**
 * A story thread across the whole campaign: one mark per beat on an episode axis, coloured by
 * how sure we are (fact / rumor / theory / vision). Clicking a mark jumps to that beat.
 */
export function ThreadStrip({
  beats,
  episodes,
  compact,
  onPick,
  className,
}: {
  beats: Fact[];
  episodes: Episode[];
  compact?: boolean;
  onPick?: (beatId: string) => void;
  className?: string;
}) {
  const ordered = [...episodes].sort((a, b) => a.order - b.order);
  const total = ordered.length || 1;
  const pos = new Map(ordered.map((e, i) => [e.id, i]));
  const placed = beats.filter((b) => b.episodeId && pos.has(b.episodeId));
  if (!placed.length) return null;
  // Stack beats that share an episode.
  const stack = new Map<number, number>();
  const marks = placed.map((b) => {
    const i = pos.get(b.episodeId!)!;
    const level = stack.get(i) ?? 0;
    stack.set(i, level + 1);
    return { b, i, level, ep: ordered[i]! };
  });
  const maxLevel = Math.max(...marks.map((m) => m.level)) + 1;
  const h = compact ? 18 : Math.max(36, 14 + maxLevel * 9);
  const ticks = compact ? [] : ordered.filter((_, i) => i === 0 || (i + 1) % 10 === 0 || i === total - 1);

  return (
    <div className={cn("relative", className)}>
      <div className="relative" style={{ height: h }}>
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line-strong" />
        {marks.map(({ b, i, level, ep }) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onPick?.(b.id)}
            title={`${epName(ep)} · ${b.certainty}: ${b.text}`}
            aria-label={`${epName(ep)}, ${b.certainty}: ${b.text}`}
            className={cn(
              "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel transition-transform hover:scale-150",
              compact ? "size-2.5" : "size-3.5",
              onPick ? "cursor-pointer" : "cursor-default",
            )}
            style={{
              left: `${((i + 0.5) / total) * 100}%`,
              top: compact ? "50%" : `calc(50% + ${(level - (maxLevel - 1) / 2) * 9}px)`,
              background: COLOR[b.certainty],
            }}
          />
        ))}
      </div>
      {!compact && (
        <div className="relative mt-1 h-4 text-[11px] text-ink-faint">
          {ticks.map((e) => (
            <span key={e.id} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${(((pos.get(e.id) ?? 0) + 0.5) / total) * 100}%` }}>
              {e.number}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
