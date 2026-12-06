// Unrooted Kin service worker: keeps the atlas usable with bad Wi-Fi at the table.
// - Pages: network first, falling back to the cached app shell.
// - Built assets (/assets/*, hashed), the map art (/maps/*), icons and fonts: cache first.
// Campaign data is not handled here: demo data lives in IndexedDB, and shared data keeps a
// last-loaded copy on the device (see SupabaseRepository).
const VERSION = "uk-v3";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/compass.svg", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const cacheFirst = async (req) => {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") cache.put(req, res.clone());
  return res;
};

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Google Fonts (stylesheet + font files).
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (url.origin !== self.location.origin) return; // Supabase API etc.: never cached here.
  if (url.pathname.startsWith("/api/")) return; // D&D Beyond stats: a failed refresh must say so, not replay an old answer.

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          caches.open(VERSION).then((c) => c.put("/index.html", res.clone()));
          return res;
        })
        .catch(async () => (await caches.match("/index.html")) || (await caches.match("/"))),
    );
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/maps/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  // Anything else from our own origin (logo, manifest…): network first, cached copy offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(async () => (await caches.match(req)) || Response.error()),
  );
});
