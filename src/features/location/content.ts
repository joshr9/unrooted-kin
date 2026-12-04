import type { Atlas } from "@/app/atlas";
import type { CampaignEvent, Character, Fact, Lore, Note, Visit } from "@/domain/schema";
import { eventsInFilter, notesInFilter, orderedVisits, place } from "@/domain/timeline";

/** The location and every place inside it (taverns, districts…). */
export function placeFamily(atlas: Atlas, locationId: string): Set<string> {
  const ids = new Set([locationId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of atlas.data.locations) {
      if (l.parentLocationId && ids.has(l.parentLocationId) && !ids.has(l.id)) {
        ids.add(l.id);
        grew = true;
      }
    }
  }
  return ids;
}

export type PersonHere = { character: Character; last: CampaignEvent; count: number };
export type LoreHere = { lore: Lore; beats: Fact[]; viaEvents: number };

export function locationContent(atlas: Atlas, locationId: string) {
  const { data, filter, index } = atlas;
  const family = placeFamily(atlas, locationId);

  const allVisits: Visit[] = orderedVisits(data.visits.filter((v) => v.locationId === locationId), index);
  const visitsInView = allVisits.filter((v) => place(v.episodeId, filter, index) === "in");
  const events = eventsInFilter(
    data.events.filter((e) => e.locationId && family.has(e.locationId)),
    filter,
    index,
  );
  const notes = notesInFilter(
    data.notes.filter((n: Note) => n.locationId && family.has(n.locationId)),
    filter,
    index,
  );

  // People: anyone in an event here, with their latest appearance under the filter.
  const people = new Map<string, PersonHere>();
  for (const e of events) {
    for (const cid of e.characterIds) {
      const character = atlas.charactersById.get(cid);
      if (!character) continue;
      const prev = people.get(cid);
      people.set(cid, { character, last: e, count: (prev?.count ?? 0) + 1 });
    }
  }
  const PARTY_LAST = (p: PersonHere) => (p.character.kind === "party" ? 1 : 0);
  const peopleList = [...people.values()].sort(
    (a, b) => PARTY_LAST(a) - PARTY_LAST(b) || b.count - a.count || a.character.name.localeCompare(b.character.name),
  );

  // Lore: linked from events here, listed on the entry, or with beats set here.
  const lore = new Map<string, LoreHere>();
  const touch = (l: Lore) => {
    if (!lore.has(l.id)) lore.set(l.id, { lore: l, beats: [], viaEvents: 0 });
    return lore.get(l.id)!;
  };
  for (const e of events) for (const lid of e.loreIds) {
    const l = atlas.loreById.get(lid);
    if (l) touch(l).viaEvents++;
  }
  for (const l of data.lore) {
    const beats = l.facts.filter(
      (f) => f.locationId && family.has(f.locationId) && place(f.episodeId, filter, index) !== "out",
    );
    if (beats.length) touch(l).beats.push(...beats);
    else if (l.locationIds.some((id) => family.has(id)) && filter.mode === "all") touch(l);
  }
  const loreList = [...lore.values()].sort((a, b) => b.beats.length + b.viaEvents - (a.beats.length + a.viaEvents));

  const children = data.locations.filter((l) => l.parentLocationId === locationId);
  const localMap = data.maps.find((m) => m.kind === "local" && m.parentLocationId === locationId) ?? null;

  return { family, allVisits, visitsInView, events, notes, people: peopleList, lore: loreList, children, localMap };
}
