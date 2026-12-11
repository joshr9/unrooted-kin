import { describe, expect, it } from "vitest";
import dorian from "./fixtures/ddb-dorian.json";
import { classLine, isSheetStale, parseDdbLink, proficiencyFor, SHEET_VERSION, statsFromDdb, updatedAgo } from "./ddbSheet";

// Shaped like D&D Beyond's character data (only the parts the atlas reads).
const stats = (v: number[]) => v.map((value, i) => ({ id: i + 1, name: null, value }));
const nulls = () => [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: null, value: null }));
const paladin = {
  id: 1,
  success: true,
  data: {
    id: 123456,
    name: "Dorian ",
    race: { fullName: "Human", baseRaceName: "Human", weightSpeeds: { normal: { walk: 30 } } },
    classes: [
      { level: 10, isStartingClass: true, definition: { name: "Paladin", hitDice: 10 }, subclassDefinition: { name: "Oath of Vengeance" } },
    ],
    stats: stats([15, 10, 14, 8, 12, 15]),
    bonusStats: nulls(),
    overrideStats: nulls(),
    modifiers: {
      race: [
        { type: "bonus", subType: "strength-score", value: 1 },
        { type: "bonus", subType: "charisma-score", value: 1 },
      ],
      class: [{ type: "bonus", subType: "strength-score", value: 2 }],
      background: [],
      item: [],
      feat: [],
      condition: [],
    },
    baseHitPoints: 84,
    bonusHitPoints: null,
    overrideHitPoints: null,
    characterValues: [],
    inventory: [
      { equipped: true, definition: { name: "Plate", armorTypeId: 3, armorClass: 18, grantedModifiers: [] } },
      { equipped: true, definition: { name: "Shield", armorTypeId: 4, armorClass: 2, grantedModifiers: [] } },
      { equipped: false, definition: { name: "Chain Mail", armorTypeId: 3, armorClass: 16, grantedModifiers: [] } },
      { equipped: true, definition: { name: "Longsword", grantedModifiers: [] } },
    ],
    decorations: { avatarUrl: "https://www.dndbeyond.com/avatars/1/2.jpeg" },
  },
};

describe("parseDdbLink", () => {
  it("reads the character id from the links D&D Beyond hands out", () => {
    expect(parseDdbLink("https://www.dndbeyond.com/characters/123456")).toBe("123456");
    expect(parseDdbLink("  www.dndbeyond.com/characters/123456/AbCdEf ")).toBe("123456");
    expect(parseDdbLink("dndbeyond.com/characters/42")).toBe("42");
    expect(parseDdbLink("https://www.dndbeyond.com/profile/someone/characters/777")).toBe("777");
  });

  it("refuses anything that isn't a D&D Beyond character", () => {
    expect(parseDdbLink("")).toBeNull();
    expect(parseDdbLink("https://evil.example/characters/123")).toBeNull();
    expect(parseDdbLink("https://dndbeyond.com.evil.example/characters/123")).toBeNull();
    expect(parseDdbLink("https://www.dndbeyond.com/characters")).toBeNull();
    expect(parseDdbLink("https://www.dndbeyond.com/characters/abc")).toBeNull();
    expect(parseDdbLink("not a link")).toBeNull();
  });
});

