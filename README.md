# Unrooted Kin — Dirge campaign atlas

A campaign journal organized around the map of Dirge. Explore the world, trace where the Kin
travelled episode by episode, open any place to see what happened there, and follow people,
lore and story threads across all 53 episodes of notes.

## Quick start (demo mode)

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no Supabase settings the app runs in **demo mode**: the
header says *Demo · this browser only*, and every edit is saved in this browser's IndexedDB.
Nothing is shared or synced in demo mode.

Requires Node 20.19+ (22+ recommended — `@supabase/supabase-js` declares Node 22 for server use;
the browser build works either way). If `npm install` fails with `Cannot read properties of null
(reading 'edgesOut')`, that's a bug in npm 10.8 — run `npx npm@11 install`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type-check (`tsc -b`, strict) + production build |
| `npm test` | Unit tests (coordinates, timeline filtering, history, undo, import/export, notes parsing, seed) |
| `npm run import:notes` | Re-split `content/source/*` into `src/data/seed/episodes.generated.json` |

## The Dirge map

`public/maps/dirge-atlas.jpg` is the painted atlas ("Dimensional fantasy world atlas.png",
1448×1086). It has no printed pins, so every marker on it is interactive.

**24 places are positioned.** Each was first identified by its hover label on the party's
LegendKeeper map (screen recording, 2026-12-03), then recalibrated onto the painted atlas.
Recalibration fitted the two maps on nine shared cities, then checked every pin against the
landmark painted there (Glimmerbloom's domed city, Skyrend's floating towers, the volcano
city of Pyresong, and so on). Places without a labelled pin stay in **Unplaced**: the
Umbramarsh, the Smoke Wood, the Beacon of Neroes, the Seiros lighthouse, the mines, the camps,
and so on. Place them with *Place*, or by dragging in edit mode. Positions are fractions of the
image, so replacing the art with another version of the same painting keeps them.

### How the map stays readable

- **Flat, full-bleed.** The artwork always covers the map area, like a background set to "cover".
  You can't pan or zoom out past its edges. ⤢ returns to the whole view.
- **Sparse labels.** Visited places are small marks on the painting. Their names appear on hover
  or keyboard focus. The selected place becomes a pin with its name. Places only named in the notes
  appear when you zoom in or turn on *Show every known place*.
