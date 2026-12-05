import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { cropPosition, positionsAsOf, prevNext } from "@/domain/journal";
import type { JournalModel } from "./model";
import { KIND_COLOR } from "./SessionReader";

/** Full-screen recap for a TV at the table. Focus is trapped; Esc or Close dismisses. Always dark. */
export function PresentRecap({ m, onClose }: { m: JournalModel; onClose: () => void }) {
  // Give focus back to whatever opened the recap when it closes.
  const returnTo = useRef<Element | null>(document.activeElement);
  useEffect(() => () => (returnTo.current as HTMLElement | null)?.focus?.(), []);
  const s = m.selected!;
  const isLatest = s.id === m.latest?.id;
  const chapter = m.journal.chapters.find((c) => c.chapter.id === s.chapterId)?.chapter;
  const positionOf = positionsAsOf(m.data, s.episode.order);
  const at = [...s.placeIds].reverse().find((id) => positionOf(id)) ?? chapter?.focus;
  const name = (id: string) => m.location(id)?.name ?? id;
  const { prev, next } = prevNext(m.journal, s.id);
  const party = m.location(m.partyAt)?.name;
  const where = isLatest ? (party ? `Where we left off: ${party}` : "") : s.placeIds.length ? `This session: ${s.placeIds.map(name).join(" → ")}` : "";

  return (
    <D.Root open onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Content className="journal-present j-fade fixed inset-0 z-[1100] overflow-auto bg-[#0A0C0B] font-sans text-[#F2EEE6] focus:outline-none" aria-describedby={undefined}>
          <div className="j-atlas absolute inset-0 opacity-40" style={{ backgroundSize: "240% auto", backgroundPosition: cropPosition(at ? positionOf(at) : null, 2.4, 16 / 9) }} aria-hidden />
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, #0A0C0B 0%, rgb(10 12 11 / 0.9) 45%, rgb(10 12 11 / 0.55) 100%)" }} aria-hidden />
          <div className="relative mx-auto flex min-h-full max-w-[1180px] flex-col gap-[3.2vh] px-[6vw] py-[6vh]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-serif text-[15px] font-semibold tracking-[0.18em] text-[#C4D8C6] uppercase">{isLatest ? "Previously on Unrooted Kin" : "From the journal"}</span>
              {chapter && <span className="text-[15px] text-[#A9A59C]">{chapter.title}</span>}
              <span className="flex-1" />
              <D.Close className="flex h-11 items-center gap-2 rounded-full bg-[rgb(236_232_225/0.08)] px-4 text-[15px] hover:bg-[rgb(236_232_225/0.14)]">
                Close <X className="size-4" aria-hidden />
              </D.Close>
            </div>
            <div className="max-w-[900px]">
              <p className="mb-2.5 text-[20px] text-[#9DB8A0] tabular-nums">Session {s.n}</p>
              <D.Title className="font-book text-[clamp(40px,6vw,76px)] leading-[1.04] font-bold">{s.episode.title}</D.Title>
            </div>
            <p className="max-w-[880px] font-book text-[clamp(20px,2.1vw,28px)] leading-normal text-[#E8E4DC]">{s.episode.summary}</p>
            {where && <p className="text-[19px] text-[#C9C5BC]">{where}</p>}
            {s.events.length > 0 && (
              <div className="mt-[1vh] grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                {s.events.map((e) => (
                  <div key={e.id} className="rounded-[14px] border border-[rgb(236_232_225/0.08)] bg-[rgb(23_27_25/0.82)] px-5 py-[18px]">
                    <span className="text-[13px] tracking-[0.1em] uppercase" style={{ color: KIND_COLOR[e.kind] }}>{e.kind}</span>
                    <p className="mt-1.5 mb-1 font-book text-[21px] leading-tight font-bold">{e.title}</p>
                    {e.summary && <p className="text-[17px] leading-normal text-[#C9C5BC]">{e.summary}</p>}
                  </div>
                ))}
              </div>
            )}
            <span className="flex-1" />
            <div className="flex flex-wrap items-center gap-3 border-t border-[rgb(236_232_225/0.1)] pt-[2vh]">
              {prev && (
                <button type="button" onClick={() => m.select(prev.id)} className="h-11 rounded-full bg-[rgb(236_232_225/0.06)] px-[18px] text-[16px] hover:bg-[rgb(236_232_225/0.12)]">
                  ← Session {prev.n}
                </button>
              )}
              {next && (
                <button type="button" onClick={() => m.select(next.id)} className="h-11 rounded-full bg-[rgb(236_232_225/0.06)] px-[18px] text-[16px] hover:bg-[rgb(236_232_225/0.12)]">
                  Session {next.n} →
                </button>
              )}
              <span className="flex-1" />
              <span className="text-[14px] text-[#8C887F]">Unrooted Kin · Dirge</span>
            </div>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
