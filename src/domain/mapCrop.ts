// Where to cut a picture of the map so a place sits in it, for the Discord recap's pinned map.
// Pure: positions are normalized 0–1 from the top-left, like everywhere else on the map.
import type { NormPoint } from "./schema";

export type Crop = {
  /** The part of the source image to draw, in source pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Where the place lands in the output, in output pixels. */
  px: number;
  py: number;
};

/**
 * A window `span` of the map's width wide, shaped like the output, centered on `p` but kept
 * inside the map (so a place near the edge sits off-center rather than over blank space).
 */
export function cropAround(p: NormPoint, map: { w: number; h: number }, out: { w: number; h: number }, span = 0.6): Crop {
  const sw = Math.min(map.w, map.w * span, (map.h * out.w) / out.h);
  const sh = (sw * out.h) / out.w;
  const x = p.x * map.w;
  const y = p.y * map.h;
  const sx = Math.min(map.w - sw, Math.max(0, x - sw / 2));
  const sy = Math.min(map.h - sh, Math.max(0, y - sh / 2));
  const scale = out.w / sw;
  return { sx, sy, sw, sh, px: (x - sx) * scale, py: (y - sy) * scale };
}
