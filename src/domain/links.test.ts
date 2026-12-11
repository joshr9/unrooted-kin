import { describe, expect, it } from "vitest";
import { isLegacyMapLink } from "./links";

describe("isLegacyMapLink", () => {
  it("sends map queries on / to the map", () => {
    for (const q of ["?loc=fallcrest", "?journey=1", "?t=through&ep=ep-45", "?map=world", "loc=x"]) expect(isLegacyMapLink(q)).toBe(true);
  });
  it("keeps home for a bare / or unrelated queries", () => {
    for (const q of ["", "?", "?code=abc", "?utm_source=discord"]) expect(isLegacyMapLink(q)).toBe(false);
  });
});
