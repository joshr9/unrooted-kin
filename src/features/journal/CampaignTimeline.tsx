import { tickState } from "@/domain/journal";
import type { JournalModel } from "./model";

/** One tick per session, grouped into chapter segments; lights search hits, a focused thread or my character. */
export function CampaignTimeline({ m }: { m: JournalModel }) {
  const { journal, selected, latest, highlight } = m;
  const toned = !!highlight.toneCharacterId;
  const hintTone = toned ? "text-(--j-text)" : highlight.mode === "none" ? "text-(--j-faint)" : "text-(--j-gold-text)";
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
      <div className="flex h-7 items-end gap-1.5 sm:gap-1.5">
        {journal.chapters.map((c) => (
          <div key={c.chapter.id} className="flex h-7 basis-0 items-end gap-[2px]" style={{ flexGrow: c.sessions.length }} title={`${c.chapter.title} · ${c.from}–${c.to}`}>
            {c.sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                className="j-tick"
                data-state={tickState(s.id, selected?.id, highlight)}
                data-latest={s.id === latest?.id}
                aria-label={`Session ${s.n}: ${s.episode.title}`}
                aria-current={s.id === selected?.id ? "true" : undefined}
                title={`Session ${s.n}: ${s.episode.title}`}
                onClick={() => m.select(s.id)}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="j-tl-labels mt-1 flex gap-1.5">
        {journal.chapters.map((c) => {
          const current = c.chapter.id === selected?.chapterId;
          const last = c.sessions[c.sessions.length - 1]!;
          return (
            <button
              key={c.chapter.id}
              type="button"
              onClick={() => m.select(last.id)}
              title={`${c.chapter.title} · ${c.from}–${c.to} — open its latest session`}
              className={`j-seg-label min-w-0 basis-0 truncate border-t pt-1 text-left text-[12px] ${current ? "border-(--j-sage) text-(--j-text)!" : "border-(--j-line-strong)"}`}
              style={{ flexGrow: c.sessions.length }}
            >
              {c.chapter.title}
            </button>
          );
        })}
      </div>
    </section>
  );
}
