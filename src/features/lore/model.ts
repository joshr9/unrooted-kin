import { useMemo } from "react";
import { useCampaign } from "@/app/data";
import { CHAPTERS } from "@/data/seed/chapters";
import {
  activeLately,
  buildAxis,
  eventPeopleIndex,
  involves,
  loreGroup,
  loreMembers,
  loreTimeline,
  mentionIndex,
  type Axis,
  type LoreGroupKey,
  type LoreTimeline,
} from "@/domain/lore";
import type { Character, Lore } from "@/domain/schema";
import { useMyCharacter } from "../memories/memories";

export type LaneData = {
  entry: Lore;
  group: LoreGroupKey;
  timeline: LoreTimeline;
  members: Character[];
  lately: boolean;
  /** The signed-in player's character is part of it. */
  mine: boolean;
};

export type LoreModel = { axis: Axis; lanes: LaneData[]; byId: Map<string, LaneData>; me: Character | null };

/** The shared timeline and every entry's lane, recomputed only when the records behind them change. */
export function useLoreModel(): LoreModel {
  const d = useCampaign();
  const me = useMyCharacter();
  return useMemo(() => {
    const axis = buildAxis(d.episodes, CHAPTERS);
    const mentions = mentionIndex(d.events);
    const people = eventPeopleIndex(d.events);
    const lanes = d.lore.map((entry): LaneData => {
      const timeline = loreTimeline(entry, axis, mentions);
      const members = loreMembers(entry, d.characters);
      return {
        entry,
        group: loreGroup(entry.kind),
        timeline,
        members,
        lately: activeLately(timeline, axis),
        mine: involves(entry, me?.id, members, people),
      };
    });
    return { axis, lanes, byId: new Map(lanes.map((l) => [l.entry.id, l])), me };
  }, [d.episodes, d.events, d.lore, d.characters, me]);
}
