// The only place that knows how normalized campaign coordinates become map coordinates.
// Domain data stores {x, y} in [0, 1] from the image's top-left. MapLibre draws an image
// source as a quad in Web-Mercator space, so we lay the artwork out *linearly in Mercator*
// (not in degrees): that keeps pins exactly on the art at every zoom, pitch and size.
import type { NormPoint } from "@/domain/schema";

export type ImageSize = { width: number; height: number };
export type LngLat = [number, number];

/** Mercator height of the artwork (fraction of the world). Small = no wrap-around issues. */
const EXTENT_H = 0.05;

function mercatorBox(size: ImageSize) {
  const h = EXTENT_H;
  const w = Math.min(0.9, h * (size.width / size.height));
  return { x0: 0.5 - w / 2, y0: 0.5 - h / 2, w, h };
}

const toLng = (mx: number) => mx * 360 - 180;
const toLat = (my: number) => (360 / Math.PI) * Math.atan(Math.exp(((180 - my * 360) * Math.PI) / 180)) - 90;
const fromLng = (lng: number) => (lng + 180) / 360;
const fromLat = (lat: number) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;

export function toLngLat(p: NormPoint, size: ImageSize): LngLat {
  const b = mercatorBox(size);
  return [toLng(b.x0 + p.x * b.w), toLat(b.y0 + p.y * b.h)];
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Inverse of `toLngLat`, clamped to the image so pins can't be dropped off the map. */
export function toNorm(ll: { lng: number; lat: number }, size: ImageSize): NormPoint {
  const b = mercatorBox(size);
  return { x: clamp01((fromLng(ll.lng) - b.x0) / b.w), y: clamp01((fromLat(ll.lat) - b.y0) / b.h) };
}

/** Corners for a MapLibre image source: top-left, top-right, bottom-right, bottom-left. */
export function imageCorners(size: ImageSize): [LngLat, LngLat, LngLat, LngLat] {
  return [toLngLat({ x: 0, y: 0 }, size), toLngLat({ x: 1, y: 0 }, size), toLngLat({ x: 1, y: 1 }, size), toLngLat({ x: 0, y: 1 }, size)];
}

/** [[west, south], [east, north]] */
export function imageBounds(size: ImageSize): [LngLat, LngLat] {
  const [tl, , br] = imageCorners(size);
  return [
    [tl[0], br[1]],
    [br[0], tl[1]],
  ];
}

/** The artwork's size as a fraction of the Mercator world (for computing fit zoom). */
export function mercatorSize(size: ImageSize): { w: number; h: number } {
  const b = mercatorBox(size);
  return { w: b.w, h: b.h };
}

/** Round to ~0.01% of the image so saved coordinates stay tidy and stable. */
export function roundNorm(p: NormPoint): NormPoint {
  return { x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 };
}
