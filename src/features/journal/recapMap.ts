// Draws the Discord recap's picture: the part of the atlas around where the party is, with a pin
// and the place's name. Drawn here in the poster's browser (the map is on our own site), then
// sent along as a JPEG; the server only checks it and attaches it to the message.
import { cropAround } from "@/domain/mapCrop";
import type { NormPoint } from "@/domain/schema";

const MAP_URL = "/maps/dirge-atlas.jpg";
const OUT = { w: 1000, h: 525 };

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The pinned map as base64 JPEG (no data: prefix), or null if it can't be drawn. */
export async function pinnedMapJpeg(at: NormPoint, label: string): Promise<string | null> {
  try {
    const [img] = await Promise.all([loadImage(MAP_URL), document.fonts?.load("600 30px Cinzel").catch(() => undefined)]);
    const canvas = document.createElement("canvas");
    canvas.width = OUT.w;
    canvas.height = OUT.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const c = cropAround(at, { w: img.naturalWidth, h: img.naturalHeight }, OUT);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, OUT.w, OUT.h);

    // Darken the edges a little so the pin is where the eye goes.
    const shade = ctx.createRadialGradient(c.px, c.py, 60, c.px, c.py, Math.max(OUT.w, OUT.h) * 0.85);
    shade.addColorStop(0, "rgba(20, 16, 10, 0)");
    shade.addColorStop(1, "rgba(20, 16, 10, 0.45)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, OUT.w, OUT.h);

    // The pin: a soft halo, a ring and a forest-green center.
    const halo = ctx.createRadialGradient(c.px, c.py, 0, c.px, c.py, 46);
    halo.addColorStop(0, "rgba(255, 236, 180, 0.75)");
    halo.addColorStop(1, "rgba(255, 236, 180, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(c.px, c.py, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.px, c.py, 14, 0, Math.PI * 2);
    ctx.fillStyle = "#f6efdc";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1f2a22";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.px, c.py, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#3e5a47";
    ctx.fill();

    // The place's name on a parchment tag, above the pin (below it if the pin is near the top).
    const text = label.length > 40 ? `${label.slice(0, 39)}…` : label;
    ctx.font = '600 30px Cinzel, "Trajan Pro", Georgia, serif';
    const tw = ctx.measureText(text).width;
    const w = tw + 36;
    const h = 50;
    const x = Math.min(OUT.w - w - 12, Math.max(12, c.px - w / 2));
    const y = c.py - 34 - h < 12 ? c.py + 34 : c.py - 34 - h;
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = "rgba(246, 239, 220, 0.94)";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(31, 42, 34, 0.5)";
    ctx.stroke();
    ctx.fillStyle = "#1f2a22";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + 18, y + h / 2 + 1);

    const url = canvas.toDataURL("image/jpeg", 0.86);
    return url.slice(url.indexOf(",") + 1);
  } catch {
    return null;
  }
}
