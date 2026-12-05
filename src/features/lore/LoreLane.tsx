import { memo } from "react";
import { Link } from "react-router";
import { AxisTrack, BeatDot } from "@/components/CampaignAxis";
import { CERTAINTY_LABEL, beatLabel, inDomain, laneMeta, type Axis, type Domain, type LoreMatch } from "@/domain/lore";
import type { CastEntry } from "@/domain/characters";
import { cn } from "@/lib/utils";
import { CharacterPortrait } from "../characters/CharacterPortrait";
import type { LaneData } from "./model";

const SIZE = {
  thread: { track: 64, dot: 13, title: "text-[19px]", clamp: "line-clamp-2", pad: "py-2.5" },
  mystery: { track: 64, dot: 13, title: "text-[19px] italic", clamp: "line-clamp-1", pad: "py-2.5" },
  faction: { track: 46, dot: 11, title: "text-[16.5px]", clamp: "", pad: "py-[5px]" },
  item: { track: 34, dot: 11, title: "text-[15.5px]", clamp: "", pad: "py-[5px]" },
  other: { track: 34, dot: 11, title: "text-[15.5px]", clamp: "", pad: "py-[5px]" },
} as const;

/** One lore entry as a lane: its title block, then its beats and mentions on the shared axis. */
export const LoreLane = memo(function LoreLane({
  lane,
  axis,
  domain,
  match,
  searching,
  current,
  dim,
  cast,
  onOpen,
}: {
  lane: LaneData;
  axis: Axis;
  domain: Domain;
  match: LoreMatch;
  searching: boolean;
  /** The entry last opened: highlighted. */
  current: boolean;
  /** The lens is on and my character isn't part of it. */
  dim: boolean;
  cast: Map<string, CastEntry>;
  onOpen: (entryId: string, beatId?: string) => void;
}) {
  const { entry: l, group, timeline: t, members } = lane;
  const s = SIZE[group];
  const big = group === "thread" || group === "mystery";
  const beatSessions = new Set(t.beats.map((b) => b.session.id));
  const faces = group === "faction" ? members.slice(0, 5).map((c) => cast.get(c.id)).filter((e): e is CastEntry => !!e) : [];
  return (
    <div
      id={`lane-${l.id}`}
      className={cn("lore-lane flex items-center border-b border-line", s.pad)}
      data-on={current || undefined}
      data-dim={dim || undefined}
    >
      <Link
        to={`/lore/${l.id}`}
        onClick={() => onOpen(l.id)}
        aria-current={current ? "true" : undefined}
        className="lore-lab flex w-[290px] flex-none flex-col justify-center self-stretch rounded-md py-1 pr-4 pl-2"
      >
        <span className={cn("lore-name block font-book leading-[1.2] font-bold", s.title)}>{l.title}</span>
        {big && l.summary && <span className={cn("mt-0.5 block font-sans text-[13px] leading-[1.35] text-ink-soft", s.clamp)}>{l.summary}</span>}
        <span className="mt-[3px] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-sans text-[12px] text-ink-faint">
          {faces.length > 0 && (
            <span className="mr-1 flex" aria-hidden>
              {faces.map((e) => (
                <CharacterPortrait key={e.character.id} entry={e} size="mini" className="lore-face -mr-[5px]" />
              ))}
            </span>
          )}
          <span>{laneMeta(group, t, members.length)}</span>
          {big && lane.lately && (
            <span className="lore-lately flex-none rounded-[8px] border px-1.5 text-[10px] tracking-[0.08em]">ACTIVE LATELY</span>
          )}
        </span>
      </Link>
      <AxisTrack axis={axis} domain={domain} span={t} mentionsOnly={t.beats.length === 0} height={s.track} className="lore-trk mr-2 flex-1">
        {t.beats
          .filter((b) => inDomain(b.session.n, domain))
          .map((b) => (
            <BeatDot
              key={b.fact.id}
              n={b.session.n}
              domain={domain}
              kind={b.fact.certainty}
              size={s.dot}
              label={beatLabel(b)}
              tip={{ head: `Session ${b.session.n} · ${CERTAINTY_LABEL[b.fact.certainty]}`, text: b.fact.text, foot: b.session.title }}
              hit={match.beatIds.has(b.fact.id)}
              faded={searching && !match.entryHit && !match.beatIds.has(b.fact.id)}
              onOpen={() => onOpen(l.id, b.fact.id)}
            />
          ))}
        {t.mentions
          .filter((m) => !beatSessions.has(m.id) && inDomain(m.n, domain))
          .map((m) => (
            <BeatDot
              key={m.id}
              n={m.n}
              domain={domain}
              kind="mention"
              size={10}
              label={`Session ${m.n}: mentioned, no dated beat`}
              tip={{ head: `Session ${m.n} · Mentioned`, text: "Comes up in this session; no dated beat recorded yet.", foot: m.title }}
              faded={searching && !match.entryHit}
              onOpen={() => onOpen(l.id)}
            />
          ))}
      </AxisTrack>
    </div>
  );
});
