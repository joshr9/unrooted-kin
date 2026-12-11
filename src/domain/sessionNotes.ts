// The note taker's running notes for a play session: one record per night, written by one
// person, turned into an episode afterwards ("Sort tonight's notes"). Pure: no React, no Supabase.
import type { Episode, Note } from "./schema";
import { isTonight } from "./access";

export const isMemory = (n: Pick<Note, "kind">) => (n.kind ?? "memory") === "memory";
export const isFight = (n: Pick<Note, "kind">) => n.kind === "fight";
export const isGoal = (n: Pick<Note, "kind">) => n.kind === "goal";

/**
 * The goal the DM pinned for tonight: the newest goal note written within the last
 * TONIGHT_HOURS, so last week's goal doesn't linger into the next session.
 */
export function tonightsGoal<N extends Pick<Note, "kind" | "createdAt" | "private">>(notes: N[], now = new Date()): N | null {
  return notes.filter((n) => isGoal(n) && !n.private && isTonight(n.createdAt, now)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}
export const isSessionNotes = (n: Pick<Note, "kind">) => n.kind === "session";

/** Untouched this long while still "writing" counts as finished: the note taker forgot to press Done. */
export const QUIET_MINUTES = 45;

type NoteLike = Pick<Note, "id" | "kind" | "status" | "createdAt" | "updatedAt" | "body">;

/** When the notes were last written to. */
export const lastWritten = (n: Pick<Note, "createdAt" | "updatedAt">) => n.updatedAt ?? n.createdAt;

/** Episodes record which notes they were sorted from; those notes are done with. */
export function sortedNoteIds(episodes: Pick<Episode, "fromNotesId">[]) {
  return new Set(episodes.map((e) => e.fromNotesId).filter((x): x is string => !!x));
}

export function isFinished(n: NoteLike, now = new Date()) {
  if (n.status === "done") return true;
  const t = Date.parse(lastWritten(n));
  return Number.isFinite(t) && now.getTime() - t > QUIET_MINUTES * 60_000;
}

/** Session notes waiting to become an episode: finished (or gone quiet) and not sorted yet. Oldest first. */
export function notesToSort<N extends NoteLike>(notes: N[], episodes: Pick<Episode, "fromNotesId">[], now = new Date()) {
  const sorted = sortedNoteIds(episodes);
  return notes
    .filter((n) => isSessionNotes(n) && !sorted.has(n.id) && n.body.trim() && isFinished(n, now))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Session notes still open for writing (not sorted, not finished), newest first. */
export function openNotes<N extends NoteLike>(notes: N[], episodes: Pick<Episode, "fromNotesId">[], now = new Date()) {
  const sorted = sortedNoteIds(episodes);
  return notes
    .filter((n) => isSessionNotes(n) && !sorted.has(n.id) && !isFinished(n, now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** How far into the night the table is; the session screen leads with what each stage needs. */
export type TableStage = "before" | "during" | "after";

/** Notes finished within this many hours still count as tonight's (the table's "after" stage). */
export const AFTER_HOURS = 12;

/**
 * Before: nothing written tonight, so the recap leads. During: someone is taking notes or the
 * party has jotted memories. After: tonight's notes are finished and waiting to be sorted.
 * Notes left unsorted from an earlier night don't count, so next week starts fresh.
 */
export function tableStage<N extends NoteLike>(
  notes: N[],
  episodes: Pick<Episode, "fromNotesId">[],
  tonightMemories: number,
  now = new Date(),
): TableStage {
  if (openNotes(notes, episodes, now).length) return "during";
  if (finishedTonight(notes, episodes, now).length) return "after";
  return tonightMemories > 0 ? "during" : "before";
}

/** Notes finished tonight and not sorted yet, oldest first. */
export function finishedTonight<N extends NoteLike>(notes: N[], episodes: Pick<Episode, "fromNotesId">[], now = new Date()) {
  return notesToSort(notes, episodes, now).filter((n) => now.getTime() - Date.parse(lastWritten(n)) <= AFTER_HOURS * 3_600_000);
}

export const wordCount = (text: string) => (text.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;

/** "@Grace" → "Grace": the @ only tells the atlas it's a name; the kept text reads normally. */
/** Drops the note taker's markup: "@" before a name, and "!" or "★" starting a highlight line. */
export const stripTags = (text: string) => text.replace(/(^|[^\w@])@(?=[\p{L}])/gu, "$1").replace(/^([ \t]*)[!★][ \t]*/gm, "$1");

/**
 * Paragraphs that stop mid-thought ("Grace overhears our plan and tells us that"): flagged so the
 * note taker can finish them while sorting. A paragraph counts as unfinished when it doesn't end
 * in sentence punctuation (quotes, brackets and emphasis markers allowed after it).
 */
export function unfinishedParagraphs(text: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  const lines = text.split("\n");
  let start = -1;
  const flush = (end: number) => {
    if (start < 0) return;
    const para = lines.slice(start, end).join(" ").trim();
    const last = para.replace(/(?:&#xA0;|&nbsp;|[\s"”’'*_)\]])+$/i, "");
    // Headings ("Episode 54", "Loot:") and very short lines aren't sentences.
    const words = wordCount(para);
    if (words >= 4 && !/[.!?…:]$/.test(last)) out.push({ line: start + 1, text: para });
    start = -1;
  };
  lines.forEach((l, i) => {
    if (l.trim()) {
      if (start < 0) start = i;
    } else flush(i);
  });
  flush(lines.length);
  return out;
}

/** The "@" being typed just before the caret, if any: the query and where it starts. */
export function tagAtCaret(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = /(?:^|[^\w@])@([\p{L}][\p{L}'’ -]{0,30})?$/u.exec(before);
  if (!m) return null;
  const query = m[1] ?? "";
  // A space after a finished word that matches nothing ends the tag (handled by the caller);
  // two spaces or a trailing space with nothing typed always end it.
  if (/\s{2}$/.test(query)) return null;
  return { query, start: caret - query.length - 1 };
}
