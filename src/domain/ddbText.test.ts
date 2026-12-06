import { describe, expect, it } from "vitest";
import { detailKey, detailsFromDdb, fillTemplates, htmlToText, modsFromScores } from "./ddbText";

const ctx = { level: 10, proficiency: 4, mods: modsFromScores({ str: 18, dex: 14, con: 18, int: 8, wis: 14, cha: 18 }) };

describe("htmlToText", () => {
  it("keeps paragraphs, lists and table rows, and drops D&D Beyond's markup", () => {
    const html =
      "<p>As a [action]Bonus Action[/action], you gain the [condition]Invisible[/condition] condition.</p>\r\n" +
      "<p><strong><em>Using a Higher-Level Spell Slot.</em></strong> One more creature&nbsp;per level &mdash; easy.</p>" +
      "<ul><li>First</li><li>Second</li></ul>" +
      "<table><caption>Oath Spells</caption><thead><tr><th>Level</th><th>Spells</th></tr></thead><tbody><tr><td>3</td><td>Bane, Hunter&rsquo;s Mark</td></tr></tbody></table>";
    expect(htmlToText(html)).toBe(
      [
        "As a Bonus Action, you gain the Invisible condition.",
        "Using a Higher-Level Spell Slot. One more creature per level — easy.",
        "• First",
        "• Second",
        "Oath Spells",
        "Level — Spells",
        "3 — Bane, Hunter’s Mark",
      ].join("\n\n"),
    );
  });
});

describe("fillTemplates", () => {
  it("fills the placeholders D&D Beyond uses", () => {
    expect(fillTemplates("{{5*classlevel}} HP", ctx)).toBe("50 HP");
    expect(fillTemplates("DC {{savedc:cha}}", ctx)).toBe("DC 16");
    expect(fillTemplates("{{1+modifier:cha@min:1#unsigned}} dice", ctx)).toBe("5 dice");
    expect(fillTemplates("{{modifier:int#min:1,unsigned}}", ctx)).toBe("1");
    expect(fillTemplates("{{modifier:cha@min:1#signed}}", ctx)).toBe("+4");
    expect(fillTemplates("{{proficiency}}", ctx)).toBe("4");
    expect(fillTemplates("{{(classlevel+1)/2@rounddown}}", ctx)).toBe("5");
    expect(fillTemplates("a {{scalevalue}}-ft. aura", { ...ctx, scale: 10 })).toBe("a 10-ft. aura");
    expect(fillTemplates("deal {{scalevalue}} damage", { ...ctx, scale: "2d6" })).toBe("deal 2d6 damage");
  });

  it("drops what it can't work out instead of showing braces", () => {
    expect(fillTemplates("uses {{scalevalue}} times", ctx)).toBe("uses times");
    expect(fillTemplates("{{mystery:thing}} and {{1/0}}", ctx)).toBe(" and ");
  });
});

describe("detailsFromDdb", () => {
  const raw = {
    data: {
      name: "Dorian",
      classes: [
        {
          level: 10,
          classFeatures: [
            { definition: { id: 1, name: "Aura of Protection", requiredLevel: 6, description: "<p>A {{scalevalue}}-foot aura: +{{modifier:cha@min:1}} to saves.</p>" }, levelScale: { fixedValue: 10 } },
            { definition: { id: 2, name: "Aura of Devotion", requiredLevel: 18, description: "<p>Too high.</p>" } },
          ],
        },
      ],
      actions: { class: [{ name: "Lay On Hands: Healing Pool", componentId: 1, snippet: "Restore {{5*classlevel}} HP." }, null] },
      classSpells: [{ spells: [{ definition: { name: "Bless", description: "<p>Add 1d4.</p>" } }] }],
      spells: { feat: [{ definition: { name: "Fire Bolt", description: "<p>Hurl a mote of fire.</p>" } }], item: null },
      inventory: [
        { equipped: true, definition: { name: "Bloodlick", description: "<p>Drinks deep.</p>", properties: [{ name: "Finesse", description: "Use Str or Dex." }] } },
        { equipped: false, definition: { name: "Longsword, +1", description: "<p>Not worn.</p>" } },
      ],
    },
  };

  it("keys every description by name, with placeholders filled from the character", () => {
    const d = detailsFromDdb(raw, ctx)!;
    expect(d.features[detailKey("Aura of Protection")]).toBe("A 10-foot aura: +4 to saves.");
    expect(d.features[detailKey("Aura of Devotion")]).toBeUndefined();
    expect(d.actions[detailKey("Lay On Hands: Healing Pool")]).toBe("Restore 50 HP.");
    expect(d.spells.bless).toBe("Add 1d4.");
    expect(d.spells["fire bolt"]).toBe("Hurl a mote of fire.");
    expect(d.items.bloodlick).toBe("Drinks deep.");
    expect(d.items["longsword, +1"]).toBeUndefined();
    expect(d.properties.finesse).toBe("Use Str or Dex.");
    expect(detailKey("Paladin’s Smite")).toBe("paladin's smite");
    expect(detailsFromDdb({ success: false }, ctx)).toBeNull();
  });
});
