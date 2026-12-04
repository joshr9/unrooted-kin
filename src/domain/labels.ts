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
