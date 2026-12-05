// Story chapters for the Journal. Editorial, not from the notes: a proposed grouping of
// sessions, pending review. Keyed by episode id ranges in source order; episodes are never
// renumbered. A chapter starts at `firstId` and runs until the next chapter starts, so
// episodes added later fall into the latest chapter until someone edits the ranges.

export type Chapter = {
  id: string;
  title: string;
  /** First and last episode id of the range, in source order. */
  firstId: string;
  lastId: string;
  /** Location the chapter banner centres on when a session has no mapped place. */
  focus: string;
  editorial: true;
};

const ch = (id: string, title: string, firstId: string, lastId: string, focus: string): Chapter => ({
  id,
  title,
  firstId,
  lastId,
  focus,
  editorial: true,
});

export const CHAPTERS: Chapter[] = [
  ch("c1", "The Heartseed of Glimmerbloom", "ep-01", "ep-10", "glimmerbloom"),
  ch("c2", "Moonfall Strait and the Withers", "ep-12", "ep-14", "the-withers"),
  ch("c3", "Tides of Wavecradle", "ep-15", "ep-20", "wavecradle"),
  ch("c4", "The Forgotten Tomb and Hell", "ep-21", "ep-23", "forgotten-tomb"),
  ch("c5", "Campaign season in Wavecradle", "ep-24", "ep-27", "wavecradle"),
  ch("c6", "Fire over Pyresong", "ep-28", "ep-35", "pyresong"),
  ch("c7", "Seiros and the Banner Lands", "ep-36-a", "ep-37-b", "banner-lands"),
  ch("c8", "The Makers of Fallcrest", "ep-38", "ep-41", "fallcrest"),
  ch("c9", "Skyrend", "ep-42", "ep-45", "skyrend"),
  ch("c10", "The Deck of Fates", "ep-46", "ep-49", "smoke-wood"),
  ch("c11", "Embermist and New Dark", "ep-50", "ep-53", "embermist"),
];
