import { describe, expect, it } from "vitest";
import { joinCodeFromInput, joinCodeFromPath, joinUrl, kinChoices, signInReturnUrl } from "./join";

describe("join links", () => {
  it("reads the code from /join/<code> and nothing else", () => {
    expect(joinCodeFromPath("/join/a1b2c3d4e5f6a7b8c9d0e1f2")).toBe("a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(joinCodeFromPath("/join/a1b2c3d4e5f6a7b8c9d0e1f2/")).toBe("a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(joinCodeFromPath("/join/short")).toBeNull();
    expect(joinCodeFromPath("/join/../../etc")).toBeNull();
    expect(joinCodeFromPath("/journal/ep-01")).toBeNull();
  });

  it("takes a pasted link or bare code", () => {
    const code = "a1b2c3d4e5f6a7b8c9d0e1f2";
    expect(joinCodeFromInput(`https://unrootedkin.com/join/${code}`)).toBe(code);
    expect(joinCodeFromInput(`  unrootedkin.com/join/${code}/ `)).toBe(code);
    expect(joinCodeFromInput(`https://www.unrootedkin.com/join/${code}?utm=x`)).toBe(code);
    expect(joinCodeFromInput(code)).toBe(code);
    expect(joinCodeFromInput("https://unrootedkin.com/")).toBeNull();
    expect(joinCodeFromInput("hello")).toBeNull();
  });

  it("sends a joining player's magic link back to the join page", () => {
    expect(joinUrl("https://unrootedkin.com/", "abc")).toBe("https://unrootedkin.com/join/abc");
    expect(signInReturnUrl("http://localhost:5173", "abc")).toBe("http://localhost:5173/join/abc");
    expect(signInReturnUrl("http://localhost:5173", null)).toBe("http://localhost:5173");
  });

  it("lists free Kin first, alphabetically", () => {
    const list = kinChoices([
      { name: "Luna", claimed: true },
      { name: "Dorian", claimed: false },
      { name: "Amedia", claimed: false },
    ]);
    expect(list.map((c) => c.name)).toEqual(["Amedia", "Dorian", "Luna"]);
  });
});
