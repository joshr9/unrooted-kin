import { describe, expect, it, vi } from "vitest";
import { handleDdbRequest } from "./ddbProxy";

const stats = (v: number[]) => v.map((value, i) => ({ id: i + 1, value }));
const character = {
  success: true,
  data: { name: "Ash", race: { fullName: "Goliath" }, classes: [{ level: 5, definition: { name: "Barbarian" } }], stats: stats([16, 14, 15, 8, 10, 10]), baseHitPoints: 45 },
};
const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("handleDdbRequest", () => {
  it("answers with the stat block only, cached at the edge", async () => {
    const f = answer(200, character);
    const res = await handleDdbRequest("123", f);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["stats"]);
    expect(body.stats.maxHp).toBe(45 + 2 * 5);
    expect(vi.mocked(f).mock.calls[0]![0]).toBe("https://character-service.dndbeyond.com/character/v5/character/123");
  });

  it("live: current HP, temp HP, death saves and conditions, cached only seconds", async () => {
    const hurt = { ...character, data: { ...character.data, removedHitPoints: 20, temporaryHitPoints: 5, deathSaves: { successCount: 1, failCount: 2, isStabilized: false }, conditions: [{ id: 12, level: null }, { id: 4, level: 2 }, { id: 99 }] } };
    const res = await handleDdbRequest("123", answer(200, hurt), { live: true });
    expect(res.headers.get("cache-control")).toContain("s-maxage=3");
    const { live, stats: s } = await res.json();
    expect(s.maxHp).toBe(55);
    expect(live).toEqual({
      hp: 35,
      maxHp: 55,
      temp: 5,
      deathSaves: { successes: 1, failures: 2, stable: false },
      conditions: [{ name: "Prone" }, { name: "Exhaustion", level: 2 }],
    });
  });

  it("live: never below 0 HP, and a fresh sheet is unhurt", async () => {
    const down = { ...character, data: { ...character.data, removedHitPoints: 500 } };
    expect((await (await handleDdbRequest("1", answer(200, down), { live: true })).json()).live.hp).toBe(0);
    const fresh = (await (await handleDdbRequest("1", answer(200, character), { live: true })).json()).live;
    expect(fresh).toMatchObject({ hp: 55, temp: 0, conditions: [], deathSaves: { successes: 0, failures: 0, stable: false } });
  });

  it("only ever asks D&D Beyond, and only for a number", async () => {
    const f = answer(200, character);
    for (const id of ["", "abc", "1/../2", "https://evil.example", "1234567890123"]) {
      expect((await handleDdbRequest(id, f)).status).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("says why it couldn't read a character", async () => {
    const err = async (f: typeof fetch) => (await (await handleDdbRequest("1", f)).json()).error;
    expect(await err(answer(403, {}))).toBe("private");
    expect(await err(answer(200, { success: false, message: "Character is private" }))).toBe("private");
    expect(await err(answer(404, {}))).toBe("not-found");
    expect(await err(answer(500, {}))).toBe("unreachable");
    expect(await err(answer(200, { data: { something: "else" } }))).toBe("unreadable");
    expect(await err(vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe("unreachable");
  });

  it("answers ?details=1 with descriptions instead of stats", async () => {
    const withText = structuredClone(character) as typeof character & { data: Record<string, unknown> };
    withText.data.actions = { class: [{ name: "Rage", description: "<p>You can imbue yourself with a primal power called [action]Rage[/action].</p>" }] };
    const res = await handleDdbRequest("123", answer(200, withText), { details: true });
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["details"]);
    expect(body.details.actions.rage).toBe("You can imbue yourself with a primal power called Rage.");
  });
});
