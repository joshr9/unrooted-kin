import { describe, expect, it } from "vitest";
import GENERATED from "../data/seed/episodes.generated.json";
import { EPISODE_META } from "../data/seed/episodes.meta";
import { clip, isLinkBot, linkPreview, previewHtml } from "./linkPreview";

const at = (path: string) => linkPreview(new URL(path, "https://unrootedkin.com"));

describe("link previews", () => {
  it("knows Discord's crawler from a person's browser", () => {
    expect(isLinkBot("Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)")).toBe(true);
    expect(isLinkBot("facebookexternalhit/1.1 Facebot Twitterbot/1.0")).toBe(true); // iMessage
    expect(isLinkBot("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15")).toBe(false);
    expect(isLinkBot(null)).toBe(false);
  });

  it("numbers sessions in source order, like the journal and the Discord recap", () => {
    const order = (GENERATED as { id: string; order: number }[]).map((g) => g.id);
    expect(Object.keys(EPISODE_META)).toEqual(order);
    const p = at("/journal/ep-45");
    expect(p.title).toBe(`Session ${order.indexOf("ep-45") + 1}: ${EPISODE_META["ep-45"]!.title} — Unrooted Kin`);
    expect(p.description.length).toBeGreaterThan(0);
  });

  it("previews places, characters and lore from the seed", () => {
    expect(at("/?loc=fallcrest").title).toBe("Fallcrest — Unrooted Kin");
    expect(at("/map?loc=fallcrest").title).toBe("Fallcrest — Unrooted Kin");
    expect(at("/characters/ash").title).toBe("Ash — Unrooted Kin");
    expect(at("/characters/ash").description).toMatch(/^One of the Unrooted Kin · /);
    expect(at("/lore/mystery-hollow-king").description).toMatch(/^Mystery · /);
  });

  it("falls back to the site-wide preview for anything it doesn't know", () => {
    for (const path of ["/", "/?loc=nowhere", "/settings", "/session"]) {
      expect(at(path).title).toBe("Unrooted Kin — Dirge campaign atlas");
    }
    expect(at("/journal/ep-999").title).toBe("The Journal — Unrooted Kin");
  });

  it("points at the map image on the same site and the exact link", () => {
    const p = linkPreview(new URL("https://preview.example.app/characters/ash"));
    expect(p.image).toBe("https://preview.example.app/maps/dirge-atlas.jpg");
    expect(p.url).toBe("https://preview.example.app/characters/ash");
  });

  it("clips long text on a word", () => {
    const out = clip("word ".repeat(100), 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith("word…")).toBe(true);
    expect(clip("short")).toBe("short");
  });

  it("escapes text into the meta tags", () => {
    const html = previewHtml({ title: `"Q" <b>&`, description: "d", image: "https://x/i.jpg", url: "https://x/" });
    expect(html).toContain('content="&quot;Q&quot; &lt;b&gt;&amp;"');
    expect(html).not.toContain("<b>");
  });
});
