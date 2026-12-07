// Vercel Routing Middleware: link-preview crawlers (Discord, iMessage…) get a page of meta tags
// for the exact link they were sent; everyone else passes straight through to the app.
// Runs before the static files, so it also covers "/" (index.html), e.g. /?loc=fallcrest.
import { isLinkBot, linkPreview, previewHtml } from "./src/server/linkPreview";

export const config = { matcher: ["/((?!api/|assets/|maps/|icons/|.*\\.[a-z0-9]+$).*)"] };

export default function middleware(request: Request): Response {
  if (request.method !== "GET" || !isLinkBot(request.headers.get("user-agent"))) {
    return new Response(null, { headers: { "x-middleware-next": "1" } });
  }
  return new Response(previewHtml(linkPreview(new URL(request.url))), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "max-age=3600", vary: "user-agent" },
  });
}
