# Unrooted Kin — campaign atlas for the world of Dirge

React 19 + TypeScript (strict, `tsc -b`) + Vite + Tailwind v4 + MapLibre GL + TanStack Query + Zod + Supabase.
Deployed as a static SPA (vercel.json). Without `VITE_SUPABASE_*` env vars it runs in demo mode (IndexedDB).

## Commands
- `npm run dev` (port 5173; preview config "atlas" in .claude/launch.json)
- `npm test` (vitest) · `npm run typecheck` · `npm run build`
- `npm run import:notes` regenerates `src/data/seed/episodes.generated.json` from `content/source/`
- Use `npx -y npm@11 install` (npm 10.8 install bug)

## Ground rules
- `content/source/*` notes are the source of truth. Never invent events, places or coordinates; unknowns go in `src/data/seed/questions.ts`.
- Episodes are numbered 1–54 by source order; ids stay as original headings (ep-36-a…), original heading kept in `label`.
- Skyrend fell (ep 45) into the water outside Fallcrest — see `LOCATION_CHANGES` in `src/data/seed/locations.ts`.
- Never put the Supabase service-role key, `ANTHROPIC_API_KEY` or `DISCORD_WEBHOOK_URL` in client code or any `VITE_` variable; they live only in Vercel env and `.env.local` (gitignored).
- Seed import is idempotent (`src/domain/seedMerge.ts`); user-edited records (`editedByUser`) win over the seed.
- Don't commit or push unless asked.

## Map
- Image `public/maps/dirge-atlas.jpg` (1448×1086), positions are normalized 0–1 `{x,y}` from top-left.
- `src/features/map/coords.ts` lays the image linearly in Mercator space; `MapCanvas.tsx` renders HTML markers.
- Placed positions: `MAP_LABELS` / `MAP_LANDMARKS` / `INFERRED` in `src/data/seed/locations.ts`.

## Layout
- `src/domain/` pure logic + tests (schema, timeline, history, routes, parseNotes, activity, transfer)
- `src/data/` repositories (demo IndexedDB, Supabase) and seed data
- `src/app/` shell, data hooks (`data.tsx`: mutations, undo, history), command palette
- `src/features/<page>/` home (`/`, "Where we left off"), map (`/map`; old `/?loc=` links redirect, `src/domain/links.ts`), journal (+ AddEpisodePage), party, session, characters, lore, settings
- `supabase/migrations/` schema + RLS; `supabase/tests/rls.test.sql` checks policies

## Working style (user preference)
- Conserve tokens: no screenshots unless essential; verify with tests, `read_page`/`get_page_text`, or JS checks.
- Fonts (bundled via @fontsource in `main.tsx`, no Google request): Grenze Gotisch (`font-gothic`: wordmark, drop caps, chapter titles), Cinzel (headings 18px+), Libre Baskerville (book), Alegreya SC (`font-ledger`: small-caps labels, section eyebrows), Alegreya Sans (body), Caveat (`font-hand`: memories). Book is scaled with `font-size-adjust` in `index.css`.
- Type scale: only `text-xs` 12 · `sm` 13 · `ui` 14 · `base` 15 · `lg` 17 · `xl` 19 · `2xl` 22 · `3xl` 26 · `4xl` 30 · `5xl` 38 · `6xl` 48 (index.css `@theme`; `cn()` knows them). No `text-[Npx]`; 12px is the floor.
