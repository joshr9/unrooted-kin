# Lore redesign: "B+ Chronicle" spec

Design reference for rebuilding `/lore` and `/lore/:loreId`.
Interactive prototype (private to Josh): https://claude.ai/artifact/3Z56sfRPVRrWLm8UZy97wi#artboard-LorePlus

`prototype-lore-board.dc.html` (the board) and `prototype-lore-entry.dc.html` (the entry page) are the prototype's
source. They only run inside the design canvas, so **read them as a spec, don't run them**. Where this README and the
prototype disagree, this README wins. Read `../shared-patterns.md` first: the Journal, Characters and Lore redesigns
share those building blocks.

## Fonts: keep what the app already uses
No new fonts. `font-serif` (Cinzel) for the page title, group headings and eyebrows; `font-book` (Alegreya) for entry
titles, summaries and beat text (mysteries in italic); `font-sans` (Alegreya Sans) for controls, meta and counts;
`font-hand` (Caveat) for the memory prompt. Colours come from the existing tokens. Light and dark themes must both work.

## The idea
Every lore entry is a **lane on one shared timeline**, session 1 → N, so you can see when each thread, mystery,
faction and artifact was active and compare them. It follows "overview first, zoom and filter, then details on demand".

## Never hard-code the campaign's length
- N = the highest episode number. The axis, the "Sessions 1 → N" label, the "Show all N sessions" link and the
  "LATEST · N" marker all come from it. Adding session 55 must widen everything with no code change.
- Chapters come from the editorial chapter seed (the same one the Journal redesign added). The last chapter stretches
  to include new sessions until someone edits the ranges.
- "Active lately" = the entry's latest session falls in the newest chapter.

## Data (all existing)
For each `lore` entry: `kind` (thread, mystery, faction, artifact, discovery), title, aliases, summary,
`identityFlag`, `facts` (dated beats: episodeId, text, certainty, locationId), `characterIds`, `locationIds`,
`relatedLoreIds`.
- **Beats** = facts with an episode → filled dots, coloured by certainty: fact `forest`, rumor amber, theory
  `sky`, vision `plum` (reuse `CertaintyBadge` colours).
- **Mentions** = episodes whose events list the entry in `loreIds` but that have no beat → hollow ring.
- **First/last session** = min/max over beats and mentions. The active span is a soft bar between them.
- **Faction members** = characters whose `affiliations` include the faction, plus the entry's `characterIds`.
- Artifacts have no holder field today. Show when they appeared, not an owner (see Data follow-ups).

