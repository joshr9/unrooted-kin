# Shared patterns: Journal, Characters and Lore redesigns

The three redesigns (`journal-redesign/`, `characters-redesign/`, `lore-redesign/`) use the same building blocks.
Build each one **once** as a component and reuse it; don't copy markup between pages.

## Rules that apply everywhere
- **Fonts:** keep the app's current fonts and tokens (`font-serif` Cinzel, `font-book` Alegreya, `font-sans`
  Alegreya Sans, `font-hand` Caveat, `font-wordmark` Cinzel Decorative). Add or change none. (The Journal spec's
  Inter/Inter Tight note is superseded by this.)
- **Data, not constants:** compute every count, range and "latest" from campaign data. Never hard-code 54 sessions,
  chapter positions or totals.
- **The signed-in player's character** (`useMyCharacter()`) drives "You", "Dorian's sister"-style lines and every
  lens. Hide lens controls when no character is claimed.
- **Never invent data:** no made-up map positions, owners, dates or portraits. Show the gap honestly and list it.
- **Motion:** 150–350ms on hover, selection and view change only; nothing when `prefers-reduced-motion`.
- **Accessibility:** real buttons and links, visible `:focus-visible` rings, tooltips on hover *and* focus, nothing
  that only works on hover, 44px touch targets on phones, text contrast ≥ 4.5:1.

## Components
| component | used by | what it is |
|---|---|---|
| `EditorialHeader` | Every page: Characters, Lore, Journal list, Settings, Session, My character, Add episode | One compact row: Cinzel title (24px, 28px from sm) + one-line italic count line + action at right. No eyebrow (the shell breadcrumb names the section) |
| `FilterPills` | all three | pills with counts; selected = filled ink with light text (make sure the selected colour wins) |
| `CampaignAxis` | Journal timeline strip, Lore board and entry strips | session 1 → N axis with editorial chapter segments; supports zoom to a chapter, a "latest" marker, gridlines, a hover session guide |
| `BeatDot` | Journal timeline, Lore lanes, entry strips | button on the axis, coloured by certainty; hollow ring for "mentioned"; tooltip on hover/focus; click opens with that beat highlighted |
| `CharacterPortrait` | Characters, Lore members, Journal side column | real portrait, else an atlas crop around where the character was first met with Cinzel initials, else initials on the avatar tone |
| `MyCharacterLens` | Journal, Lore | toggle that highlights items involving the signed-in player's character |
| `useReturnPosition` | Characters, Lore (Journal keeps the list mounted) | remembers list scroll, filters and zoom when opening a detail page and restores them on Back |

## Cross-links (make the app feel like one atlas)
- Journal → Lore: "Follow →" on a thread or mystery opens `/lore/:id`.
- Lore → Journal: every "SESSION n" opens `/journal/:episodeId`.
- Lore → Characters: members and people open `/characters/:id`.
- Characters → Journal / Lore: encounters and facts link to sessions; threads link to `/lore/:id`.
- Characters → Lore: a character's threads list links to the entries.

## Keeping the timelines alive
New sessions only show up on the Lore board if they are tagged. Add one optional step to the Add-session flow:
"Which threads, mysteries or factions moved this session?" Picking one creates a dated beat (with certainty)
or at least links the session's events to that lore entry.
