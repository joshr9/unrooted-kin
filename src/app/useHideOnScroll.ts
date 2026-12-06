import { type RefObject, useEffect, useState } from "react";

const PHONE = "(max-width: 767px)";
/** Past this from the top, scrolling down hides the bar; above it the bar always shows. */
const TOP = 56;
/** Scroll this far down in one direction before hiding, or this far up before showing, so finger jitter doesn't flicker it. */
const DOWN = 40;
const UP = 12;

/**
 * Phones: hide the top bar while reading down, bring it back on the first scroll up.
 * Pages scroll inside their own containers, so this listens (capture phase) to every scroll
 * inside `main` and tracks each container's own position. Route changes show the bar again.
 */
export function useHideOnScroll(main: RefObject<HTMLElement | null>, header: RefObject<HTMLElement | null>, routeKey: string) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => setHidden(false), [routeKey]);

  useEffect(() => {
    const root = main.current;
    if (!root) return;
    const mq = window.matchMedia(PHONE);
    const last = new WeakMap<EventTarget, number>();
    let run = 0; // distance scrolled in the current direction (+ down, − up)
    let isHidden = false;
    const set = (h: boolean) => {
      if (h === isHidden) return;
      isHidden = h;
      run = 0;
      setHidden(h);
    };
    const onScroll = (e: Event) => {
      const el = e.target === document ? document.scrollingElement : (e.target as Element);
      if (!el) return;
      const y = el.scrollTop;
      const prev = last.get(el) ?? y;
      last.set(el, y);
      const dy = y - prev;
      if (!dy) return; // horizontal scrollers (chip rows, tabs) leave scrollTop alone
      if (!mq.matches || y <= TOP) return set(false);
      // Keep it while the account menu or search is open, or the bar has keyboard focus.
      const bar = header.current;
      if (bar && (bar.contains(document.activeElement) || bar.querySelector('[aria-expanded="true"]'))) return set(false);
      run = Math.sign(dy) === Math.sign(run) ? run + dy : dy;
      if (run > DOWN) set(true);
      else if (run < -UP) set(false);
    };
    const onPhoneChange = () => !mq.matches && set(false);
    root.addEventListener("scroll", onScroll, { capture: true, passive: true });
    mq.addEventListener("change", onPhoneChange);
    return () => {
      root.removeEventListener("scroll", onScroll, { capture: true });
      mq.removeEventListener("change", onPhoneChange);
    };
  }, [main, header]);

  return hidden;
}
