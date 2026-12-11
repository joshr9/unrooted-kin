// Link previews for chat apps (Discord, iMessage, Slack…). Their crawlers don't run JavaScript, so
// middleware.ts answers them with a page of meta tags for the link they were given.
// Built from the seed only: it is already in the public bundle, and the crawler isn't signed in,
// so records added or edited in the app fall back to the site-wide preview. Relative imports only:
// the edge bundler doesn't know the "@" alias.
import { CHARACTERS } from "../data/seed/characters";
import { EPISODE_META } from "../data/seed/episodes.meta";
import { LOCATIONS } from "../data/seed/locations";
import { LORE } from "../data/seed/lore";

export type LinkPreview = { title: string; description: string; image: string; url: string };

const SITE = "Unrooted Kin";
const SITE_TITLE = "Unrooted Kin — Dirge campaign atlas";
const SITE_DESCRIPTION =
  "The campaign atlas of the Unrooted Kin: every session, place, character and mystery in the world of Dirge.";
const IMAGE = "/maps/dirge-atlas.jpg";

const BOT = /discordbot|twitterbot|slackbot|facebookexternalhit|whatsapp|telegrambot|linkedinbot|skypeuripreview|redditbot|embedly|iframely|mastodon|bluesky/i;

/** Crawlers that build link previews (Discord's included). People's browsers never match. */
export function isLinkBot(userAgent: string | null | undefined): boolean {
  return !!userAgent && BOT.test(userAgent);
}

/** Episodes are numbered 1–54 by source order; EPISODE_META is written in that order. */
const EPISODE_NUMBER = new Map(Object.keys(EPISODE_META).map((id, i) => [id, i + 1]));

const LORE_KIND: Record<string, string> = {
  faction: "Faction",
  artifact: "Artifact",
  mystery: "Mystery",
  discovery: "Discovery",
  thread: "Thread",
  deity: "Deity",
  "place-lore": "Lore",
};
const CHARACTER_KIND: Record<string, string> = { party: "One of the Unrooted Kin", npc: "", deity: "Deity", creature: "Creature" };

/** Trim to a preview-sized sentence, cutting on a word. */
export function clip(text: string, max = 220): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[\s,;:.—–-]+$/, "")}…`;
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");

/** The preview for a page of the app. Unknown pages get the site-wide one. */
export function linkPreview(url: URL): LinkPreview {
  const page = (title: string, description: string): LinkPreview => ({
    title: `${title} — ${SITE}`,
    description: clip(description || SITE_DESCRIPTION),
    image: new URL(IMAGE, url.origin).href,
    url: url.href,
  });
  const [section, rawId] = url.pathname.split("/").filter(Boolean);
  const id = rawId ? decodeURIComponent(rawId) : "";

  // "/map?loc=…", and "/?loc=…" from when the map was the home page.
  if (!section || section === "map") {
    const place = LOCATIONS.find((l) => l.id === url.searchParams.get("loc"));
    if (place) return page(place.name, place.description ?? "");
    if (section === "map") return page("The map of Dirge", "Every place the Unrooted Kin have been, and the road between them.");
    return { ...page(SITE, SITE_DESCRIPTION), title: SITE_TITLE };
  }
  if (section === "journal") {
    const meta = EPISODE_META[id];
    if (meta) return page(`Session ${EPISODE_NUMBER.get(id)}: ${meta.title}`, meta.summary);
    return page("The Journal", "Every session of the Unrooted Kin, in order, with the original notes.");
  }
  if (section === "characters") {
    const who = CHARACTERS.find((c) => c.id === id);
    if (who) return page(who.name, join(CHARACTER_KIND[who.kind], who.description));
    return page("Characters", "The Unrooted Kin, their companions, and everyone they've met in Dirge.");
  }
  if (section === "lore") {
    const entry = LORE.find((l) => l.id === id);
    if (entry) return page(entry.title, join(LORE_KIND[entry.kind], entry.summary));
    return page("Lore", "Factions, artifacts, mysteries and the threads the Kin are following.");
  }
  return { ...page(SITE, SITE_DESCRIPTION), title: SITE_TITLE };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A head-only page for crawlers. A person who somehow lands here is sent on to the app. */
export function previewHtml(p: LinkPreview): string {
  const meta = (attr: "property" | "name", key: string, value: string) => `<meta ${attr}="${key}" content="${esc(value)}" />`;
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8" />',
    `<title>${esc(p.title)}</title>`,
    meta("name", "description", p.description),
    meta("name", "theme-color", "#3e5a47"),
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", SITE),
    meta("property", "og:title", p.title),
    meta("property", "og:description", p.description),
    meta("property", "og:url", p.url),
    meta("property", "og:image", p.image),
    meta("property", "og:image:width", "1448"),
    meta("property", "og:image:height", "1086"),
    meta("name", "twitter:card", "summary_large_image"),
    `<link rel="canonical" href="${esc(p.url)}" />`,
    "</head><body>",
    `<p><a href="${esc(p.url)}">${esc(p.title)}</a></p>`,
    "</body></html>",
  ].join("\n");
}
