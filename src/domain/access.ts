// Who may do what. Mirrors the row-level security in supabase/migrations (the database is the
// real enforcement; this decides what the UI offers). Pure: no React, no Supabase.
import type { Note, Role } from "./schema";

export type Viewer = {
  mode: "demo" | "supabase";
  userId: string | null;
  role: Role;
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
/** Every member, players included, may add memories (shared or private). */
export const canAddNote = (_v: Viewer) => true;
export const canEditNote = (v: Viewer, note: Pick<Note, "authorId">) => isOwnNote(v, note);
/** Authors delete their own; owners may also remove a shared memory. */
export const canDeleteNote = (v: Viewer, note: Pick<Note, "authorId" | "private">) =>
  isOwnNote(v, note) || (v.role === "owner" && !note.private);

/** Members set their own character; owners set anyone's. */
export const canSetCharacterFor = (v: Viewer, memberUserId: string) =>
  v.role === "owner" || (!!v.userId && v.userId === memberUserId);

/**
 * Can this viewer write this batch? Notes are judged one by one against the record already
 * stored (if any): a player may change only notes that are theirs. Everything else needs an editor.
 */
export function canWrite(
  v: Viewer,
  collection: string,
  records: Pick<Note, "id" | "authorId" | "private">[],
  existing: (id: string) => Pick<Note, "authorId" | "private"> | undefined,
  op: "upsert" | "remove",
) {
  if (collection !== "notes") return canEditContent(v);
  return records.every((r) => {
    const prev = existing(r.id);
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

/** Shared player memories from tonight, oldest first: the note taker folds these into the write-up. */
export function tonightsSharedMemories<N extends Pick<Note, "createdAt" | "private" | "origin">>(notes: N[], now = new Date()) {
  return notes
    .filter((n) => !n.private && n.origin === "user" && isTonight(n.createdAt, now))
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
