import { AlertTriangle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin text-ink-faint", className)} aria-hidden />;
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-ink-soft">
      <Spinner /> {label}
    </div>
  );
}

export function EmptyState({ icon, title, children, className }: { icon?: ReactNode; title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-10 text-center", className)}>
      {icon && <div className="mb-3 text-ink-faint [&_svg]:size-6">{icon}</div>}
      <p className="font-book text-lg font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="m-4 rounded-xl border border-rust/30 bg-rust-wash p-4 text-sm text-rust">
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className="size-4" /> Something went wrong
      </div>
      <p className="mt-1 text-ink-soft">{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && (
        <button className="mt-2 font-medium underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
