// The shared campaign axis, session 1 → N (docs/lore-redesign/shared-patterns.md): a chapter
// header that zooms, tracks with gridlines, the newest-session line, the active span and a
// hover session guide, and BeatDot or SessionTick buttons on them. All positions come from src/domain/lore.ts.
import type { ReactNode } from "react";
import { chapterSegments, gridlines, inDomain, pct, tipSide, type Axis, type AxisChapter, type Domain } from "@/domain/lore";
import type { TickState } from "@/domain/journal";
import type { Certainty } from "@/domain/schema";
import { cn } from "@/lib/utils";
import "./atlas.css";

const at = (p: number) => `${p.toFixed(3)}%`;

/**
 * Chapter buttons with ranges; clicking one zooms, clicking it again resets. "LATEST · N" under the line.
 * With `onOpen` instead of `onZoom` (the Journal), a chapter opens rather than zooms, `current` marks the
 * selected session's chapter, and `slim` shows one line of title only.
 */
export function AxisChapters({
  axis,
  domain,
  onZoom,
  onOpen,
  current,
  slim,
  latest = true,
  trackRef,
  className,
}: {
  axis: Axis;
  domain: Domain;
  onZoom?: (chapterId: string | null) => void;
  onOpen?: (chapter: AxisChapter) => void;
  current?: string | null;
  slim?: boolean;
  /** Show the "LATEST · N" flag (default true). */
  latest?: boolean;
  trackRef?: (el: HTMLElement | null) => void;
  className?: string;
}) {
  return (
    <span ref={trackRef} className={cn("relative block", slim ? "h-[20px]" : "h-[34px]", className)}>
      {chapterSegments(axis, domain).map(({ chapter: c, left, width }) => {
        const on = domain.chapter?.id === c.id;
        const range = c.from === c.to ? `${c.from}` : `${c.from}–${c.to}`;
        const label = onOpen
          ? { title: `${c.title} · ${range} — open its latest session`, aria: `${c.title}, sessions ${range}. Open its latest session` }
          : on
            ? { title: `${c.title} · click to show all sessions`, aria: `${c.title}, sessions ${range}. Show all sessions` }
            : { title: `Zoom into ${c.title} (sessions ${range})`, aria: `Zoom into ${c.title}, sessions ${range}` };
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={onOpen ? undefined : on}
            data-current={current === c.id || undefined}
            onClick={() => (onOpen ? onOpen(c) : onZoom?.(on ? null : c.id))}
            title={label.title}
            aria-label={label.aria}
            className={cn(
              "axis-chapter absolute top-0 overflow-hidden rounded-r-[4px] pl-[5px] text-left font-sans whitespace-nowrap",
              slim ? "h-[20px] pt-[3px] text-[12px] leading-[14px]" : "h-[34px] pt-0.5 text-[10.5px] leading-[13px]",
            )}
            style={{ left: at(left), width: at(width) }}
          >
            <span className="block truncate">{slim ? c.title : c.title.replace(/^The /, "")}</span>
            {!slim && <span className="block truncate opacity-75">{range}</span>}
          </button>
        );
      })}
      {latest && axis.latest && inDomain(axis.n, domain) && (
        <span
          className="axis-latest absolute -bottom-[21px] -translate-x-full rounded-l-[8px] px-[7px] py-px font-sans text-[10px] tracking-[0.06em] whitespace-nowrap"
          style={{ left: at(pct(axis.n, domain)) }}
        >
          LATEST · {axis.n}
        </span>
      )}
    </span>
  );
}