describe("statsFromDdb", () => {
  it("summarizes a plain character", () => {
    const s = statsFromDdb(paladin)!;
    expect(s.name).toBe("Dorian");
    expect(s.species).toBe("Human");
    expect(classLine(s)).toBe("Paladin 10");
    expect(s.classes[0]!.subclass).toBe("Oath of Vengeance");
    expect(s.level).toBe(10);
    expect(s.abilities).toEqual({ str: 18, dex: 10, con: 14, int: 8, wis: 12, cha: 16 });
    expect(s.maxHp).toBe(84 + 2 * 10);
    expect(s.ac).toBe(20);
    expect(s.speed).toBe(30);
    expect(s.proficiency).toBe(4);
    expect(s.avatarUrl).toMatch(/^https:/);
  });

  it("applies overrides, set-items and per-level HP", () => {
    const d = structuredClone(paladin.data);
    d.overrideStats[0]!.value = 19 as never;
    d.inventory.push({ equipped: true, definition: { id: 5, name: "Amulet of Health" } } as never);
    d.modifiers.item.push({ type: "set", subType: "constitution-score", value: 19, componentId: 5 } as never);
    d.modifiers.feat.push({ type: "bonus", subType: "hit-points-per-level", value: 2 } as never);
    const s = statsFromDdb({ data: d })!;
    expect(s.abilities.str).toBe(19);
    expect(s.abilities.con).toBe(19);
    expect(s.maxHp).toBe(84 + 4 * 10 + 2 * 10);
    d.overrideHitPoints = 100 as never;
    expect(statsFromDdb(d)!.maxHp).toBe(100);
  });

  it("adds flat magic AC from equipped items, and leaves the rest to the sheet", () => {
    const magic = structuredClone(paladin.data);
    magic.inventory[0]!.definition = { ...magic.inventory[0]!.definition, id: 77 } as never;
    magic.modifiers.item.push({ type: "bonus", subType: "armor-class", value: 1, componentId: 77 } as never);
    expect(statsFromDdb(magic)!.ac).toBe(21);
    const defense = structuredClone(paladin.data);
    defense.modifiers.class.push({ type: "bonus", subType: "armored-armor-class", value: 1 });
    expect(statsFromDdb(defense)!.ac).toBeNull();
    const unarmored = structuredClone(paladin.data);
    unarmored.inventory = [];
    expect(statsFromDdb(unarmored)!.ac).toBe(10);
    const light = structuredClone(paladin.data);
    light.stats[1]!.value = 16;
    light.inventory = [{ equipped: true, definition: { name: "Studded", armorTypeId: 1, armorClass: 12, grantedModifiers: [] } }];
    expect(statsFromDdb(light)!.ac).toBe(15);
  });

  it("works out Unarmored Defense, AC typed into the sheet and AC floors", () => {
    // Barbarian: 10 + Dex + Con, shield allowed.
    const barb = structuredClone(paladin.data);
    barb.stats = stats([16, 16, 17, 9, 7, 10]);
    barb.modifiers.class.push({ type: "set", subType: "unarmored-armor-class", value: null, statId: 3 } as never);
    barb.inventory = [];
    expect(statsFromDdb(barb)!.ac).toBe(16);
    barb.inventory = [{ equipped: true, definition: { name: "Shield", armorTypeId: 4, armorClass: 2, grantedModifiers: [] } }];
    expect(statsFromDdb(barb)!.ac).toBe(18);
    // Monk: 10 + Dex + Wis, but not with a shield.
    const monk = structuredClone(paladin.data);
    monk.stats = stats([10, 16, 10, 10, 16, 10]);
    monk.modifiers.class.push({ type: "set", subType: "unarmored-armor-class", value: null, statId: 5 } as never);
    monk.inventory = [];
    expect(statsFromDdb(monk)!.ac).toBe(16);
    monk.inventory = [{ equipped: true, definition: { name: "Shield", armorTypeId: 4, armorClass: 2, grantedModifiers: [] } }];
    expect(statsFromDdb(monk)!.ac).toBe(15);
    // Light armor 12 + Dex 1, a magic bonus typed into the sheet, and a floor of 16.
    const caster = structuredClone(paladin.data);
    caster.stats = stats([8, 13, 15, 14, 17, 17]);
    caster.inventory = [{ equipped: true, definition: { name: "Leather", armorTypeId: 1, armorClass: 12, grantedModifiers: [] } }];
    caster.characterValues = [{ typeId: 2, value: 2 }] as never;
    expect(statsFromDdb(caster)!.ac).toBe(15);
    caster.modifiers.feat.push({ type: "set", subType: "armor-class", value: 16 } as never);
    expect(statsFromDdb(caster)!.ac).toBe(16);
    // An override on the sheet wins; a base-armor override is left to the sheet.
    caster.characterValues = [{ typeId: 1, value: 19 }] as never;
    expect(statsFromDdb(caster)!.ac).toBe(19);
    caster.characterValues = [{ typeId: 4, value: 14 }] as never;
    expect(statsFromDdb(caster)!.ac).toBeNull();
  });

  it("ignores item modifiers from things carried but not worn or attuned", () => {
    const d = structuredClone(paladin.data);
    d.inventory.push(
      { equipped: false, definition: { id: 4706, name: "Potion of Hill Giant Strength" } } as never,
      { equipped: true, isAttuned: false, definition: { id: 9, name: "Amulet of Health", canAttune: true } } as never,
    );
    d.modifiers.item.push(
      { type: "set", subType: "strength-score", value: 21, componentId: 4706 } as never,
      { type: "set", subType: "constitution-score", value: 19, componentId: 9 } as never,
    );
    const s = statsFromDdb(d)!;
    expect(s.abilities.str).toBe(18);
    expect(s.abilities.con).toBe(14);
    (d.inventory.at(-1) as unknown as { isAttuned: boolean }).isAttuned = true;
    expect(statsFromDdb(d)!.abilities.con).toBe(19);
  });

  it("reads a real D&D Beyond character (Dorian, trimmed)", () => {
    // Checked against the live sheet: potions in the pack don't count; Shadow Stalker (+1) and a +3 shield do.
    const s = statsFromDdb(dorian)!;
    expect(s.name).toBe("Dorian Bane");
    expect(classLine(s)).toBe("Paladin 10");
    expect(s.classes[0]!.subclass).toBe("Oath of Vengeance");
    expect(s.abilities).toEqual({ str: 18, dex: 14, con: 18, int: 8, wis: 14, cha: 18 });
    expect(s.maxHp).toBe(104);
    expect(s.ac).toBe(22);
    expect(s.speed).toBe(30);
    expect(s.proficiency).toBe(4);
  });

  it("works out Dorian's combat numbers and features", () => {
    const s = statsFromDdb(dorian)!;
    // Aura of Protection adds his Cha modifier (+4) to every save.
    const save = Object.fromEntries(s.saves.map((v) => [v.ability, [v.mod, v.prof]]));
    expect(save).toEqual({ str: [8, false], dex: [6, false], con: [12, true], int: [3, false], wis: [10, true], cha: [12, true] });
    const skill = Object.fromEntries(s.skills.map((k) => [k.name, [k.mod, k.prof]]));
    expect(s.skills).toHaveLength(18);
    expect(skill.Intimidation).toEqual([8, "proficient"]);
    expect(skill.Stealth).toEqual([6, "proficient"]);
    expect(skill.Arcana).toEqual([3, "proficient"]);
    expect(skill.Athletics).toEqual([4, "none"]);
    expect(s.initiative).toBe(2);
    expect(s.passivePerception).toBe(12);
    expect(s.spellcasting).toEqual([{ className: "Paladin", ability: "cha", dc: 16, attack: 8 }]);
    expect(s.spellSlots).toEqual([4, 3, 2]);
    const names = s.features.map((f) => f.name);
    expect(names).toContain("Lay On Hands");
    expect(names).toContain("Aura of Protection");
    expect(names).toContain("Vow of Enmity");
    expect(names.some((n) => /ability score|core paladin|subclass|spellcasting/i.test(n))).toBe(false);
  });

  it("lists Dorian's attacks, actions and spells", () => {
    const s = statsFromDdb(dorian)!;
    expect(s.attacksPerAction).toBe(2);
    // Matches the Actions tab on his D&D Beyond sheet, row for row.
    expect(s.attacks.map((a) => [a.name, a.toHit, a.damage])).toEqual([
      ["Venomtip", 10, "1d4+7 piercing"],
      ["Captain's Cutlass of Command", 10, "1d8+7 piercing"], // customized on the sheet: +1 hit, +1 damage
      ["Bloodlick", 10, "1d4+7 piercing + 1d4 necrotic"],
      ["Echo Forged Dagger", 10, "1d4+7 piercing"],
      ["Fire Bolt", 8, "2d10 fire"],
      ["Ice Knife", 8, "1d10 piercing"],
      ["Ray of Frost", 8, "2d8 cold"],
      ["Unarmed Strike", 9, "5 bludgeoning"],
    ]);
    expect(s.attacks[0]!.range).toBe("5 ft. · thrown 20/60");
    const act = Object.fromEntries(s.actions.map((a) => [a.name, a]));
    expect(act["Lay On Hands: Healing Pool"]).toMatchObject({ kind: "bonus", uses: 50, reset: "Long Rest" });
    expect(act["Channel Divinity"]).toMatchObject({ kind: "action", uses: 2, reset: "Long Rest" });
    expect(act["Relentless Avenger"]).toMatchObject({ kind: "reaction", uses: null });
    expect(act["Luck Points"]).toMatchObject({ uses: 4 });
    const sp = Object.fromEntries(s.spells.map((x) => [x.name, x]));
    expect(sp.Bless).toMatchObject({ level: 1, source: "class", time: "1 action", range: "30 ft.", duration: "1 min", concentration: true });
    expect(sp["Hold Person"]).toMatchObject({ source: "always", roll: "Wis save" });
    expect(sp["Fire Bolt"]).toMatchObject({ level: 0, source: "feat", roll: "attack" });
    expect(sp["Divine Smite"]).toMatchObject({ time: "1 bonus action", free: { uses: 1, reset: "Long Rest" } });
    expect(sp["Crusader's Mantle"]!.range).toBe("Self (30-ft. emanation)");
    expect(s.spells.filter((x) => x.name === "Divine Smite")).toHaveLength(1);
    // Spells from items only while the item is equipped.
    expect(sp["Scorching Ray"]).toBeUndefined();
    expect(s.spells.map((x) => x.level)).toEqual([...s.spells.map((x) => x.level)].sort((a, b) => a - b));
  });

  it("counts expertise, Jack of All Trades and conditional bonuses the way the sheet does", () => {
    const d = structuredClone(paladin.data);
    d.modifiers.class.push(
      { type: "expertise", subType: "stealth", value: null } as never,
      { type: "half-proficiency", subType: "ability-checks", value: null } as never,
      { type: "bonus", subType: "saving-throws", value: 1, restriction: "against spells" } as never,
    );
    const s = statsFromDdb(d)!;
    expect(s.skills.find((k) => k.name === "Stealth")).toMatchObject({ mod: 0 + 8, prof: "expertise" });
    expect(s.skills.find((k) => k.name === "Nature")).toMatchObject({ mod: -1 + 2, prof: "half" });
    // The sheet doesn't add Jack of All Trades to initiative.
    expect(s.initiative).toBe(0);
    expect(s.saves.find((v) => v.ability === "dex")!.mod).toBe(0);
  });

  it("orders multiclass by the starting class and rejects things that aren't characters", () => {
    const d = structuredClone(paladin.data);
    d.classes = [
      { level: 2, isStartingClass: false, definition: { name: "Warlock", hitDice: 8 }, subclassDefinition: null as never },
      { level: 3, isStartingClass: true, definition: { name: "Rogue", hitDice: 8 }, subclassDefinition: null as never },
    ];
    const s = statsFromDdb(d)!;
    expect(classLine(s)).toBe("Rogue 3 / Warlock 2");
    expect(s.proficiency).toBe(proficiencyFor(5));
    expect(statsFromDdb(null)).toBeNull();
    expect(statsFromDdb({ success: false, message: "Character is private" })).toBeNull();
    expect(statsFromDdb({ data: { name: "x" } })).toBeNull();
  });

  it("drops avatars that aren't https", () => {
    const d = structuredClone(paladin.data);
    d.decorations.avatarUrl = "javascript:alert(1)";
    expect(statsFromDdb(d)!.avatarUrl).toBeNull();
  });
});

