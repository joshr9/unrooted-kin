import type { CampaignData } from "./schema";

export type IntegrityIssue = { collection: string; id: string; field: string; missing: string };

/** Every cross-reference must point at an existing record. Used by tests, import, and seed. */
export function checkIntegrity(d: CampaignData): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const ids = {
    maps: new Set(d.maps.map((m) => m.id)),
    locations: new Set(d.locations.map((l) => l.id)),
    episodes: new Set(d.episodes.map((e) => e.id)),
    characters: new Set(d.characters.map((c) => c.id)),
    lore: new Set(d.lore.map((l) => l.id)),
  };
  const need = (
    set: Set<string>,
    value: string | null | undefined,
    collection: string,
    id: string,
    field: string,
  ) => {
    if (value && !set.has(value)) issues.push({ collection, id, field, missing: value });
  };
  const needAll = (set: Set<string>, values: readonly string[], c: string, id: string, field: string) =>
    values.forEach((v) => need(set, v, c, id, field));
  // Affiliations may reference lore (factions) — characters list them as lore ids.
  for (const m of d.maps) need(ids.locations, m.parentLocationId, "maps", m.id, "parentLocationId");
  for (const l of d.locations) {
    need(ids.maps, l.mapId, "locations", l.id, "mapId");
    need(ids.locations, l.parentLocationId, "locations", l.id, "parentLocationId");
    need(ids.episodes, l.firstEpisodeId, "locations", l.id, "firstEpisodeId");
  }
  for (const c of d.locationChanges) {
    need(ids.locations, c.locationId, "locationChanges", c.id, "locationId");
    need(ids.episodes, c.episodeId, "locationChanges", c.id, "episodeId");
    need(ids.locations, c.anchoredToLocationId, "locationChanges", c.id, "anchoredToLocationId");
  }
  for (const t of d.episodeTexts) need(ids.episodes, t.episodeId, "episodeTexts", t.episodeId, "episodeId");
  for (const v of d.visits) {
    need(ids.locations, v.locationId, "visits", v.id, "locationId");
    need(ids.episodes, v.episodeId, "visits", v.id, "episodeId");
  }
  for (const e of d.events) {
    need(ids.episodes, e.episodeId, "events", e.id, "episodeId");
    need(ids.locations, e.locationId, "events", e.id, "locationId");
    needAll(ids.characters, e.characterIds, "events", e.id, "characterIds");
    needAll(ids.lore, e.loreIds, "events", e.id, "loreIds");
  }
  for (const c of d.characters) {
    needAll(ids.lore, c.affiliations, "characters", c.id, "affiliations");
    for (const r of c.relationships) need(ids.characters, r.characterId, "characters", c.id, "relationships");
    for (const f of c.facts) {
      need(ids.episodes, f.episodeId, "characters", c.id, "facts.episodeId");
      need(ids.locations, f.locationId, "characters", c.id, "facts.locationId");
      needAll(ids.characters, f.characterIds, "characters", c.id, "facts.characterIds");
      needAll(ids.lore, f.loreIds, "characters", c.id, "facts.loreIds");
    }
  }
  for (const l of d.lore) {
    needAll(ids.lore, l.relatedLoreIds, "lore", l.id, "relatedLoreIds");
    needAll(ids.characters, l.characterIds, "lore", l.id, "characterIds");
    needAll(ids.locations, l.locationIds, "lore", l.id, "locationIds");
    for (const f of l.facts) {
      need(ids.episodes, f.episodeId, "lore", l.id, "facts.episodeId");
      need(ids.locations, f.locationId, "lore", l.id, "facts.locationId");
    }
  }
  for (const n of d.notes) {
    need(ids.locations, n.locationId, "notes", n.id, "locationId");
    need(ids.episodes, n.episodeId, "notes", n.id, "episodeId");
    need(ids.characters, n.characterId, "notes", n.id, "characterId");
    need(ids.lore, n.loreId, "notes", n.id, "loreId");
  }
  return issues;
}
