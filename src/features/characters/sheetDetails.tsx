// What the lines on a character sheet mean: descriptions from D&D Beyond (loaded when a sheet
// opens, saved on this device so the table's Wi-Fi doesn't matter), short rules notes for the
// numbers (Hint), and rows that open in place to show their text (Expandable).
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { createContext, useContext, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { detailKey, type SheetDetails } from "@/domain/ddbText";
import type { CharacterSheet } from "@/domain/schema";
import { cn } from "@/lib/utils";

const Texts = z.record(z.string(), z.string());
const Details = z.object({ spells: Texts, actions: Texts, features: Texts, items: Texts, properties: Texts });
const Stored = z.object({ fetchedAt: z.string().nullable(), details: Details });

const storageKey = (ddbId: string) => `uk-ddb-details:${ddbId}`;

function readStored(ddbId: string) {
  try {
    const raw = localStorage.getItem(storageKey(ddbId));
    const parsed = raw ? Stored.safeParse(JSON.parse(raw)) : null;
    return parsed?.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeStored(ddbId: string, fetchedAt: string | null, details: SheetDetails) {
  try {
    localStorage.setItem(storageKey(ddbId), JSON.stringify({ fetchedAt, details }));
  } catch {
    // A full or blocked storage only means no offline copy; the descriptions still show now.
  }
}

export type DetailsState = { details: SheetDetails | null; loading: boolean; failed: boolean; url: string };

/**
 * Descriptions for a linked sheet. A copy saved for these same stats is used as is; otherwise
 * they're fetched (the saved copy shows meanwhile, and stays if the fetch fails).
 */
export function useSheetDetails(sheet: CharacterSheet | null): DetailsState {
  const ddbId = sheet?.ddbId ?? "";
  const fetchedAt = sheet?.fetchedAt ?? null;
  // Read once per sheet and stats version, not on every render.
  const stored = useMemo(() => (ddbId ? readStored(ddbId) : null), [ddbId, fetchedAt]);
  const fresh = !!stored && stored.fetchedAt === fetchedAt;
  const q = useQuery({
    queryKey: ["ddb-details", ddbId, fetchedAt],
    enabled: !!ddbId && !!sheet?.stats && !fresh,
    staleTime: Infinity,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const res = await fetch(`/api/ddb/${encodeURIComponent(ddbId)}?details=1`, { headers: { accept: "application/json" } });
      const body = (await res.json().catch(() => null)) as { details?: unknown } | null;
      const parsed = Details.safeParse(body?.details);
      if (!res.ok || !parsed.success) throw new Error("Descriptions unavailable");
      writeStored(ddbId, fetchedAt, parsed.data);
      return parsed.data;
    },
  });
  return {
    details: q.data ?? stored?.details ?? null,
    loading: q.isFetching && !stored,
    failed: q.isError && !stored,
    url: sheet?.url ?? "",
  };
}

const DetailsContext = createContext<DetailsState>({ details: null, loading: false, failed: false, url: "" });
export const DetailsProvider = DetailsContext.Provider;
export const useDetails = () => useContext(DetailsContext);

/** The description for a name in one of the detail collections, if D&D Beyond gave one. */
export function useDescription(kind: keyof SheetDetails, name: string) {
  const state = useDetails();
  return { text: state.details?.[kind][detailKey(name)] ?? null, state };
}

/**
 * A short rules note on a number or term. Opens on hover with a mouse (after a moment, so
 * passing over doesn't flicker) and on tap or keyboard everywhere.
 */
export function Hint({ text, children, className }: { text: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (next: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), ms);
  };
  const mouse = (e: { pointerType: string }) => e.pointerType === "mouse";
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        className={cn("cursor-help rounded-sm text-left decoration-line-strong decoration-dotted underline-offset-[3px] hover:underline focus-visible:underline", className)}
        onPointerEnter={(e) => mouse(e) && later(true, 250)}
        onPointerLeave={(e) => mouse(e) && later(false, 150)}
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={6}
          collisionPadding={10}
          onPointerEnter={(e) => mouse(e) && later(true, 0)}
          onPointerLeave={(e) => mouse(e) && later(false, 150)}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-50 max-w-[260px] rounded-lg border border-line bg-card px-3 py-2 font-sans text-[13px] leading-snug text-ink shadow-lg"
        >
          {text}
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * A row that opens in place to show what it does. The row itself stays as it was (the quick
 * facts); the text appears beneath it in the book type.
 */
export function Expandable({
  kind,
  name,
  extra,
  children,
  className,
}: {
  kind: keyof SheetDetails;
  name: string;
  /** Shown above the description, e.g. a weapon's properties explained. */
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { text, state } = useDescription(kind, name);
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="group flex w-full items-start gap-1.5 rounded-md text-left hover:bg-parchment/50 focus-visible:bg-parchment/50"
      >
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronDown aria-hidden className={cn("mt-1 size-3.5 shrink-0 text-ink-faint transition-transform group-hover:text-forest", open && "rotate-180")} />
      </button>
      {open && (
        <div id={id} className="mt-1 mb-2 rounded-md border-l-2 border-forest/40 bg-parchment/40 py-2 pr-2 pl-3">
          {extra}
          {text ? (
            <Prose text={text} />
          ) : state.loading ? (
            <p className="font-sans text-[13px] text-ink-faint">Loading the description…</p>
          ) : (
            <p className="font-sans text-[13px] text-ink-faint">
              {state.failed ? "The description needs a connection the first time. " : "D&D Beyond has no description for this. "}
              {state.url && (
                <a href={state.url} target="_blank" rel="noopener noreferrer" className="text-forest hover:underline">
                  Open in D&D Beyond
                </a>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 font-book text-[14px] leading-relaxed text-ink">
      {text.split("\n\n").map((p, i) => (
        <p key={i} className={p.startsWith("• ") ? "pl-3 -indent-3" : undefined}>
          {p}
        </p>
      ))}
    </div>
  );
}
