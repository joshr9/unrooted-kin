# Characters redesign: portrait-first spec

Design reference for rebuilding `/characters` and `/characters/:characterId`, and folding the Party page into them.
Interactive prototype (private to Josh): https://claude.ai/artifact/3Z56sfRPVRrWLm8UZy97wi#artboard-CharactersV3

`prototype-characters.dc.html` is that prototype's source. It only runs inside the design canvas (it loads a
`support.js` runtime and `/_blob/…` URLs), so **read it as a spec, don't run it**. The markup has the layout,
sizes and spacing, and the `<script type="text/x-dc">` block has the logic (tiers, sorting, search, atlas crop,
profile). Where this README and the prototype disagree, this README wins.

## Principles
Image-first and editorial: big type, lots of space, no card boxes, quiet controls. Colour comes from the
portraits, not the UI.

## Fonts: keep what the app already uses
No new fonts. Use the existing tokens in `src/index.css` exactly as the rest of the app does:
- `font-serif` (Cinzel): page title "Who we've met", section headings, small caps eyebrows
- `font-book` (Alegreya): character names, descriptions, aliases (italic), fact text, intro line (italic)
- `font-sans` (Alegreya Sans): controls, meta lines, counts, labels
- `font-hand` (Caveat): the "What do you remember about …?" memory prompt
Colours, spacing and radii come from the existing tokens (`ivory`, `panel`, `line`, `ink`, `ink-soft`,
`ink-faint`, `forest`, `gold-ink`…). The prototype's hex values map onto them. Light and dark themes must both work.

## Navigation
- Remove **Party** from `NAV` in `src/app/AppShell.tsx`.
- `/party` redirects to `/characters` (tier "The Kin"). Keep `PartyPage` only if something else imports it; else delete.
- Breadcrumbs: "Characters", and "Characters › {name}" on a profile.

## Tiers (computed, not stored)
| tier | rule | today |
|---|---|---|
| The Kin | `kind === "party"`, plus companions Meep and Fenrir | 6 + 2 |
| Recurring | not Kin, not deity, and (appears in ≥2 episodes **or** has ≥1 fact **or** has any relationship, in either direction) | 30 |
| Deities | `kind === "deity"`, always shown | 10 |
| Met once | everyone else | 51 |

- "Appears in" = episodes from event `characterIds` ∪ fact `episodeId`s.
- Companions: there's no field for this today. Add one (e.g. `companion: boolean` on Character, or a small seed list
  `["meep","fenrir"]`), and say which in your plan. Don't hard-code it in the UI.
- Put the tier logic in a pure, tested function in `src/domain/` (e.g. `characters.ts`).

## Index page (`/characters`)
1. **Header:** Cinzel eyebrow "CHARACTERS", 72px Cinzel title "Who we've met" (44px on phones), italic Alegreya intro
   built from live counts: "Six of the Kin, 30 who keep turning up, 10 gods and powers, and 51 faces from along the way."
   "New character" opens the existing editor; keep it, placed quietly in the header row or control row.
2. **Control row** (one line, hairline under it): tier pills with counts (Everyone 99 · The Kin 8 · Recurring 30 ·
   Deities 10 · Met once 51), with the selected pill filled with ink. Then search ("Search everyone": name, aliases, description),
   sort (Seen lately [default] · A–Z · First met) and a grid/list toggle. Remember sort and view per user.
3. **The Kin:** Cinzel 28px heading + italic "with Meep and Fenrir". Six 3:4 portrait tiles across (3 at ≤1180px,
   2 on phones). Under each: name (Alegreya bold 21px), the signed-in player's character gets a small "YOU", and
   meta "In 30 sessions".