it("knows when stats are a day old", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const at = (fetchedAt: string | null, version: number | null = SHEET_VERSION) => ({ fetchedAt, version });
  expect(isSheetStale(at(null), now)).toBe(true);
  expect(isSheetStale(at("2026-12-06T00:00:00Z"), now)).toBe(false);
  expect(isSheetStale(at("2026-12-05T11:00:00Z"), now)).toBe(true);
  expect(isSheetStale(at("garbage"), now)).toBe(true);
  // Read by older code: stale however recent, so a fix to the reading reaches saved sheets.
  expect(isSheetStale(at("2026-12-06T11:59:00Z", null), now)).toBe(true);
  expect(isSheetStale(at("2026-12-06T11:59:00Z", SHEET_VERSION - 1), now)).toBe(true);
  expect(isSheetStale({ fetchedAt: "2026-12-06T11:59:00Z" }, now)).toBe(true);
});

it("says how old the stats are", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  expect(updatedAgo("2026-12-06T11:59:30Z", now)).toBe("just now");
  expect(updatedAgo("2026-12-06T11:30:00Z", now)).toBe("30 minutes ago");
  expect(updatedAgo("2026-12-06T09:00:00Z", now)).toBe("3 hours ago");
  expect(updatedAgo("2026-12-05T09:00:00Z", now)).toBe("yesterday");
  expect(updatedAgo("2026-11-26T12:00:00Z", now)).toBe("10 days ago");
});
