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
| `npm test` | Unit tests (coordinates, timeline filtering, history, undo, import/export, notes parsing, seed, access rules, sign-in errors) |
| `npm run test:rls` | Database access tests against a throwaway local Postgres (see *Access control*) |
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
  "jot it down" box ("as Luna", shared unless you tick *Only me*, filed under where the Kin are
  now), tonight's notes with each author's character, and the story threads moving most recently.
  The note taker also sees **For the write-up**: every player's shared memories from tonight in
  one list, with *Copy as text* and *Start the episode write-up* (which pre-fills Add episode).
- **My character** (side menu, or the avatar menu at the top right) shows who you play: portrait,
  key moments, bonds and threads, every memory you've written (shared and private) with edit and
  delete, and a quick note box that's private by default. You claim your character when you first
  join; it can be changed there or in Settings.
- **Undo:** every change shows a toast with **Undo** for a few seconds. **Settings → Change
  history** lists every change with who made it, and **Restore** puts any of them back. Restores
  are recorded too. Adding or deleting an episode counts as one change.
- **Memories** carry their author's character (portrait and name). A memory can be about a place,
  a person and a lore entry at once. Its author can edit or delete it; nobody else can.
- **Private notes:** tick "Only me" when adding a memory. Only you see it, not other players and
  not the DM, and the database enforces this. Private notes never go into the change history.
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
- **Libre Baskerville:** titles and reading text, like a rulebook.
- **IM Fell English SC:** chapter titles and lore tags, like an old ledger.
- **Alegreya Sans:** the interface.
- **Homemade Apple:** players' memories, so they read like notes in the margin.

The flame button in the header switches to **Candlelight**, a warm dark theme; the choice is
remembered in each browser.

## Shared mode (Supabase)

1. Create a Supabase project.
2. Apply the migrations in `supabase/migrations/` in order (`supabase db push`, or paste each
   into the SQL editor). They create the tables, row-level security, RPCs and a private
   `campaign-assets` storage bucket.
3. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (also set both in Vercel). **Only the anon key.** Never put the
   service-role key in any `VITE_` variable; those are bundled into the browser.
4. Set up login (below), then sign in, create the campaign, and add the players.

### Login setup

Sign-in is by email magic link. The link returns to whatever address the sign-in page was
opened on (`emailRedirectTo` is the page's origin), and Supabase only allows addresses on its list.

**Supabase → Authentication → URL Configuration**

- **Site URL:** `https://unrootedkin.com` (used when a link's return address isn't allowed).
- **Redirect URLs:**
  - `https://unrootedkin.com/**`
  - `https://www.unrootedkin.com/**` (only if www serves the app rather than redirecting)
  - `http://localhost:5173/**` (local development)
  - `https://*-<your-vercel-team>.vercel.app/**` (optional: Vercel preview deployments)

**Email: use a real provider.** Supabase's built-in email only delivers to members of your
Supabase organization's team and only a few per hour, so players get "Email address not
authorized" or nothing. Set up custom SMTP before inviting players, for example with Resend:

1. resend.com → Domains → Add `unrootedkin.com`. Add the DNS records it lists (MX and TXT on
   `send`, the `resend._domainkey` TXT) in Namecheap → Advanced DNS, then click Verify.
2. Resend → API Keys → create one with *Sending access*.
3. Supabase → Authentication → Emails → SMTP Settings → enable custom SMTP: host
   `smtp.resend.com`, port `465`, username `resend`, password = the API key, sender
   `atlas@unrootedkin.com`, sender name `Unrooted Kin`.
4. Supabase → Authentication → Rate Limits: custom SMTP starts at 30 emails/hour, plenty for a
   party.

Links work once, for an hour, in any browser (the implicit flow, so opening the email on a
phone works). An expired or already-used link brings you back to the sign-in page with an
explanation. Some email apps scan links and use them up; just request another.

### First run

1. **The DM** signs in, keeps "Unrooted Kin" / "Dirge" and clicks **Create**. The DM is the
   campaign's owner, with full edit access. Episodes 1–54 and the atlas load on their own; the
   database hands that import to exactly one caller, so it can't run twice (Settings →
   **Re-import source notes** refreshes it later).
2. The DM copies the **join link** (avatar menu → *Copy the party's join link*, or Settings →
   Party members) and shares it with the party: `https://unrootedkin.com/join/<code>`.
3. **Each player** opens the link, signs in with their email and **claims their character** from
   the Kin. Claimed characters are greyed out for everyone else. That's it: they're in as a player.
4. The note taker opens the same link and picks *I don't play one of the Kin*; the DM then sets
   their role to **Note taker** in Settings → Party members.

Only people with the link can join, and only the Kin (party characters) can be claimed. If the
link gets around, *Make a new one* retires it; everyone already in stays in. The DM can still add
someone who has signed in by email, and can change anyone's character link.

### Access control

| Role (shown as) | Read | Own memories (shared or private) | Episodes, places, characters, lore, images | Members and character links |
| --- | --- | --- | --- | --- |
| owner (DM) | ✓ | ✓ | ✓ | ✓ (and the join link) |
| editor (Note taker) | ✓ | ✓ | ✓ | own link only |
| viewer (Player) | ✓ | ✓ | — | own link only |
| not a member | — | — | — | — |

These rules are enforced in Postgres (RLS on every table, storage policies keyed on the
`<campaign_id>/…` path prefix), not just by hiding buttons. Other guarantees:

- Memories belong to their author: only the author edits or deletes one; owners may also remove
  a shared one. A private memory is visible to its author only.
- Authorship is stamped by the database: the author and the character they play can't be forged
  or changed later.
- Each player plays one character per campaign, and two players can't claim the same one.
  Players can only claim (or switch to) one of the Kin; joining needs the current join code,
  which only the DM can read or replace.
- Private notes never enter the change history (every member can read it).
- A campaign always keeps at least one owner. Visits and history entries can't point at missing
  places or episodes.

`supabase/tests/rls.test.sql`, `players.test.sql` and `join.test.sql` check all of this. Each runs in
a rolled-back transaction. Run them against a throwaway local Postgres (needs `initdb`/`psql`,
e.g. `brew install postgresql@16`; no Docker or Supabase CLI):

```bash
npm run test:rls
```

or against a database you control: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/players.test.sql`.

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
