// Remembering where a list page was left, so its detail page's back link (or the browser's
// Back) returns to the same filters, search, zoom and scroll. Filters live in the list's URL;
// this records that URL and the scroll position per list, for this tab only.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router";

const urlKey = (key: string) => `unrooted-kin:${key}:index-url`;
const scrollKey = (key: string) => `unrooted-kin:${key}:scroll`;

/** State to pass on a link back to the list so it restores its scroll (Back does this anyway). */
export const RETURN_STATE = { restoreScroll: true } as const;

/** Where the list was last left (path and query), for a detail page's back link. */
export function returnUrl(key: string, fallback: string): string {
  try {
    return sessionStorage.getItem(urlKey(key)) || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Call on the list page; attach the returned ref to its scroller. Records the list's URL as it
 * changes and its scroll as it scrolls, and restores the scroll on Back or a RETURN_STATE link.
 */
export function useReturnPosition<T extends HTMLElement = HTMLDivElement>(key: string) {
  const ref = useRef<T | null>(null);
  const navType = useNavigationType();
  const loc = useLocation();
  const restore = navType === "POP" || (loc.state as { restoreScroll?: boolean } | null)?.restoreScroll === true;

  useEffect(() => {
    try {
      sessionStorage.setItem(urlKey(key), loc.pathname + loc.search);
    } catch {
      // Storage blocked: back goes to the plain list.
    }
  }, [key, loc.pathname, loc.search]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (restore) {
      const y = Number(sessionStorage.getItem(scrollKey(key)) ?? 0);
      if (y) el.scrollTop = y;
    }
    const save = () => {
      try {
        sessionStorage.setItem(scrollKey(key), String(el.scrollTop));
      } catch {
        // Storage blocked: Back starts at the top.
      }
    };
    // Saved as it scrolls (throttled) and once more on the way out.
    let last = 0;
    const onScroll = () => {
      const now = Date.now();
      if (now - last > 120) {
        last = now;
        save();
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      save();
      el.removeEventListener("scroll", onScroll);
    };
    // Restore once per mount; later renders must not jump the list.
  }, [key]);

  return ref;
}

/** Small per-person settings in localStorage, parsed defensively. */
export function useStoredPrefs<P extends object>(key: string, parse: (raw: string | null) => P) {
  const [prefs, setState] = useState<P>(() => {
    try {
      return parse(localStorage.getItem(key));
    } catch {
      return parse(null);
    }
  });
  const setPrefs = useCallback(
    (patch: Partial<P>) =>
      setState((p) => {
        const next = { ...p, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage full or blocked: settings just won't persist.
        }
        return next;
      }),
    [key],
  );
  return [prefs, setPrefs] as const;
}
