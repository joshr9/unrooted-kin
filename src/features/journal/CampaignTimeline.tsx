import { useMemo } from "react";
import { AxisChapters, AxisTrack, SessionTick } from "@/components/CampaignAxis";
import { CHAPTERS } from "@/data/seed/chapters";
import { tickState } from "@/domain/journal";
import { axisDomain, buildAxis } from "@/domain/lore";
import type { JournalModel } from "./model";

/**
 * The campaign as one shared axis (src/components/CampaignAxis.tsx): a tick per session with gridlines
 * at chapter starts; lights search hits, a focused thread or my character. Chapter labels open that
 * chapter's latest session.
 */
export function CampaignTimeline({ m }: { m: JournalModel }) {
  const { journal, data, selected, latest, highlight } = m;
  const axis = useMemo(() => buildAxis(data.episodes, CHAPTERS), [data.episodes]);
  const domain = useMemo(() => axisDomain(axis), [axis]);
  const toned = !!highlight.toneCharacterId;
  const hintTone = toned ? "text-(--j-text)" : highlight.mode === "none" ? "text-(--j-faint)" : "text-(--j-gold-text)";
  const openChapter = (id: string) => {
    const c = journal.chapters.find((x) => x.chapter.id === id);
    const last = c?.sessions[c.sessions.length - 1];
    if (last) m.select(last.id);
  };
  return (
    <section aria-label="Campaign timeline" className="j-timeline flex-none border-b border-(--j-line) bg-(--j-rail) px-4 pt-3 pb-2.5 sm:px-6">
      {/* On compact screens this line only appears while the timeline is lighting something. */}
      <div className="j-tl-head mb-1.5 flex items-baseline gap-2.5" data-active={highlight.mode !== "none" || undefined}>
        <p className="j-eyebrow j-tl-eyebrow">Campaign · {journal.sessions.length} sessions</p>
        <span className={`flex min-w-0 items-center gap-1.5 text-[13px] ${hintTone}`} aria-live="polite">
          {toned && <span className="size-2.5 flex-none rounded-full bg-(--j-hl)" aria-hidden />}
          <span className="truncate">{highlight.hint}</span>
        </span>
      </div>
      <AxisTrack axis={axis} domain={domain} height={28}>
        {journal.sessions.map((s) => (
          <SessionTick
            key={s.id}
            n={s.n}
            domain={domain}
            state={tickState(s.id, selected?.id, highlight)}
            latest={s.id === latest?.id}
            current={s.id === selected?.id}
            label={`Session ${s.n}: ${s.episode.title}`}
            onOpen={() => m.select(s.id)}
          />
        ))}
      </AxisTrack>
      <AxisChapters
        axis={axis}
        domain={domain}
        slim
        latest={false}
        current={selected?.chapterId}
        onOpen={(c) => openChapter(c.id)}
        className="j-tl-labels mt-1"
      />
    </section>
  );
}
