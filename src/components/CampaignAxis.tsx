// The shared campaign axis, session 1 → N (docs/lore-redesign/shared-patterns.md): a chapter
// header that zooms, tracks with gridlines, the newest-session line, the active span and a
// hover session guide, and BeatDot buttons on them. All positions come from src/domain/lore.ts.
import type { ReactNode } from "react";
import { chapterSegments, gridlines, inDomain, pct, tipSide, type Axis, type Domain } from "@/domain/lore";
import type { Certainty } from "@/domain/schema";
import { cn } from "@/lib/utils";
import "./atlas.css";

const at = (p: number) => `${p.toFixed(3)}%`;

/** Chapter buttons with ranges; clicking one zooms, clicking it again resets. "LATEST · N" under the line. */
export function AxisChapters({
  axis,
  domain,
  onZoom,
  trackRef,
  className,
}: {
  axis: Axis;
  domain: Domain;
  onZoom: (chapterId: string | null) => void;
  trackRef?: (el: HTMLElement | null) => void;
  className?: string;
}) {
  return (
    <span ref={trackRef} className={cn("relative block h-[34px]", className)}>
      {chapterSegments(axis, domain).map(({ chapter: c, left, width }) => {
        const on = domain.chapter?.id === c.id;
        const range = c.from === c.to ? `${c.from}` : `${c.from}–${c.to}`;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onZoom(on ? null : c.id)}
            title={on ? `${c.title} · click to show all sessions` : `Zoom into ${c.title} (sessions ${range})`}
            aria-label={on ? `${c.title}, sessions ${range}. Show all sessions` : `Zoom into ${c.title}, sessions ${range}`}
            className="axis-chapter absolute top-0 h-[34px] overflow-hidden rounded-r-[4px] pt-0.5 pl-[5px] text-left font-sans text-[10.5px] leading-[13px] whitespace-nowrap"
            style={{ left: at(left), width: at(width) }}
          >
            <span className="block truncate">{c.title.replace(/^The /, "")}</span>
            <span className="block truncate opacity-75">{range}</span>
          </button>
        );
      })}
      {axis.latest && inDomain(axis.n, domain) && (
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
  span: { first: number | null; last: number | null };
  /** No dated beats: the span is drawn in a quieter colour. */
  mentionsOnly?: boolean;
  height: number;
  children?: ReactNode;
  className?: string;
}) {
  let bar: { left: number; width: number } | null = null;
  if (span.first != null && span.last != null) {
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
