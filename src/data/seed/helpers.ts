import type { SourceRef } from "@/domain/schema";

export const PART1 = "content/source/campaign-notes-part1.txt";
export const PART2 = "content/source/campaign-notes-part2.md";
const PART2_EPISODES = new Set(["ep-49", "ep-50", "ep-51", "ep-52", "ep-53"]);

export const fileFor = (episodeId: string) => (PART2_EPISODES.has(episodeId) ? PART2 : PART1);

/** Reference a passage: episode + line number in the original file (+ optional short quote). */
export const ref = (episodeId: string, line?: number, quote?: string): SourceRef => ({
  file: fileFor(episodeId),
  episodeId,
  ...(line ? { line } : {}),
  ...(quote ? { quote } : {}),
});
