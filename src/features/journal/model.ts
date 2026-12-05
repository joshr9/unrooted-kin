import type { RefObject } from "react";
import { characterTone } from "@/components/campaign";
import type { CampaignData, Character, Location } from "@/domain/schema";
import type { Filters, Highlight, Journal, JournalPrefs, Session, ThreadGroup } from "@/domain/journal";

export type ReaderTab = "summary" | "notes";

/** Everything the Journal's parts share: data, selection, list state and actions. */
export type JournalModel = {
  data: CampaignData;
  journal: Journal;
  selected: Session | undefined;
  latest: Session | undefined;
  /** The signed-in player's claimed character, if any. */
  me: Character | null;
  lensOn: boolean;
  lensIds: Set<string>;
  canEdit: boolean;
  /** The Journal is too narrow for list and reader side by side: one at a time. */
  narrow: boolean;
  /** Short or narrow: slim timeline, list header, banner and an auto-hiding top bar. */
  compact: boolean;
  prefs: JournalPrefs;
  setPrefs: (patch: Partial<JournalPrefs>) => void;
  isOpen: (key: string) => boolean;
  toggleOpen: (key: string) => void;
  q: string;
  setQ: (q: string) => void;
  terms: string[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  clearAll: () => void;
  threads: ThreadGroup[];
  focusThread: ThreadGroup | undefined;
  toggleThread: (loreId: string) => void;
  followThread: (loreId: string) => void;
  highlight: Highlight;
  partyAt: string | null;
  location: (id: string | null | undefined) => Location | undefined;
  /** Select a session. `fromList`: picked in the session list, so the list stays where it is. */
  select: (id: string, opts?: { tab?: ReaderTab; fromList?: boolean }) => void;
  /** A session to bring into view in the list (changes `seq` on each request). */
  reveal: { id: string | null; seq: number };
  tab: ReaderTab;
  setTab: (t: ReaderTab) => void;
  reading: boolean;
  setReading: (r: boolean) => void;
  presenting: boolean;
  setPresenting: (p: boolean) => void;
  filterPlace: (id: string) => void;
  filterCharacter: (id: string) => void;
  backToList: () => void;
  readerRef: RefObject<HTMLElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Changes on every selection so the reader's content fades in again. */
  animKey: number;
  /** Line to highlight from a passage link (#L123). */
  line: number | null;
};

/** A character's strong colour in the Journal (matches the tone of their avatar). */
export const toneVar = (characterId: string) => `var(--j-tone-${characterTone(characterId)})`;
