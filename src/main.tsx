import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from "react-router";
import { isLegacyMapLink } from "./domain/links";
import { AppShell, applySavedTheme } from "./app/AppShell";
import { RouteError } from "./app/RouteError";
import { listenForStaleBuild } from "./app/staleBuild";
import { SaveStatusProvider } from "./app/data";
import { SessionProvider } from "./app/session";
import { CampaignGate } from "./features/auth/AuthGate";
import { LoadingBlock } from "./components/ui/states";
// Fonts are bundled with the app (no third-party request). Variable fonts cover every weight in one file.
import "@fontsource/alegreya-sans/400.css";
import "@fontsource/alegreya-sans/400-italic.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/700.css";
import "@fontsource/alegreya-sc/400.css";
import "@fontsource/alegreya-sc/700.css";
import "@fontsource-variable/libre-baskerville/wght.css";
import "@fontsource-variable/libre-baskerville/wght-italic.css";
import "@fontsource-variable/cinzel/wght.css";
import "@fontsource-variable/grenze-gotisch/wght.css";
import "@fontsource-variable/caveat/wght.css";
import "./index.css";

/** Each screen loads on first visit (the map engine alone is ~1 MB), keeping first load light. */
function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) {
  const C = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return (
    <Suspense fallback={<LoadingBlock label="Opening…" />}>
      <C />
    </Suspense>
  );
}
const home = () => import("./features/home/HomePage");
const map = () => import("./features/map/MapPage");
const journal = () => import("./features/journal/JournalPage");
const characters = () => import("./features/characters/CharactersPage");
const lore = () => import("./features/lore/LorePage");

applySavedTheme();
listenForStaleBuild();

// Download the first page's code now, while sign-in and the campaign data load, instead of
// waiting for them and only then starting. Home is also where unknown paths land.
const first = window.location.pathname;
if (/^\/map(\/|$)/.test(first) || (first === "/" && isLegacyMapLink(window.location.search))) void map();
else if (!/^\/(journal|party|me|dm|session|characters|lore|settings)(\/|$)/.test(first)) void home();

// Installable & usable offline (production builds only; dev keeps hot reload predictable).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** The map used to be the home page: links shared as "/?loc=…" (or ?journey, ?t, ?ep, ?map) open it at /map. */
function LegacyMapRedirect({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  return isLegacyMapLink(loc.search) ? <Navigate to={{ pathname: "/map", search: loc.search, hash: loc.hash }} replace /> : children;
}

const router = createBrowserRouter([
  {
    element: (
      <CampaignGate>
        <AppShell />
      </CampaignGate>
    ),
    errorElement: <RouteError />,
    children: [
      {
        // Pathless: a page that fails shows its error inside the shell, navigation still usable.
        errorElement: <RouteError inShell />,
        children: [
          { path: "/", element: <LegacyMapRedirect>{page(home, "HomePage")}</LegacyMapRedirect> },
          { path: "/map", element: page(map, "MapPage") },
          { path: "/journal/new", element: page(() => import("./features/journal/AddEpisodePage"), "AddEpisodePage") },
          // One route for the list and a session, so the browser keeps its scroll while you read.
          { path: "/journal/:episodeId?", element: page(journal, "JournalPage") },
          // The Party page folded into Characters.
          { path: "/party", element: <Navigate to="/characters?tier=kin" replace /> },
          { path: "/me", element: page(() => import("./features/me/MePage"), "MePage") },
          { path: "/dm", element: page(() => import("./features/dm/DmDeskPage"), "DmDeskPage") },
          { path: "/session", element: page(() => import("./features/session/SessionPage"), "SessionPage") },
          { path: "/session/notes/:notesId?", element: page(() => import("./features/session/SessionNotesPage"), "SessionNotesPage") },
          { path: "/characters", element: page(characters, "CharactersPage") },
          { path: "/characters/:characterId", element: page(characters, "CharacterPage") },
          { path: "/lore", element: page(lore, "LorePage") },
          { path: "/lore/:loreId", element: page(lore, "LoreEntryPage") },
          { path: "/settings", element: page(() => import("./features/settings/SettingsPage"), "SettingsPage") },
          { path: "*", element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <SaveStatusProvider>
          <RouterProvider router={router} />
        </SaveStatusProvider>
      </SessionProvider>
    </QueryClientProvider>
  </StrictMode>,
);
