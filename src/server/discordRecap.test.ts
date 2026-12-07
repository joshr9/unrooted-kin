import { describe, expect, it, vi } from "vitest";
import { handleRecapRequest, parseRecapRequest, recapMessage } from "./discordRecap";

const HOOK = "https://discord.com/api/webhooks/123456/abc-DEF_9";
const ENV = { DISCORD_WEBHOOK_URL: HOOK, SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon" };
const BODY = { campaignId: "c1", episodeId: "ep-45", label: "Session 46", title: "Skyrend falls", summary: "It falls.", place: "Fallcrest" };

const req = (body: unknown = BODY, token: string | null = "tok") =>
  new Request("https://unrootedkin.com/api/discord-recap", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** Supabase answers the editor check with `canEdit`; Discord answers with `discord`. */
function fakeFetch(canEdit: unknown, discord = 200, supabaseStatus = 200) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("/rest/v1/rpc/can_edit_campaign")) return new Response(JSON.stringify(canEdit), { status: supabaseStatus });
    if (u.startsWith(HOOK)) return new Response("{}", { status: discord });
    throw new Error(`unexpected ${u}`);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("Discord recap", () => {
  it("posts for an editor, checked with the caller's own token", async () => {
    const f = fakeFetch(true);
    const res = await handleRecapRequest(req(), ENV, f);
    expect(res.status).toBe(200);
    const [checkUrl, checkInit] = f.mock.calls[0]!;
    expect(String(checkUrl)).toBe("https://x.supabase.co/rest/v1/rpc/can_edit_campaign");
    expect(checkInit.headers.authorization).toBe("Bearer tok");
    expect(JSON.parse(checkInit.body)).toEqual({ p_campaign_id: "c1" });
    const [hookUrl, hookInit] = f.mock.calls[1]!;
    expect(String(hookUrl)).toBe(`${HOOK}?wait=true`);
    const embed = JSON.parse(hookInit.body).embeds[0];
    expect(embed.title).toBe("Skyrend falls");
    expect(embed.url).toBe("https://unrootedkin.com/journal/ep-45");
  });

  it("refuses players who aren't editors, and never reaches Discord", async () => {
    const f = fakeFetch(false);
    expect((await handleRecapRequest(req(), ENV, f)).status).toBe(403);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("asks for a sign-in when there's no token or it has expired", async () => {
    expect((await handleRecapRequest(req(BODY, null), ENV, fakeFetch(true))).status).toBe(401);
    expect((await handleRecapRequest(req(), ENV, fakeFetch({}, 200, 401))).status).toBe(401);
  });

  it("says when Discord isn't set up, or the webhook isn't Discord's", async () => {
    expect((await handleRecapRequest(req(), { ...ENV, DISCORD_WEBHOOK_URL: undefined }, fakeFetch(true))).status).toBe(503);
    expect((await handleRecapRequest(req(), { ...ENV, DISCORD_WEBHOOK_URL: "https://evil.example/hook" }, fakeFetch(true))).status).toBe(503);
  });

  it("reports a failed post", async () => {
    expect((await handleRecapRequest(req(), ENV, fakeFetch(true, 500))).status).toBe(502);
  });

  it("rejects bad or oversized requests", async () => {
    expect((await handleRecapRequest(req("not json"), ENV, fakeFetch(true))).status).toBe(400);
    expect(parseRecapRequest({ ...BODY, title: "" })).toBeNull();
    expect(parseRecapRequest({ ...BODY, episodeId: "../x" })).toBeNull();
    expect(parseRecapRequest({ ...BODY, summary: "x".repeat(3001) })).toBeNull();
    const { place: _, ...noPlace } = BODY;
    expect(parseRecapRequest(noPlace)).toEqual(noPlace);
  });

  it("attaches the pinned map when the poster's browser drew one", async () => {
    const jpeg = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));
    const f = fakeFetch(true);
    expect((await handleRecapRequest(req({ ...BODY, map: jpeg }), ENV, f)).status).toBe(200);
    const form = f.mock.calls[1]![1].body as FormData;
    const payload = JSON.parse(String(form.get("payload_json")));
    expect(payload.embeds[0].image.url).toBe("attachment://where-we-are.jpg");
    expect(payload.attachments).toEqual([{ id: 0, filename: "where-we-are.jpg" }]);
    const file = form.get("files[0]") as File;
    expect([file.name, file.type, file.size]).toEqual(["where-we-are.jpg", "image/jpeg", 7]);
  });

  it("refuses a map that isn't a JPEG or is too big", () => {
    expect(parseRecapRequest({ ...BODY, map: btoa("<svg/>") })).toBeNull();
    expect(parseRecapRequest({ ...BODY, map: "not base64!" })).toBeNull();
    expect(parseRecapRequest({ ...BODY, map: "A".repeat(1_400_004) })).toBeNull();
  });

  it("never pings anyone and links back to the atlas", () => {
    const m = recapMessage({ ...BODY, summary: "@everyone look" }, "https://unrootedkin.com");
    expect(m.allowed_mentions).toEqual({ parse: [] });
    expect(m.embeds[0]!.image.url).toBe("https://unrootedkin.com/maps/dirge-atlas.jpg");
    expect(m.embeds[0]!.fields).toEqual([{ name: "Where we are", value: "Fallcrest", inline: true }]);
  });

  it("lists the session's fights under Fought, within Discord's field limit", () => {
    const fought = "Goblin ×3 (2 defeated) · Luna went down";
    const m = recapMessage(parseRecapRequest({ ...BODY, fought })!, "https://unrootedkin.com");
    expect(m.embeds[0]!.fields).toEqual([
      { name: "Where we are", value: "Fallcrest", inline: true },
      { name: "Fought", value: fought, inline: false },
    ]);
    expect(parseRecapRequest({ ...BODY, fought: "x".repeat(1001) })).toBeNull();
    const { place: _, ...noPlace } = BODY;
    expect(recapMessage(parseRecapRequest(noPlace)!, "https://unrootedkin.com").embeds[0]!.fields).toEqual([]);
  });
});
