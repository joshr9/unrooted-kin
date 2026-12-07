import { describe, expect, it } from "vitest";
import { cropAround } from "./mapCrop";

const MAP = { w: 1448, h: 1086 };
const OUT = { w: 1000, h: 525 };

describe("map crop for the recap", () => {
  it("centers the place when there's room", () => {
    const c = cropAround({ x: 0.5, y: 0.5 }, MAP, OUT);
    expect(c.sw).toBeCloseTo(868.8);
    expect(c.sh / c.sw).toBeCloseTo(OUT.h / OUT.w);
    expect([c.px, c.py]).toEqual([500, 262.5]);
  });

  it("stays inside the map near an edge, moving the pin off-center instead", () => {
    const c = cropAround({ x: 0.02, y: 0.98 }, MAP, OUT);
    expect([c.sx, c.sy + c.sh]).toEqual([0, MAP.h]);
    expect(c.px).toBeLessThan(100);
    expect(c.py).toBeGreaterThan(450);
    expect(c.py).toBeLessThanOrEqual(OUT.h);
  });
});
