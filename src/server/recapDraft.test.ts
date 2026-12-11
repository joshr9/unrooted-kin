import { describe, expect, it, vi } from "vitest";
import { cleanDraft, draftPrompt, handleDraftRequest, parseDraftRequest, type DraftOutput, type DraftRequest } from "./recapDraft";

const ENV = { ANTHROPIC_API_KEY: "sk-test", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon" };
const BODY: DraftRequest = {
  campaignId: "c1",
  sentences: ["Ashe woke in the stables of New Dark.", "Talan led them to the Smoke Wood.", "Amedia warned them about Solarae.", "They reached Tinsleville at dusk."],
  places: [{ id: "new-dark", name: "New Dark" }, { id: "smoke-wood", name: "The Smoke Wood" }, { id: "solarae", name: "Solarae" }],
  people: [{ id: "ash", name: "Ash", aliases: ["Ashe"] }, { id: "amedia", name: "Amedia" }],
  lore: [{ id: "embershards", name: "The Embershards" }],
  candidates: ["Ashe", "Talan", "Tinsleville"],
};
const OUT: DraftOutput = {
  title: "The road to Tinsleville",
  recap: "Ash woke hungover in New Dark. Talan led the party through the Smoke Wood to Tinsleville.",
  route: [
    { placeId: "new-dark", sentence: 0 },
    { placeId: "smoke-wood", sentence: 1 },
    { placeId: "smoke-wood", sentence: 1 },
    { placeId: "fallcrest", sentence: 2 },
    { placeId: "new:Tinsleville", sentence: 99 },
  ],
  people: ["ash", "new:Talan", "new:Ashe", "grace"],
  newNames: [
    { name: "ashe", kind: "character", sameAs: "ash" },
    { name: "Talan", kind: "character", sameAs: null },
    { name: "Tinsleville", kind: "place", sameAs: null },
    { name: "Invented", kind: "place", sameAs: null },
  ],
  lore: [{ loreId: "embershards", beat: "Talan will lead them." }, { loreId: "made-up", beat: "x" }],
  moments: [
    { kind: "event", title: "A hungover morning", summary: "Ash woke among the pigs.", placeId: "new-dark", characterIds: ["new:Ashe", "grace"], sentences: [0, 0, 9] },
    { kind: "departure", title: "Into town", summary: "", placeId: "new:Talan", characterIds: ["new:Talan"], sentences: [3, -1] },
  ],
};

const req = (body: unknown = BODY, token: string | null = "tok") =>
  new Request("https://unrootedkin.com/api/recap-draft", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const editor = (canEdit: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(canEdit), { status })) as unknown as typeof fetch;

describe("Claude's episode sort", () => {
  it("sorts for an editor", async () => {
    const ask = vi.fn(async () => OUT);
    const res = await handleDraftRequest(req(), ENV, ask, editor(true));
    expect(res.status).toBe(200);
    expect(ask).toHaveBeenCalledWith("sk-test", BODY);
    expect((await res.json()).title).toBe("The road to Tinsleville");
  });

  it("keeps only known ids, real candidates and real sentence numbers", () => {
    const d = cleanDraft(OUT, BODY);
    // Unknown place dropped, repeated stop collapsed, new place kept, bad sentence nulled.
    expect(d.route).toEqual([
      { placeId: "new-dark", sentence: 0 },
      { placeId: "smoke-wood", sentence: 1 },
      { placeId: "new:Tinsleville", sentence: null },
    ]);
    // "Ashe" is Ash; "grace" isn't in the campaign.
    expect(d.people).toEqual(["ash", "new:Talan"]);
    expect(d.newNames).toEqual([
      { name: "Ashe", kind: "ignore", sameAs: "ash" },
      { name: "Talan", kind: "character", sameAs: null },
      { name: "Tinsleville", kind: "place", sameAs: null },
    ]);
    expect(d.lore).toEqual([{ loreId: "embershards", beat: "Talan will lead them." }]);
    expect(d.moments[0]).toMatchObject({ placeId: "new-dark", characterIds: ["ash"], sentences: [0] });
    // A person can't be a place.
    expect(d.moments[1]).toMatchObject({ placeId: null, characterIds: ["new:Talan"], sentences: [3] });
  });

  it("never asks Claude for someone who can't edit, or without a key", async () => {
    const ask = vi.fn(async () => OUT);
    expect((await handleDraftRequest(req(), ENV, ask, editor(false))).status).toBe(403);
    expect((await handleDraftRequest(req(), ENV, ask, editor(null, 401))).status).toBe(401);
    expect((await handleDraftRequest(req(BODY, null), ENV, ask, editor(true))).status).toBe(401);
    expect((await handleDraftRequest(req(), { ...ENV, ANTHROPIC_API_KEY: undefined }, ask, editor(true))).status).toBe(503);
    expect(ask).not.toHaveBeenCalled();
  });

  it("reports a refusal or a failed call without leaking details", async () => {
    const refused = await handleDraftRequest(req(), ENV, async () => null, editor(true));
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({ error: "refused" });
    const failed = await handleDraftRequest(req(), ENV, async () => { throw new Error("secret detail"); }, editor(true));
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain("secret");
  });

  it("rejects malformed or oversized requests", () => {
    expect(parseDraftRequest(BODY)).toEqual(BODY);
    expect(parseDraftRequest({ ...BODY, sentences: [] })).toBeNull();
    expect(parseDraftRequest({ ...BODY, sentences: ["x".repeat(100_001)] })).toBeNull();
    expect(parseDraftRequest({ ...BODY, places: [{ id: "a" }] })).toBeNull();
    expect(parseDraftRequest({ ...BODY, campaignId: "" })).toBeNull();
  });

  it("gives Claude the campaign, the candidates and numbered notes", () => {
    const p = draftPrompt(BODY);
    expect(p).toContain("- ash: Ash (also: Ashe)");
    expect(p).toContain("<candidates>\n- Ashe\n- Talan\n- Tinsleville\n</candidates>");
    expect(p).toContain("[2] Amedia warned them about Solarae.");
  });

  it("caps lengths", () => {
    expect(cleanDraft({ ...OUT, title: "t".repeat(300) }, BODY).title.length).toBe(120);
  });
});
