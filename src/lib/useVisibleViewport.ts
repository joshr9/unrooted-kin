import { useEffect, useState } from "react";

/** The part of the screen the on-screen keyboard leaves visible (phones), while `on`. */
export function useVisibleViewport(on: boolean) {
  const [vv, setVv] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!on || !v) return setVv(null);
    const sync = () => setVv({ top: v.offsetTop, height: v.height });
    sync();
    v.addEventListener("resize", sync);
    v.addEventListener("scroll", sync);
    return () => {
      v.removeEventListener("resize", sync);
      v.removeEventListener("scroll", sync);
    };
  }, [on]);
  return vv;
}

/** CSS variables a phone sheet uses to fit above the keyboard. */
export const viewportVars = (vv: { top: number; height: number } | null) =>
  vv ? ({ "--vv-top": `${vv.top}px`, "--vv-h": `${vv.height}px` } as React.CSSProperties) : undefined;