4. **Recurring** and **Deities:** heading + count + italic note ("the people who keep turning up", "gods, demigods and
   powers"). Six-column grid of 3:4 tiles (4 at ≤1180px, 2 on phones), name 17px + meta "Last seen · session 52"
   (or "Met in session 12" when sorting by First met). Identity-flagged characters show a small "?" badge.
5. **Met once:** list rows, even in grid view, unless the "Met once" pill is selected, where it follows the toggle.
   Row: 40×52 thumbnail, name, one-line description (first clause), "Met at Hell · 21" right-aligned. Note:
   "each is linked from the session where they appeared".
6. **Search** covers everyone in every tier. Show "N matches for 'x'" + Clear. Empty state in italic Alegreya.
7. **Tile behaviour:** the whole tile is a link to the profile. Hover: image lifts 4px with a soft shadow and the name
   turns forest. Focus-visible: ring around the image. No other motion; respect `prefers-reduced-motion`.
   Back from a profile restores the list's scroll position.

### Portraits and the placeholder
- Real portrait (`portraitPath`, via the existing `useImageUrl`): `object-fit: cover` in the 3:4 frame.
- No portrait: a crop of `public/maps/dirge-atlas.jpg` centred on where the character was **first met**, with a light
  bottom scrim and their initials in Cinzel, ivory with a soft shadow.
  - First met = earliest episode they appear in; place = the location of their first event in that episode, else
    that episode's first visit. Walk `parentLocationId` up to the nearest location with a map `position`
    (the Mossy Mug → Glimmerbloom). Never invent a position: fall back to plain initials on the existing
    `AVATAR_TONES` colour when there's no mapped place.
  - Shift the crop centre slightly per character (deterministic, from the id) so neighbours from the same place differ.
  - The crop maths (background-size/position for a 3:4 box) is `crop()` in the prototype.
  - Initials skip "The", "of", "Dr" (The Hollow King → HK).
- Build one `CharacterPortrait` component (sizes: tile, list thumb, profile hero, relationship thumb) and use it in
  `CharacterAvatar`'s place on this page. Leave `CharacterAvatar` working elsewhere.

## Profile page (`/characters/:characterId`)
Keep every capability the current page has: portrait upload, Edit (CharacterEditor), Add a fact (FactDialog),
identity flag, encounters, memories (MemoryCard for notes on this character), relationships, affiliations & lore
links, places links. Change the presentation:
1. "← Who we've met" back link.
2. **Hero, two columns (stacks on phones):** a 380px-wide 3:4 portrait with the caption "Placeholder: the atlas around
   Glimmerbloom" or "No portrait yet", plus **Add portrait** (or Change portrait). Beside it, bottom-aligned:
   - Eyebrow: "THE KIN" / "RECURRING" / "DEITY" / "CREATURE · RECURRING" / "MET ONCE".
   - Name in Alegreya bold 68px (42px on phones), aliases in italic, description at 23px.
   - Relationship to the signed-in player's character in forest ("Dorian's sister."), using `useMyCharacter()`, never hard-coded.
   - Plain sentences, no stat boxes: "First met in session 6, A shard of the Heartseed, at Glimmerbloom.",
     "Last seen in session 54 · 30 sessions with recorded scenes", factions joined with " · ".
   - Uncertain identity as one gold-ink line.
   - Text actions: Edit · Add a fact · Add a memory.
3. **Body, main + 300px side column (stacks on phones), no boxes:**
   - **What we know, over time:** each fact as "SESSION 31" (forest, links to the journal entry) + Alegreya 19px text,
     with certainty tags in small caps for rumor/theory/vision (existing `CertaintyBadge` colours are fine). Hairline dividers.
   - **Encounters:** inline linked session titles, newest first ("52 The Crimson Veil").
   - **Memories:** existing memories list; empty state is the Caveat line "What do you remember about Amara?".
   - Side: **Relationships** (both directions; reverse ones phrased "To Amedia: love interest"), **Most scenes with**
     (top 4 characters by shared events, with counts; this replaces the Party page's scene diagram), **Places**,
     **Threads** (lore of kind thread/mystery that lists this character).

## Data notes
- Counts above are from the current seed and will change; compute everything.
- Session numbers are `episode.number`, links go to `/journal/:episodeId`.
- Don't add or rename campaign records; the only schema change allowed is the companion flag, if you choose that route.

## Suggested structure
- `src/domain/characters.ts` (+ `characters.test.ts`): tiers, appearances, first-met place resolution, atlas crop,
  initials, relationships both ways, most-scenes-with, search, sort.
- `src/features/characters/`: `CharactersPage` (index), `CharacterPage` (profile), `CharacterPortrait`.