/** One lane's track: gridlines at chapter starts, the newest-session line, the active span and its dots. */
export function AxisTrack({
  axis,
  domain,
  span,
  mentionsOnly,
  height,
  children,
  className,
}: {
  axis: Axis;
  domain: Domain;
  /** The lane's active stretch; leave out for a bare axis (the Journal's ticks). */
  span?: { first: number | null; last: number | null };
  /** No dated beats: the span is drawn in a quieter colour. */
  mentionsOnly?: boolean;
  height: number;
  children?: ReactNode;
  className?: string;
}) {
  let bar: { left: number; width: number } | null = null;
  if (span && span.first != null && span.last != null) {
    const a = Math.max(domain.lo, span.first);
    const b = Math.min(domain.hi, span.last);
    if (b >= a) bar = { left: pct(a, domain), width: Math.max(0.4, pct(b, domain) - pct(a, domain)) };
  }
  return (
    <div data-track className={cn("axis-track relative", className)} style={{ height }}>
      {gridlines(axis, domain).map((x) => (
        <span key={x} aria-hidden className="axis-grid absolute inset-y-0 w-px" style={{ left: at(pct(x, domain)) }} />
      ))}
      {inDomain(axis.n, domain) && <span aria-hidden className="axis-now absolute inset-y-0 w-0" style={{ left: at(pct(axis.n, domain)) }} />}
      {/* The hover session guide: its position is a CSS variable set once on the board. */}
      <span aria-hidden className="axis-guide pointer-events-none absolute inset-y-0 hidden w-px" style={{ left: "var(--guide-x)" }} />
      {bar && (
        <span
          aria-hidden
          data-mentions-only={mentionsOnly || undefined}
          className="axis-span absolute top-1/2 -mt-[2px] h-1 rounded-[2px]"
          style={{ left: at(bar.left), width: at(bar.width) }}
        />
      )}
      {children}
    </div>
  );
}

export type BeatDotProps = {
  /** Session number the dot sits on. */
  n: number;
  domain: Domain;
  /** Certainty colour, or "mention" for a hollow ring (mentioned, no dated beat). */
  kind: Certainty | "mention";
  size: number;
  label: string;
  tip: { head: string; text: string; foot?: string };
  /** Search matched this beat: gold ring. */
  hit?: boolean;
  /** Search is on and this beat isn't a match. */
  faded?: boolean;
  /** The beat just opened. */
  focused?: boolean;
  onOpen: () => void;
};

/** A beat on the axis: a real button with a tooltip on hover and keyboard focus. Click or tap opens it. */
export function BeatDot({ n, domain, kind, size, label, tip, hit, faded, focused, onOpen }: BeatDotProps) {
  const p = pct(n, domain);
  return (
    <button
      type="button"
      className="beat-dot"
      data-c={kind}
      data-hit={hit || undefined}
      data-faded={faded || undefined}
      data-focus={focused || undefined}
      aria-label={label}
      onClick={onOpen}
      style={{ left: at(p), width: size, height: size }}
    >
      <span className="beat-tip font-sans" data-side={tipSide(p)} aria-hidden>
        <span className="beat-tip-head mb-[3px] block text-[11px] tracking-[0.08em] uppercase">{tip.head}</span>
        <span className="block">{tip.text}</span>
        {tip.foot && <span className="beat-tip-foot mt-1 block italic">{tip.foot}</span>}
      </span>
    </button>
  );
}

/**
 * One session as a bar on the axis (the Journal's timeline): a real button, sized to its share of the
 * domain. States: dimmed, a search hit, a character's tone, selected; `latest` caps the newest session.
 * Colours read --tick, --tick-dim, --tick-hit, --tick-tone, --tick-on and --tick-latest, with token defaults.
 */
export function SessionTick({
  n,
  domain,
  state,
  latest,
  label,
  current,
  onOpen,
}: {
  n: number;
  domain: Domain;
  state: TickState;
  latest?: boolean;
  label: string;
  current?: boolean;
  onOpen: () => void;
}) {
  const step = 100 / (domain.hi - domain.lo);
  return (
    <button
      type="button"
      className="axis-tick"
      data-state={state}
      data-latest={latest || undefined}
      aria-label={label}
      aria-current={current ? "true" : undefined}
      title={label}
      onClick={onOpen}
      style={{ left: `calc(${at(pct(n - 0.5, domain))} + 1px)`, width: `max(2px, calc(${at(step)} - 2px))` }}
    />
  );
}
