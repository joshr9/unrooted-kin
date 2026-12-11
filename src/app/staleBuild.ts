/**
 * A tab left open across a deploy still points at the old build's chunk files, which the new
 * deploy no longer serves: opening a page that wasn't loaded yet then fails to import. A reload
 * picks up the new build. We reload once by ourselves; if it fails again soon after, the error
 * page shows instead of looping.
 */
const KEY = "uk:stale-build-reload";
const WINDOW_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (CSS )?chunk|Unable to preload CSS/i.test(
    msg,
  );
}

/** Reload to get the new build, unless we already did moments ago. Returns whether it reloads. */
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < WINDOW_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // no storage: can't guard against a loop, so let the error page handle it
  }
  window.location.reload();
  return true;
}

/** Vite fires this when a lazily loaded chunk (or its CSS) fails to load. */
export function listenForStaleBuild() {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewBuild()) event.preventDefault();
  });
}
