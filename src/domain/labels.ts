import type { Episode } from "./schema";

/**
 * Consistent display name for an episode: its number in source order. The heading as
 * written in the notes ("EPISODE 27", the second "Episode 36") is kept on the record as `label`.
 */
export function epName(e: Pick<Episode, "id" | "number" | "label"> | undefined | null, short = false): string {
  if (!e) return "Undated";
  if (e.number === null) return e.label;
  return `${short ? "Ep." : "Episode"} ${e.number}`;
}

/** An ISO time as the local calendar day it fell on: "2026-12-04". */
export function localDay(iso: string): string | undefined {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return undefined;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Thu, Dec 4, 2026" for a YYYY-MM-DD play date (read as a local day, not UTC midnight). */
export function playedOnText(day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", year: "numeric" }) {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
