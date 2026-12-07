// Fetches one public D&D Beyond character and answers with the atlas's stat block only.
// Served by api/ddb/[id].ts on Vercel and by the dev server's /api passthrough (vite.config.ts).
// It can reach exactly one host, takes only a numeric id, holds no keys and writes nothing.
import { statsFromDdb, type SheetFetchError } from "../domain/ddbSheet";
import { detailsFromDdb, modsFromScores } from "../domain/ddbText";
import { liveFromDdb } from "../domain/ddbLive";

const UPSTREAM = "https://character-service.dndbeyond.com/character/v5/character/";

const json = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });
/** `detail` (upstream status or fetch error) is for whoever reads the network log, not the player. */
const fail = (error: SheetFetchError, status: number, detail?: string) => json(detail ? { error, detail } : { error }, status, "no-store");

/**
 * `details`: answer with the descriptions (spells, actions, features, items, weapon properties)
 * instead of the stat block. They're fetched when a sheet is opened, not stored on the character.
 */
export async function handleDdbRequest(id: string, fetchImpl: typeof fetch = fetch, opts: { details?: boolean; live?: boolean } = {}): Promise<Response> {
  if (!/^\d{1,12}$/.test(id)) return fail("bad-id", 400);
  let res: Response;
  try {
    res = await fetchImpl(UPSTREAM + id, { headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(8000) });
  } catch (e) {
    return fail("unreachable", 502, e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : "fetch failed");
  }
  if (res.status === 404) return fail("not-found", 404);
  if (res.status === 401 || res.status === 403) return fail("private", 403);
  if (!res.ok) return fail("unreachable", 502, `upstream ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return fail("unreadable", 502);
  }
  // A private character can come back 200 with success: false.
  if (body && typeof body === "object" && (body as { success?: unknown }).success === false) return fail("private", 403);
  const stats = statsFromDdb(body);
  if (!stats) return fail("unreadable", 502);
  if (opts.details) {
    const details = detailsFromDdb(body, { level: stats.level, proficiency: stats.proficiency, mods: modsFromScores(stats.abilities) });
    if (!details) return fail("unreadable", 502);
    return json({ details }, 200, "public, max-age=0, s-maxage=300, stale-while-revalidate=600");
  }
  // Live: the DM screen polls HP during combat, so answers may be at most a few seconds old.
  if (opts.live) {
    const live = liveFromDdb(body, stats.maxHp);
    if (!live) return fail("unreadable", 502);
    return json({ stats, live }, 200, "public, max-age=0, s-maxage=3");
  }
  // Shared caches keep an answer five minutes, so a table full of refreshes is one request upstream.
  return json({ stats }, 200, "public, max-age=0, s-maxage=300, stale-while-revalidate=600");
}