## Board page (`/lore`)
1. **Header:** "LORE" eyebrow, title "Threads, mysteries & factions" (56px Cinzel), italic count line built from live
   counts ("Six threads we follow, five mysteries, twelve factions and fourteen artifacts and finds, all on one
   timeline. Click a chapter to zoom in.").
2. **Controls (one row, wraps):**
   - Pills with counts: Everything · Threads · Mysteries · Factions · Artifacts & finds (artifacts + discoveries).
     The selected pill is filled with ink and has light text. Make sure the selected text colour wins over the
     default, because the prototype had that bug.
   - **My-character lens** ("Dorian's lens"): the signed-in player's character from `useMyCharacter()`, hidden if
     none. It dims entries that character isn't part of, but never the one you last opened.
   - Search across titles, aliases, summaries **and beat text**. Entries without a match hide. Matching beats get a gold
     ring, and the rest of that lane fades.
   - Order: Latest activity (default) · Campaign order. "+ New entry" opens the existing editor.
3. **Legend:** Fact · Rumor · Theory · Vision · "Mentioned, no dated beat", plus "nightmares and guesses are never
   treated as facts". The right end of this row doubles as a status line (search count, lens count, or the hovered session).
4. **Pinned axis header:** sticks to the top while scrolling. Chapter names with ranges are buttons. **Clicking one
   zooms the whole board to that chapter**, and clicking it again or "Show all N sessions" resets. "LATEST · N" sits just
   under the axis line, right-aligned to the newest session.
5. **Groups:** Threads, Mysteries, Factions, Artifacts & finds, each with a Cinzel heading, count, an italic note
   ("the stories we keep following", "questions the Kin keep asking", "who stands with whom", "things found, carried
   and lost") and Hide/Show.
6. **Lanes, sized by importance:**
   - Threads and mysteries: tall (about 64px), title (19px, wraps, mysteries italic), a 1–2 line summary, "14 beats ·
     Sessions 10–54", and an "ACTIVE LATELY" tag on the meta line.
   - Factions: medium, with up to five tiny member portraits (the Characters `CharacterPortrait` at thumbnail size),
     "12 members · Sessions 4–41" (singular "1 member").
   - Artifacts and finds: slim, with title and meta only.
   - Track: chapter gridlines, a dashed line at the newest session, the active-span bar, and dots/rings on the axis.
7. **Session guide:** moving the pointer over the board shows a thin amber vertical line through every lane at that
   session, and the status line reads "Session 41 · The Frozen Workshop". This lets you compare entries at one moment.
8. **Beats are real buttons:** each has an `aria-label` ("Session 41, fact: …"). A tooltip shows on **hover and
   keyboard focus** with session, certainty, text and session title. Tooltips use `display:none` until shown, so they
   never cause horizontal scrolling, and they flip to the left near the right edge. Clicking or tapping a beat opens the
   entry with that beat highlighted. No tooltips on touch: tapping opens instead.
9. **Opening an entry:** like Characters, it's a **full page, not a drawer**. "← Lore" returns to the board with scroll,
   zoom, filters, search and lens intact, and the entry just viewed highlighted. Following connected lore from an
   entry builds a back trail ("← Who wants Ash dead?" + "All lore").
10. **Remember per user:** lens, order and hidden groups, plus the last opened entry for the highlight.

## Entry page (`/lore/:loreId`)
- Eyebrow: STORY THREAD / MYSTERY / FACTION / ARTIFACT / DISCOVERY. Edit · Add a beat (existing dialogs).
- Title (60px Alegreya bold, italic for mysteries), aliases, summary (23px), and a meta sentence:
  - thread: "Followed from session 1 to 53 · 16 beats"
  - mystery: "Raised in session 52 · latest clue in session 54 · 2 clues"
  - faction: "Active from session 4 to 41 · 12 known members"
  - artifact: "First appears in session 41 · last in 51"
- The entry's own timeline strip (same axis, chapter ticks, its dots), "Session 1" … "N" under it.
- **What we know, over time:** beats in order. "SESSION 31" links to `/journal/:episodeId`, Alegreya text, a certainty
  dot and label, and the place name. The beat opened from the board is highlighted.
- Entries without beats: "Where it comes up" with the mentioning sessions as links.
- Side column: People / Members (portrait tiles linking to `/characters/:id`), Places, Connected lore (links that
  build the back trail), and the Caveat memory prompt ("Got a theory? Add it as a memory." for mysteries).

## Phones
- Lanes stack: title block on top, a full-width track under it. Group headings and pills wrap; search goes full width.
- No hover tooltips; tapping a beat opens the entry. The pinned chapter header is hidden on phones; each track keeps
  its gridlines.

## Data follow-ups (please list what you find; fix only with my OK)
- The Unrooted Kin faction only shows sessions 1–5, because later events don't link it.
- Factions with members but no dated beats; the Verdant Spiral has no sessions at all.
- Artifacts have no holder. Propose an optional `holderIds` field rather than inventing owners.

### Found while building (seed as of session 54; nothing changed)
Counted from the seed with `src/domain/lore.ts` (beats = facts with a session; mentions = sessions whose
events tag the entry without a beat).
- **Unrooted Kin:** no beats; mentioned only in sessions 1 and 5, so its span ends at 5.
- **Verdant Spiral:** 3 members, but no beats and no tagged event, so it has no lane on the axis ("No session yet").
- **Factions without dated beats:** 10 of 12 (all but the Argent Accord and Verdant Spiral, which has nothing at all).
  Their lanes show hollow rings only: Dirgian Targe (16–54), brown cloaks (10–52), Paragon (31–52), Wild Growth
  (2–10), Circle of the Untamed Growth (17), Ashen Vale (28), Hollowed Sky Order (38–45), Gallow Roots (54),
  Ember Shards (54).
- **Circle of the Untamed Growth:** no members (no character lists it in `affiliations` and the entry names no one).
- **Artifacts & finds:** none of the 14 has a dated beat. All show mentions only. The ten stones are tagged in 14 sessions,
  so they are the richest lane without beats.
- **Artifacts have no holder:** e.g. Guttrender, Fate's Razor and the Deck of Fates. Proposal: an optional
  `holderIds: Id[]` (with an optional episode per change), filled only from the notes.
- **Open identity flags carried over:** Amedia's father (thread), Paragon vs brown cloaks, and Runechain
  Cleaver vs Guttrender.
- **Integrity:** every `characterIds`, `relatedLoreIds`, `locationIds`, event `loreIds` and character `affiliations`
  reference resolves. No dangling ids.
- **Keeping timelines alive:** new sessions only reach the board if events are tagged with `loreIds` or beats are added.
  The Add-session step "Which threads, mysteries or factions moved this session?" from `shared-patterns.md` is not
  built yet.

## Suggested structure
- `src/domain/lore.ts` (+ tests): grouping, first/last/active-lately, mentions vs beats, search over beats, lens
  membership, axis maths (domain from N, zoom to a chapter), ordering.
- `src/features/lore/`: `LorePage` (board), `LoreLane`, `LoreEntryPage`. Reuse the shared `CampaignAxis` and
  `EditorialHeader` from `shared-patterns.md`.
