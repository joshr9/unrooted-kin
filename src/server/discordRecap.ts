// Posts an episode recap to the party's Discord channel. Served by api/discord-recap.ts on Vercel
// and by the dev server's /api passthrough (vite.config.ts).
// The webhook URL is a server-only secret (DISCORD_WEBHOOK_URL): anyone holding it can post to
// the channel, so it never reaches the browser. Only an owner or editor of the campaign may post;
// that is checked against Supabase with the caller's own sign-in token.

export type RecapEnv = {
  DISCORD_WEBHOOK_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
};

export type RecapRequest = {
  campaignId: string;
  episodeId: string;
  /** "Episode 46" */
  label: string;
  title: string;
  summary: string;
  /** Where the party was, if known. */
  place?: string;
  /** The session's saved fights, one line each ("Goblin ×3 (2 defeated) · Luna went down"). */
  fought?: string;
  /** A JPEG of the map around that place with a pin, drawn by the poster's browser. */
  map?: Uint8Array;
};

/** The map picture's file name in the Discord message. */
export const MAP_FILE = "where-we-are.jpg";
/** Base64 of at most ~1 MB of JPEG. */
const MAX_MAP_BASE64 = 1_400_000;

/** A base64 JPEG, or null if it's anything else. */
export function decodeJpeg(b64: unknown): Uint8Array | null {
  if (typeof b64 !== "string" || !b64 || b64.length > MAX_MAP_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    return null;
  }
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
}

export type RecapError = "not-configured" | "bad-request" | "signed-out" | "not-an-editor" | "discord-failed";

const FOREST = 0x3e5a47;
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (error: RecapError, status: number) => json({ error }, status);

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

/** The request body, or null if anything is missing or oversized. */
export function parseRecapRequest(body: unknown): RecapRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const campaignId = str(b.campaignId, 64);
  const episodeId = str(b.episodeId, 120);
  const label = str(b.label, 40);
  const title = str(b.title, 200);
  const summary = b.summary === "" ? "" : str(b.summary, 3000);
  const place = b.place == null || b.place === "" ? undefined : str(b.place, 120);
  // Discord caps a field at 1024 characters.
  const fought = b.fought == null || b.fought === "" ? undefined : str(b.fought, 1000);
  const map = b.map == null || b.map === "" ? undefined : decodeJpeg(b.map);
  if (!campaignId || !episodeId || !label || !title || summary === null || place === null || fought === null || map === null) return null;
  if (!/^[\w-]+$/.test(episodeId)) return null;
  return { campaignId, episodeId, label, title, summary, ...(place ? { place } : {}), ...(fought ? { fought } : {}), ...(map ? { map } : {}) };
}

/** The Discord message: one card that links back to the episode. */
export function recapMessage(r: RecapRequest, origin: string) {
  const url = `${origin}/journal/${encodeURIComponent(r.episodeId)}`;
  return {
    username: "Unrooted Kin",
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        author: { name: `Previously on Unrooted Kin · ${r.label}` },
        title: r.title,
        url,
        description: r.summary || undefined,
        color: FOREST,
        fields: [
          ...(r.place ? [{ name: "Where we are", value: r.place, inline: true }] : []),
          ...(r.fought ? [{ name: "Fought", value: r.fought, inline: false }] : []),
        ],
        // The pinned map travels with the message; without one, the whole atlas.
        image: { url: r.map ? `attachment://${MAP_FILE}` : `${origin}/maps/dirge-atlas.jpg` },
        footer: { text: "Read the full session in the atlas" },
      },
    ],
    ...(r.map ? { attachments: [{ id: 0, filename: MAP_FILE }] } : {}),
  };
}

export async function handleRecapRequest(request: Request, env: RecapEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const { DISCORD_WEBHOOK_URL: hook, SUPABASE_URL: sb, SUPABASE_ANON_KEY: anon } = env;
  if (!hook || !WEBHOOK.test(hook) || !sb || !anon) return fail("not-configured", 503);

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return fail("signed-out", 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("bad-request", 400);
  }
  const recap = parseRecapRequest(body);
  if (!recap) return fail("bad-request", 400);

  // Asked as the caller: the database answers from their own membership.
  const check = await fetchImpl(`${sb.replace(/\/$/, "")}/rest/v1/rpc/can_edit_campaign`, {
    method: "POST",
    headers: { apikey: anon, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ p_campaign_id: recap.campaignId }),
  }).catch(() => null);
  if (!check) return fail("discord-failed", 502);
  if (check.status === 401) return fail("signed-out", 401);
  if (!check.ok || (await check.json().catch(() => false)) !== true) return fail("not-an-editor", 403);

  const origin = new URL(request.url).origin;
  const message = JSON.stringify(recapMessage(recap, origin));
  let init: RequestInit = { method: "POST", headers: { "content-type": "application/json" }, body: message };
  if (recap.map) {
    const form = new FormData();
    form.append("payload_json", message);
    form.append("files[0]", new Blob([recap.map.slice().buffer as ArrayBuffer], { type: "image/jpeg" }), MAP_FILE);
    init = { method: "POST", body: form };
  }
  const posted = await fetchImpl(`${hook}?wait=true`, init).catch(() => null);
  if (!posted?.ok) return fail("discord-failed", 502);
  return json({ ok: true }, 200);
}
