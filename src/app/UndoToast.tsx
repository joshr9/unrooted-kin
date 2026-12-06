import { Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useCampaignMutations, useLastActivity } from "@/app/data";
import { useSession } from "@/app/session";

/** "Moved Muddington · Undo" for a few seconds after every change. */
export function UndoToast() {
  const { last, dismiss } = useLastActivity();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!last) return;
    const t = setTimeout(dismiss, last.undoes ? 3500 : 8000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id]);

  if (!last) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(16px+env(safe-area-inset-bottom))] left-1/2 z-[1100] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-xl bg-[#2a2925] py-2 pr-2 pl-4 text-[14px] text-[#f6efdc] shadow-float md:bottom-6"
    >
      <span className="min-w-0 truncate">{last.label}</span>
      {!last.undoes && canEdit && (
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await m.undo(last);
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#eac76c] px-2.5 py-1 font-medium text-[#2a2925] hover:brightness-105 disabled:opacity-60"
        >
          <Undo2 className="size-4" /> Undo
        </button>
      )}
      <button onClick={dismiss} aria-label="Dismiss" className="shrink-0 rounded p-1 text-[#f6efdc]/70 hover:text-[#f6efdc]">
        <X className="size-4" />
      </button>
    </div>
  );
}
