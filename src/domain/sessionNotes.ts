// The note taker's running notes for a play session: one record per night, written by one
// person, turned into an episode afterwards ("Sort tonight's notes"). Pure: no React, no Supabase.
import type { Episode, Note } from "./schema";

export const isMemory = (n: Pick<Note, "kind">) => n.kind !== "session";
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

export const wordCount = (text: string) => (text.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;

/** "@Grace" → "Grace": the @ only tells the atlas it's a name; the kept text reads normally. */
export const stripTags = (text: string) => text.replace(/(^|[^\w@])@(?=[\p{L}])/gu, "$1");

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