- **Our journey.** The switch at the bottom shows the timeline controls and the travel routes
  (gold dotted legs between recorded stops, with this episode's stops numbered). Switched off,
  there are no routes; it collapses to a small pill that still shows any active episode filter.
  The setting is kept in the URL (`?journey=1`).
- Clicking a marker never moves the camera. Stepping the timeline glides to an episode's stops
  if they're off-screen.

## Adding a new episode

Journal → **Add episode**. Paste the session's notes and the atlas suggests:

- the **route**: known places in the order they come up; a tavern or district counts as a stop in its city;
- the **people and lore** mentioned, by name or alternate spelling (possessives like "Grace's" count);
- **new names** it doesn't know, which you can add as a character or a place.

Names that are also ordinary words ("Grace", "Father") are suggested but start unticked. Nothing
is saved until you click *Add Episode N*. The notes are kept word for word, and the app records an
event at each place from its first mention. Any episode can be edited or deleted from its page.

## Getting around

- **⌘K / Ctrl K or /** opens the command palette. It finds any place, person, lore entry or
  episode (type "31" for Episode 31) and runs actions: add an episode, session mode, show the
  journey, switch theme.
- **Session mode** (side menu) is for the table: "Previously on…", where the Kin are, a quick
  "jot it down" box for memories during play, and the story threads moving most recently.
- **Undo:** every change shows a toast with **Undo** for a few seconds. **Settings → Change
  history** lists every change with who made it, and **Restore** puts any of them back. Restores
  are recorded too. Adding or deleting an episode counts as one change.
- **Private notes:** tick "Only me" when adding a memory. Only you see it, and the database
  enforces this once the atlas is shared. Viewers can keep private notes; shared memories need
  an editor.
- **Map legend:** the ? button on the map explains the marker colours and icons, the gold stop
  numbers, the journey lines, and each tool.

## Install and offline

The production build is an installable web app: "Add to Home Screen" on a phone, or the install
icon in Chrome. A service worker caches the app, the map art and the fonts, so the atlas opens
with no connection. Demo data lives in the browser. In shared mode the last-loaded campaign is
kept on the device and shown when offline; changes need a connection.

## Fonts and themes

- **Cinzel Decorative:** the wordmark.
- **Cinzel:** headings, navigation and map labels.
- **Alegreya:** titles and reading text.
- **Alegreya Sans:** the interface.
- **Caveat:** players' memories, so they read like notes in the margin.

The flame button in the header switches to **Candlelight**, a warm dark theme; the choice is
remembered in each browser.

## Shared mode (Supabase)

1. Create a Supabase project.
2. Apply the migrations in `supabase/migrations/` (in order) with
   `supabase db push`, or paste it into the SQL editor. It creates the tables, row-level
   security policies, RPCs, and a private `campaign-assets` storage bucket with policies.
3. Authentication → URL configuration: add your site URL (e.g. `http://localhost:5173`) as a redirect URL.
   Email magic links are used for sign-in.
4. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   **Only the anon key.** Never put the service-role key in any `VITE_` variable; those are
   bundled into the browser.
5. `npm run dev`, sign in and create the campaign. The first time an owner or editor opens an empty campaign, the source notes load automatically (Settings → **Re-import source notes** refreshes them later).
6. Have each player sign in once, then add them under Settings → Party members.

### Access control

| Role | Read | Edit content, upload images | Manage members |
| --- | --- | --- | --- |
| owner | ✓ | ✓ | ✓ |
| editor | ✓ | ✓ | — |
| viewer | ✓ | — | — |
| not a member | — | — | — |

These rules are enforced in Postgres (RLS on every table, storage policies keyed on the
`<campaign_id>/…` path prefix), not just by hiding buttons. Other guarantees:

- A campaign always keeps at least one owner.
- Notes are stamped with their real author.
- Visits and history entries can't point at missing places or episodes.

`supabase/tests/rls.test.sql` checks all of this. It runs in a rolled-back transaction:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
```

## How the data is organized

```
src/domain/       campaign logic — schema (Zod), timeline filters, history resolution,
                  journey routes, export/import, idempotent seed merge. No React, no map library.
src/persistence/  one CampaignRepository interface: DemoRepository (IndexedDB) and
                  SupabaseRepository. The UI never knows which one it's using.
src/features/map/ MapLibre rendering. coords.ts is the only code that converts {x,y} ↔ map coordinates.
src/data/seed/    the structured dataset built from the notes (see below).
content/source/   the original notes, unedited.
```

**Episodes** are numbered 1–54 in the order they appear in the notes, which the party confirmed
are in episode order. The heading as written is kept as `label` and shown in the Journal: the
notes skip "Episode 11" and repeat "Episode 36" and "37", so for example Episode 37 is the
second "Episode 36" and Episode 54 is "Episode 53". IDs come from the original headings
(`ep-36-b`), so links and player notes stay stable.

**Visits** are stored separately from locations, with episode and within-episode `sequence`,
so a place can be visited many times. **Location changes** record renames, state changes and
moves at an episode, and are resolved as of any point on the timeline. Skyrend hangs above
Fallcrest until Episode 46, then becomes Skyland, "Fell into the water outside Fallcrest".
That position was confirmed by the party. If a move's new position isn't known, the place shows
*Updated position needed* instead of an invented spot.

**Journey lines** join consecutive recorded stops. They are not roads or sailing routes. A line
is never drawn across a stop with no known position: unplaced places, Hell, and the
teleport-only cultist cavern all break the line.

**Certainty.** Every lore beat and dated fact is a *fact*, *rumor*, *theory* or *vision*.
Nightmares, memory magic and the Kin's guesses are never presented as fact.

**Re-importing the notes** (Settings → Source notes) is idempotent:

- missing records are added;
- untouched records are refreshed;
- anything a player edited (`editedByUser`) or deleted (tombstoned) is left alone;
- nothing is duplicated.

**Export/import** writes a versioned JSON file (`format: "unrooted-kin-campaign", version: 1`).
On import the file is validated with Zod and its references are checked. You see a
per-collection preview before anything changes. Replacing data requires typing "replace".
**Images are not included** — the file lists the image paths it references.

## Missing assets

- **A clean world map** without printed pins. The bundled one is a screenshot.
- **Pin positions** for places without a labelled pin on the map (listed under Unplaced).
- **City and dungeon maps.** None were supplied. Upload them from a location's panel; the
  places inside it (the Mossy Mug, the Smoking Veil, …) then become placeable there.
- **Character portraits.** None were supplied; the app shows neutral initials and does not generate art.
- **The Episode 7 cipher.** The notes contain the placeholder "(Enter the cipher here)".

## Unresolved campaign questions

These open questions are kept in the data (and in exports) for the party to settle. In short:

- Episode 9 contains only "We roll initiative."
- Possible duplicate identities, flagged rather than merged:
  - Tharos / Thanos
  - Veylan / Valen
  - Castelle / Kastille Underveil
  - Kadrian Vox (gnome) / Cadrian (dwarf)
  - The Forgotten One / Tao Zoroth
- Name collisions kept as separate people: two Osrics and two Fenns.
- Amedia's father is called "Father" (Hell), "Extos" and "Jorgen".
- Is the Runechain Cleaver the same weapon as Guttrender?
- Was Demarius a king of Seiros? The Episode 34 claim conflicts with Episodes 36 and 41.
- Is the Paragon the same organization as the brown cloaks?
- Did the Kin get Aurelian's stone? Episode 28 says "two stones" without naming them.
- Did the Kin stop at the Beacon of Neroes?
- Was Amara missing for 3 years or 10?
