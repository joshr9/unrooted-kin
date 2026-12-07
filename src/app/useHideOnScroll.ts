import { type RefObject, useEffect, useRef, useState } from "react";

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
  // What the scroll handler last decided; shared so a route change resets it too (otherwise the
  // handler would think the bar is still hidden and never hide it again).
  const isHidden = useRef(false);

  useEffect(() => {
    isHidden.current = false;
    setHidden(false);
  }, [routeKey]);

  useEffect(() => {
    const root = main.current;
    if (!root) return;
    const mq = window.matchMedia(PHONE);
    const last = new WeakMap<EventTarget, number>();
    let run = 0; // distance scrolled in the current direction (+ down, − up)
    const set = (h: boolean) => {
      if (h === isHidden.current) return;
      isHidden.current = h;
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
      // Keep it while the account menu or search is open, or someone is tabbing through it. Only
      // :focus-visible counts: tapping a tab leaves focus on it, which must not pin the bar.
      const bar = header.current;
      if (bar?.querySelector(':focus-visible, [aria-expanded="true"]')) return set(false);
      run = Math.sign(dy) === Math.sign(run) ? run + dy : dy;
      if (run > DOWN) set(true);
      else if (run < -UP) set(false);
    };
    // Note where each scroller under the finger (or wheel) starts, so the first scroll event of a
    // gesture already counts; a quick flick can arrive as a single event.
    const prime = (e: Event) => {
      for (let el = e.target as Element | null; el && el !== root.parentElement; el = el.parentElement) last.set(el, el.scrollTop);
    };
    const onPhoneChange = () => !mq.matches && set(false);
    const opts = { capture: true, passive: true } as const;
    root.addEventListener("scroll", onScroll, opts);
    root.addEventListener("touchstart", prime, opts);
    root.addEventListener("wheel", prime, opts);
    mq.addEventListener("change", onPhoneChange);
    return () => {
      root.removeEventListener("scroll", onScroll, opts);
      root.removeEventListener("touchstart", prime, opts);
      root.removeEventListener("wheel", prime, opts);
      mq.removeEventListener("change", onPhoneChange);
    };
  }, [main, header]);

  return hidden;
}
