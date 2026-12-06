import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Mobile location sheet. "peek" leaves most of the map usable; drag or tap the handle to
 * expand. Dragging down from peek closes it.
 */
export function BottomSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: (expanded: boolean) => ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef(0);

  useEffect(() => {
    if (!open) setExpanded(false);
  }, [open]);

  if (!open) return null;
  const base = expanded ? "min(82dvh, 100dvh - 120px)" : "calc(112px + env(safe-area-inset-bottom))";
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Location details"
      className={cn(
        "fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)] z-[700] flex flex-col overflow-hidden rounded-t-2xl border-t border-line bg-panel shadow-float",
        drag === null && "transition-[height] duration-200 ease-out",
      )}
      style={{
        height: drag === null ? base : `calc(${base} - ${drag}px)`,
      }}
    >
      <button
        aria-label={expanded ? "Collapse details" : "Expand details"}
        className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
        onClick={() => setExpanded((x) => !x)}
        onPointerDown={(e) => {
          start.current = e.clientY;
          setDrag(0);
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => drag !== null && setDrag(e.clientY - start.current)}
        onPointerUp={() => {
          const d = drag ?? 0;
          setDrag(null);
          if (Math.abs(d) < 6) return; // treat as tap (onClick handles it)
          if (d < -40) setExpanded(true);
          else if (d > 40) (expanded ? setExpanded(false) : onClose());
        }}
      >
        <span className="h-1.5 w-10 rounded-full bg-line-strong" />
      </button>
      <div className={cn("relative min-h-0 flex-1", !expanded && "overflow-hidden")} onClickCapture={(e) => {
        if (!expanded && !(e.target as HTMLElement).closest("button, a")) setExpanded(true);
      }}>
        {children(expanded)}
      </div>
    </div>
  );
}
