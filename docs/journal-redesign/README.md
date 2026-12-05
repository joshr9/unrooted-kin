# Journal redesign: "A+" spec

Design reference for rebuilding `/journal` and `/journal/:episodeId`.
Interactive prototype (private to Josh): https://claude.ai/artifact/3Z56sfRPVRrWLm8UZy97wi#artboard-Combined

`prototype-journal-aplus.dc.html` in this folder is that prototype's source. It runs only inside the
design canvas (it loads a `support.js` runtime and `/_blob/…` URLs that don't exist here), so **read it as a
spec, don't run it**: the markup has the exact layout, spacing and colours, and the
`<script type="text/x-dc">` block has the behaviour (grouping, search, timeline, threads, lens, route map).
Wherever this README and the prototype disagree, this README wins.

## Goals
1. Remember what happened last session.
2. Browse all sessions grouped into story chapters.
3. Find memories by place, character, or text. Works for 54 sessions and keeps scaling.

## Scope
- Journal only. Keep the app shell (header, left nav, theme toggle, user menu) unchanged and fixed to the viewport.
- Don't change campaign records, episode numbering, ids or seed text.
- Keep everything the Journal does today: edit/delete episode, **Add episode** (`/journal/new`), player memories on
  an episode, deep links to `/journal/:episodeId`, and `PreviouslyOn compact` as used by `SessionPage`.

## Layout (desktop ≥1100px)
```
[ app header — unchanged                                               ]
[ nav ][ campaign timeline strip (full width of content area)          ]
[ nav ][ session browser 400px | reader (flex)                         ]
```
- The browser and reader scroll independently. Selecting a session never resets the browser's scroll or expanded groups.
- The URL is the selection: `/journal/:episodeId`. `/journal` selects the latest session.
- Tablet (≤1100): browser 330px. Mobile (≤760): browse and read are separate views (slide transition);
  Back returns to the exact list position; filters open as a bottom sheet; no timeline labels, ticks stay.

## Visual tokens (dark; Journal-scoped)
| token | value |
|---|---|
| surface / ground | `#111312` |
| browser panel | `#121514` |
| raised | `#171A19` / `#191D1B` |
| hairline | `rgba(236,232,225,.07–.10)` |
| text | `#ECE8E1`, soft `#A9A59C`, faint `#8C887F` (all pass 4.5:1 on ground) |
| sage accent | `#9DB8A0`, light `#C4D8C6`, selected-row wash `rgba(157,184,160,.13)` |
| highlight (search/thread) | `#E0B97A` |
| event kinds | battle `#E3A08A`, discovery `#E0B97A`, encounter `#9FC0DA`, event `#A9A59C` |
| lore certainty | fact `#A9A59C`, rumor `#E0B97A`, theory `#9FC0DA`, vision `#C5A8D6` |
| type | Inter (UI/body), Inter Tight 600 (titles) |
| radii | rows 10px, cards 12px, chips 13–15px |

No parchment, no Cinzel/decorative type, no gold borders inside the Journal. The rest of the app keeps its current
look. Light theme must still work: derive light equivalents from the existing light tokens (don't ship dark-only).

## Data
All from existing records: `episodes` (+ `EPISODE_META` title/summary, full `text`), `visits` (ordered stops),
`events` (kind, title, summary, locationId, characterIds, loreIds), `locations` (map `position` 0–1),
`characters`, `lore` (thread/mystery + dated `facts` with `certainty`), `questions`.

### Chapters (new, editorial, pending review)
Store as a small seed file (e.g. `src/data/seed/chapters.ts`) keyed by **episode id ranges in source order**, with
`editorial: true`. Show "Editorial grouping · pending review" in the UI. Episodes are never renumbered.

| id | title | sessions | first id → last id | banner focus |
|---|---|---|---|---|
| c1 | The Heartseed of Glimmerbloom | 1–10 | ep-01 → ep-10 | glimmerbloom |
| c2 | Moonfall Strait and the Withers | 11–13 | ep-12 → ep-14 | the-withers |
| c3 | Tides of Wavecradle | 14–19 | ep-15 → ep-20 | wavecradle |
| c4 | The Forgotten Tomb and Hell | 20–22 | ep-21 → ep-23 | forgotten-tomb |
| c5 | Campaign season in Wavecradle | 23–26 | ep-24 → ep-27 | wavecradle |
| c6 | Fire over Pyresong | 27–34 | ep-28 → ep-35 | pyresong |
| c7 | Seiros and the Banner Lands | 35–38 | ep-36-a → ep-37-b | banner-lands |
| c8 | The Makers of Fallcrest | 39–42 | ep-38 → ep-41 | fallcrest |
| c9 | Skyrend | 43–46 | ep-42 → ep-45 | skyrend |
| c10 | The Deck of Fates | 47–50 | ep-46 → ep-49 | smoke-wood |
| c11 | Embermist and New Dark | 51–54 | ep-50 → ep-53 | embermist |

New episodes added later fall into the latest chapter until someone edits the ranges.

### Numbering and data notes
- Show `episode.number` (1–54) as "Session N". When the original heading (`label`) isn't "Episode N", show
  "Heading in the notes: “Episode 12”" in muted text.
- Show open `questions` whose `relatedIds` include the episode as a "Data note" panel (e.g. Episode 9 has no details).
  Don't hard-code these.

### Derived values
- **Party's current location** = last visit (highest sequence) of the latest episode. Same rule as today's `PreviouslyOn`.
- **Session places** = that episode's visits in sequence, de-duplicated, in order.
- **Characters in a session** = union of `characterIds` on its events. **Lore** = union of `loreIds`.

## Components and behaviour

### 1. Campaign timeline (from direction B)
A full-width strip above the browser and reader: one tick per session, grouped into chapter segments
(flex-grow = session count), with chapter names underneath (clickable: they open that chapter's latest session).
- Tick states: default; **selected** (tall, sage); **latest** (light outline); **highlighted** (gold) / **dimmed**.
- Highlight source, in priority order: active search/filters → focused thread → my-character lens.
- The hint text above it changes to match: "9 of 54 sessions match", "Dorian's family: 16 beats across 11 sessions",
  "Dorian is in the recorded key moments of 30 of 54 sessions".
- Each tick is a real `<button>` with an aria-label of "Session N: Title".

### 2. Session browser
- Header: "Journal · 54 sessions", **my-character lens** toggle, quiet **Add** (→ `/journal/new`).
- Search input "Search sessions, people, places…".
- Row: Filters (place, character) · grouping segmented control **Chapters / Locations / Threads** · sort (icon, Newest/Oldest).
- Active filters show as removable chips plus "Clear filters".
- **Chapters** (default): newest chapter first and expanded, the rest collapsed. Header shows an atlas thumbnail,
  title, "4 sessions · 51–54" and a "Current" tag on the latest chapter. Rows show number, title, two-line summary and
  places ("Embermist → New Dark"). A filter auto-expands matching chapters and shows "2 of 4".
- **Locations**: one group per visited place, ordered by most recent visit. A session appears under every place it
  visits; say so with counts ("54 sessions, 88 appearances").
- **Threads**: every lore item of kind `thread`/`mystery`, latest activity first. Expanding one shows its summary and
  dated beats (session number, text, certainty tag); clicking a beat opens that session. Expanding a thread also
  focuses it on the timeline and adds a "Thread: …" chip. Don't call threads "open" or "resolved": that isn't recorded.
- **Search** (any mode): flat results list across titles, summaries and full notes, with a highlighted excerpt and
  "3 mentions in the notes". Also match character aliases (e.g. Ashe → Ash). Clearing search restores the previous
  grouping, expansion and scroll. Empty state explains what was searched and offers suggestions plus Clear filters.
- Empty filter result (no search): "No sessions match these filters" + Clear filters.

### 3. Reader
- Sticky top bar: (mobile) ← Sessions · when not on latest: "Latest: 54 · Grace's stone and New Dark — the party is in
  New Dark" (click → latest) · **Present** · **Reading mode** (hides browser; app nav stays).
- Banner ≈210px (≤ upper quarter): atlas crop (`public/maps/dirge-atlas.jpg`) centred on the session's last mapped
  place, falling back to the chapter focus, with a bottom fade. Eyebrow: "Previously on…" (latest) or
  "Session N of 54", plus the chapter.
- Title block: "Session N" (+ heading note), title, places as links (click = filter by that place).
- Latest session only: **Read latest session** (primary → Full notes), **Present recap**, and "The party ended the
  session in New Dark". The recap appears once. No other "Previously on" block on this page.
- Tabs: **Summary** | **Full notes**, plus **Show on map** (→ `/?loc=<locationId>`).
- **Summary**: recap paragraph, **Key moments** (events: kind tag, title, summary, place), and **Discoveries & open
  threads** (discovery events + thread/mystery lore; threads have "Follow →" which switches to Threads view focused
  on that thread).
- **Full notes**: route map card first (see 5), then the original text unedited in a ~66ch column (17px/1.75).
  Keep the existing markdown and name linking.
- Side column (260px): Characters (party first, sage outline; mine gets " · you"; click = filter), Lore, Data note.
  Player memories for the episode go here too (keep the existing `MemoryCard` behaviour).
- Footer: Previous / Next always follow **campaign order**, whatever the list sort, labelled
  "← Previous · Session 52 · The Crimson Veil". At the ends: "This is where the campaign begins" / "This is the latest session".
- Selecting a session scrolls the reader to the top and fades content in (respect reduced motion).

### 4. My-character lens
- Uses the signed-in player's character (`useMyCharacter()` / `useSession().characterId`). **Not hard-coded to Dorian**:
  the prototype uses Dorian only because that's the signed-in user in the screenshot.
- If there's no claimed character, hide the toggle (or show "Pick my character" → `/me`).
- On: rows without the character fade (still clickable); rows with it get a small initial badge; the timeline lights
  those sessions; key moments involving them get a tag. Persist the toggle per user.
- Membership rule: the character appears in any event `characterIds` for that episode. Say so in the hint
  ("recorded key moments"), because the free-text notes may mention them elsewhere.

### 5. Route map (from direction C; Full notes tab only)
- 2.4:1 crop of the atlas framed to fit the session's mapped places (zoom clamped 1.3–3.4), numbered sage pins in
  visit order joined by a dashed line, and a gold ◆ "Party now" marker when viewing an older session and it's in frame.
- Caption: "Route in the order the notes describe it · 1 place isn't on the map yet". Never invent coordinates for
  places without `position`. The prototype's `frame()` function has the maths (background-size/position and pin %).

### 6. Present mode
- Full-screen overlay (`role="dialog"`, focus trapped, Esc and Close dismiss) for showing a recap on a TV at the table.
- Atlas background (≈40% opacity under a dark scrim), "Previously on Unrooted Kin" (latest) or "From the journal",
  chapter, "Session N", big title (clamp 40–76px), recap (20–28px), "Where we left off: New Dark", key moments as
  cards, ← / → session buttons.

### 7. Persistence
Per campaign and user (localStorage or idb-keyval, wrapped in try/catch): grouping, sort, expanded groups, lens,
last-selected session. A first visit opens the latest session. A return visit restores the last session, and the
"Latest:" bar keeps the newest recap one click away.

### Motion and accessibility
150–300ms transitions on selection, expand/collapse and view switches only; none when `prefers-reduced-motion`.
Real buttons and links, visible `:focus-visible` rings, aria-expanded on groups, aria-pressed on toggles, 44px touch
targets on mobile, text contrast ≥4.5:1.

## Suggested structure
- `src/domain/journal.ts` (pure, tested): chapter lookup, grouping (chapters/locations/threads), search + excerpts
  (with aliases), lens membership, prev/next, party location, route framing.
- `src/features/journal/`: `JournalPage` (layout + URL state), `CampaignTimeline`, `SessionBrowser`, `SessionReader`,
  `RouteMap`, `PresentRecap`. Keep `PreviouslyOn` exported for `SessionPage`.
- Unit tests in `src/domain/journal.test.ts`. Run `npm run typecheck`, `npm test`, `npm run build`.
