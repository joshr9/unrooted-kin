import { Compass, Home, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Button } from "@/components/ui/button";
import { isChunkLoadError, reloadForNewBuild } from "./staleBuild";

function describe(error: unknown): string {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`.trim();
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Shown when a page fails to load or render. Inside the shell (`inShell`) the navigation stays
 * usable around it; at the root it stands alone, so it links home with a plain anchor.
 */
export function RouteError({ inShell = false }: { inShell?: boolean }) {
  const error = useRouteError();
  const stale = isChunkLoadError(error);
  // A stale build fixes itself with one reload; show the page only if that didn't happen.
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    if (stale && reloadForNewBuild()) setReloading(true);
  }, [stale]);

  if (import.meta.env.DEV && !stale) console.error(error);

  const title = stale ? "The atlas has been redrawn" : "A page tore loose";
  const body = stale
    ? "A newer version of Unrooted Kin went up while this tab was open. Reload to pick up the fresh pages; nothing you saved is lost."
    : "Something went wrong opening this page. Reloading usually mends it. Your campaign data is safe.";

  return (
    <div className={inShell ? "flex min-h-[60vh] items-center justify-center px-4 py-12" : "flex min-h-dvh items-center justify-center bg-ivory px-4 py-12 text-ink"}>
      <div role="alert" className="w-full max-w-md rounded-2xl border border-line bg-panel px-7 py-9 text-center shadow-sm">
        <Compass className="mx-auto size-9 text-gold" strokeWidth={1.5} aria-hidden />
        <p className="mt-4 font-ledger text-sm tracking-wide text-ink-faint">{stale ? "new version" : "unexpected error"}</p>
        <h1 className="mt-1 text-4xl leading-tight text-ink">{title}</h1>
        <p className="mx-auto mt-3 max-w-sm text-ui text-ink-soft">{reloading ? "Fetching the new pages…" : body}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => window.location.reload()} disabled={reloading}>
            <RotateCw className={reloading ? "animate-spin" : undefined} /> Reload
          </Button>
          <Button variant="secondary" asChild>
            {inShell ? (
              <Link to="/">
                <Home /> Where we left off
              </Link>
            ) : (
              <a href="/">
                <Home /> Where we left off
              </a>
            )}
          </Button>
        </div>
        {!stale && (
          <details className="mt-6 text-left">
            <summary className="cursor-pointer text-center font-ledger text-sm text-ink-faint hover:text-ink-soft">details for the DM</summary>
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-parchment p-3 font-mono text-xs whitespace-pre-wrap text-ink-soft">{describe(error)}</pre>
          </details>
        )}
      </div>
    </div>
  );
}
