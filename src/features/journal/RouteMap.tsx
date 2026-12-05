import { frameRoute, routeCaption, sessionRoute, type Session } from "@/domain/journal";
import type { NormPoint } from "@/domain/schema";

const ASPECT = 2.4;

/**
 * The session's route on a crop of the atlas: numbered pins in visit order, a dashed line between
 * them, and a ◆ where the party is now when viewing an older session. Unplaced places are counted,
 * never drawn.
 */
export function RouteMap({
  session,
  positionOf,
  partyAt,
  isLatest,
  fallback,
  name,
}: {
  session: Session;
  /** Positions as of this session. */
  positionOf: (id: string) => NormPoint | null;
  /** The party's current place and its position today. */
  partyAt: { id: string; pos: NormPoint | null } | null;
  isLatest: boolean;
  fallback: { title: string; pos: NormPoint | null };
  name: (id: string) => string;
}) {
  const { mapped, unmapped } = sessionRoute(session, positionOf);
  const frame = frameRoute(mapped.length ? mapped.map((p) => p.pos) : fallback.pos ? [fallback.pos] : [], ASPECT);
  const pins = mapped.map((p) => ({ ...p, at: frame.at(p.pos) })).filter((p) => frame.inView(p.at));
  const party = partyAt?.pos ? frame.at(partyAt.pos) : null;
  const partyShown = !!party && frame.inView(party) && !isLatest;
  const places = session.placeIds.map(name);
  return (
    <figure className="mb-6">
      <div
        className="j-atlas relative w-full overflow-hidden rounded-xl shadow-[inset_0_0_0_1px_var(--j-line-strong)]"
        style={{ aspectRatio: `${ASPECT} / 1`, backgroundSize: frame.backgroundSize, backgroundPosition: frame.backgroundPosition }}
        role="img"
        aria-label={`Dirge atlas with this session’s route: ${places.join(", ") || "no place recorded"}`}
      >
        {mapped.length > 1 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
            <polyline
              points={mapped.map((p) => { const a = frame.at(p.pos); return `${a.left.toFixed(2)},${a.top.toFixed(2)}`; }).join(" ")}
              fill="none"
              stroke="#F2EEE6"
              strokeWidth={2}
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
              opacity={0.9}
            />
          </svg>
        )}
        {pins.map((p) => (
          <span key={p.id} className="pointer-events-none absolute flex -translate-x-[11px] -translate-y-1/2 items-center gap-1.5" style={{ left: `${p.at.left}%`, top: `${p.at.top}%` }} aria-hidden>
            <span className="grid size-[22px] place-items-center rounded-full bg-[#9DB8A0] text-[12px] font-bold text-[#0F1311] shadow-[0_0_0_3px_rgb(15_18_17/0.6)]">{p.i}</span>
            <span className="text-[13px] font-semibold whitespace-nowrap text-[#F6F2EA] [text-shadow:0_1px_6px_rgb(0_0_0/0.95)]">{name(p.id)}</span>
          </span>
        ))}
        {partyShown && party && (
          <span className="pointer-events-none absolute flex -translate-x-[7px] -translate-y-1/2 items-center gap-1.5" style={{ left: `${party.left}%`, top: `${party.top}%` }} aria-hidden>
            <span className="size-[13px] rotate-45 bg-[#E0B97A] shadow-[0_0_0_3px_rgb(15_18_17/0.6)]" />
            <span className="text-[12px] whitespace-nowrap text-[#F6E7CC] [text-shadow:0_1px_6px_rgb(0_0_0/0.95)]">Party now</span>
          </span>
        )}
      </div>
      <figcaption className="mt-2 text-[13px] text-(--j-faint)">{routeCaption(mapped.length, unmapped, partyShown, fallback.title)}</figcaption>
    </figure>
  );
}
