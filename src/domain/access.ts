// Who may do what. Mirrors the row-level security in supabase/migrations (the database is the
// real enforcement; this decides what the UI offers). Pure: no React, no Supabase.
import type { Note, Role } from "./schema";

export type Viewer = {
  mode: "demo" | "supabase";
  userId: string | null;
  role: Role;
  /** The character this viewer plays, if they've claimed one. */
  characterId?: string | null;
};

/** Episodes, places, characters, lore, maps, images: the note taker (editor) and owners. */
export const canEditContent = (v: Viewer) => v.role === "owner" || v.role === "editor";
export const canManageMembers = (v: Viewer) => v.role === "owner";

/** Demo mode has one person at the keyboard, so every note is theirs. */
export function isOwnNote(v: Viewer, note: Pick<Note, "authorId">) {
  if (v.mode === "demo") return true;
  return !!v.userId && note.authorId === v.userId;
}

export const canSeeNote = (v: Viewer, note: Pick<Note, "authorId" | "private">) => !note.private || isOwnNote(v, note);
export const canEditNote = (v: Viewer, note: Pick<Note, "authorId">) => isOwnNote(v, note);
/** Authors delete their own; owners may also remove a shared memory. */
export const canDeleteNote = (v: Viewer, note: Pick<Note, "authorId" | "private">) =>
  isOwnNote(v, note) || (v.role === "owner" && !note.private);

/** Members set their own character; owners set anyone's. */
export const canSetCharacterFor = (v: Viewer, memberUserId: string) =>
  v.role === "owner" || (!!v.userId && v.userId === memberUserId);

/**
 * What a player may change on the character they play (mirrors update_my_character in
 * supabase/migrations). Everything else on the page is the note taker's record.
 */
export const PLAYER_CHARACTER_FIELDS = ["portraitPath", "ownWords", "goals", "sheet"] as const;
export type PlayerCharacterField = (typeof PLAYER_CHARACTER_FIELDS)[number];
/** Bookkeeping that changes with any save; the database sets these itself. */
const BOOKKEEPING = new Set(["updatedAt", "editedByUser"]);

/** Editors edit any character; a player edits the player fields of the one they play. */
export const canEditOwnCharacter = (v: Viewer, characterId: string) => canEditContent(v) || (!!v.characterId && v.characterId === characterId);

/** True when `next` differs from `prev` only in fields a player may change. */
export function onlyPlayerFieldsChanged(prev: Record<string, unknown>, next: Record<string, unknown>) {
  const allowed = new Set<string>([...PLAYER_CHARACTER_FIELDS, ...BOOKKEEPING]);
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  return [...keys].every((k) => allowed.has(k) || JSON.stringify(prev[k]) === JSON.stringify(next[k]));
}

/** The part of a character a player's save sends to the database. */
export const playerCharacterPatch = (c: Record<string, unknown>) =>
  Object.fromEntries(PLAYER_CHARACTER_FIELDS.filter((k) => k in c).map((k) => [k, c[k]])) as Partial<Record<PlayerCharacterField, unknown>>;

/**
 * Can this viewer write this batch? Notes are judged one by one against the record already
 * stored (if any): a player may change only notes that are theirs. Everything else needs an editor.
 */
export function canWrite(
  v: Viewer,
  collection: string,
  records: { id: string; [field: string]: unknown }[],
  /** The stored record with this id in the same collection. */
  existing: (id: string) => object | undefined,
  op: "upsert" | "remove",
) {
  if (canEditContent(v) && collection !== "notes") return true;
  if (collection === "characters" && op === "upsert") {
    // A player saving their own character: only the player fields may differ.
    return records.every((r) => {
      const prev = existing(r.id) as Record<string, unknown> | undefined;
      return !!prev && canEditOwnCharacter(v, r.id) && onlyPlayerFieldsChanged(prev, r as Record<string, unknown>);
    });
  }
  if (collection !== "notes") return false;
  return records.every((r) => {
    const prev = existing(r.id) as Pick<Note, "authorId" | "private"> | undefined;
    if (op === "remove") return prev ? canDeleteNote(v, prev) : true;
    return prev ? canEditNote(v, prev) : true;
  });
}

/** History is readable by every member, so private notes never go into it. */
export function isShareableChange(c: { collection: string; before: unknown; after: unknown }) {
  if (c.collection !== "notes") return true;
  const priv = (r: unknown) => !!r && typeof r === "object" && (r as { private?: unknown }).private === true;
  return !priv(c.before) && !priv(c.after);
}

/** A play session runs into the small hours: "tonight" is the last 12 hours. */
export const TONIGHT_HOURS = 12;
export function isTonight(createdAt: string, now: Date = new Date(), hours = TONIGHT_HOURS) {
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && t <= now.getTime() + 60_000 && now.getTime() - t <= hours * 3_600_000;
}

/** The last time session notes were sorted into an episode. */
export function lastSortedAt(episodes: { sortedAt?: string }[]) {
  return episodes.reduce<string | null>((max, e) => (e.sortedAt && (!max || e.sortedAt > max) ? e.sortedAt : max), null);
}

/**
 * A player memory still on the table: written tonight, and not yet carried into an episode.
 * Once tonight's notes are sorted, the memories written before that leave the table; they live
 * on with the episode and their author's character.
 */
export function isTableMemory(
  n: Pick<Note, "createdAt" | "origin"> & { kind?: Note["kind"] },
  episodes: { sortedAt?: string }[],
  now = new Date(),
) {
  if ((n.kind ?? "memory") !== "memory" || n.origin !== "user" || !isTonight(n.createdAt, now)) return false;
  const sorted = lastSortedAt(episodes);
  return !sorted || n.createdAt > sorted;
}

/**
 * The episode an undated memory was carried into: the first one sorted after it was written,
 * within the same night.
 */
export function sortedInto<E extends { sortedAt?: string }>(n: Pick<Note, "createdAt" | "episodeId">, episodes: E[]): E | undefined {
  if (n.episodeId) return undefined;
  const t = Date.parse(n.createdAt);
  if (!Number.isFinite(t)) return undefined;
  return episodes
    .filter((e) => e.sortedAt && e.sortedAt > n.createdAt && Date.parse(e.sortedAt) - t <= TONIGHT_HOURS * 3_600_000)
    .sort((a, b) => a.sortedAt!.localeCompare(b.sortedAt!))[0];
}

/** Shared player memories from tonight, oldest first: the note taker folds these into the write-up. */
export function tonightsSharedMemories<N extends Pick<Note, "createdAt" | "private" | "origin"> & { kind?: Note["kind"] }>(
  notes: N[],
  episodes: { sortedAt?: string }[] = [],
  now = new Date(),
) {
  return notes
    .filter((n) => isTableMemory(n, episodes, now) && !n.private)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Plain text for pasting into the episode notes: "- Luna: The pond is east (Fallcrest)". */
export function memoriesAsText(
  notes: Pick<Note, "body" | "authorName" | "authorCharacterId" | "locationId">[],
  name: { character: (id: string) => string | undefined; place: (id: string) => string | undefined },
) {
  return notes
    .map((n) => {
      const who = (n.authorCharacterId && name.character(n.authorCharacterId)) || n.authorName || "A player";
      const where = n.locationId ? name.place(n.locationId) : undefined;
      return `- ${who}: ${n.body.trim().replace(/\s*\n\s*/g, " ")}${where ? ` (${where})` : ""}`;
    })
    .join("\n");
}
