// The DM's desk: what each player has put into the campaign, gathered for prep between sessions.
import type { Character, Note } from "./schema";
import { isMemory } from "./sessionNotes";

export type DeskMember = { userId: string; email: string | null; displayName: string | null; role: string; characterId: string | null };

export type PlayerRow = {
  character: Character;
  /** Who plays them: a member's name or email; null when nobody has claimed them. */
  playedBy: string | null;
  openGoals: Character["goals"];
  doneGoals: number;
  /** Memories written as this character that the DM can read (shared ones), newest first. */
  memories: Note[];
};

const memberName = (m: DeskMember) => m.displayName || m.email?.split("@")[0] || "a player";

/** One row per Kin character, alphabetical, with the player's goals and shared memories. */
export function playerRows(characters: readonly Character[], notes: readonly Note[], members: readonly DeskMember[]): PlayerRow[] {
  return characters
    .filter((c) => c.kind === "party")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const member = members.find((m) => m.characterId === c.id);
      return {
        character: c,
        playedBy: member ? memberName(member) : null,
        openGoals: c.goals.filter((g) => !g.done),
        doneGoals: c.goals.filter((g) => g.done).length,
        memories: notes
          .filter((n) => isMemory(n) && n.origin === "user" && !n.private && n.authorCharacterId === c.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      };
    });
}

/** Signed-in players who haven't said which character they play yet. */
export function unlinkedPlayers(members: readonly DeskMember[]): string[] {
  return members.filter((m) => m.role === "viewer" && !m.characterId).map(memberName);
}

/** The first sentence or so of a longer text, cut on a word. */
export function excerpt(text: string, max = 180): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[,;:.\s]+$/, "")}…`;
}
