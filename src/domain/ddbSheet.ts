// D&D Beyond character sheets: reading a share link, and turning the character data D&D Beyond
// serves for a public character into the small stat block the atlas keeps. That data isn't an
// official API, so everything here reads defensively: a stat we can't work out with confidence is
// null ("see the sheet"), never a guess. Pure: no fetch, no React. Used by api/ddb/[id].ts too.
import { SheetStats, type SheetSpell } from "./schema";

/** The character id in a D&D Beyond share link, or null if it isn't one. */
export function parseDdbLink(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== "dndbeyond.com" && host !== "www.dndbeyond.com") return null;
  // /characters/123456, /characters/123456/abcd (share slug), /profile/<user>/characters/123456
  const m = url.pathname.match(/\/characters\/(\d{1,12})(?:\/|$)/);
  return m ? m[1]! : null;
}

export const ddbSheetUrl = (id: string) => `https://www.dndbeyond.com/characters/${id}`;

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
type Ability = (typeof ABILITIES)[number];
const ABILITY_NAME: Record<Ability, string> = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
export const proficiencyFor = (level: number) => (level > 0 ? 2 + Math.floor((Math.max(level, 1) - 1) / 4) : 0);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** statId: "add that ability's modifier" (Aura of Protection). restriction: conditional ("against spells"). */
type Modifier = { type: string; subType: string; value: number | null; statId: number | null; restriction: string; group: string; componentId: unknown; dice: string };

/** Item definition ids whose modifiers are in effect: equipped, and attuned if the item needs it. */
function activeItems(c: Obj): Set<unknown> {
  const ids = new Set<unknown>();
  for (const item of arr(c.inventory)) {
    const it = obj(item);
    const def = obj(it?.definition);
    if (it?.equipped === true && def && (def.canAttune !== true || it.isAttuned === true)) ids.add(def.id);
  }
  return ids;
}

/**
 * The modifiers in effect, from race, class, background, feats, conditions and items. D&D Beyond
 * lists item modifiers for everything carried (an unused potion of giant strength included), so
 * item ones count only when the item is equipped and, if it needs it, attuned.
 */
function modifiersOf(c: Obj): Modifier[] {
  const groups = obj(c.modifiers);
  if (!groups) return [];
  const active = activeItems(c);
  return Object.entries(groups).flatMap(([group, list]) =>
    arr(list).flatMap((m) => {
      const o = obj(m);
      if (!o || (group === "item" && !active.has(o.componentId))) return [];
      return [{ type: str(o.type), subType: str(o.subType), value: num(o.value) ?? num(o.fixedValue), statId: num(o.statId), restriction: str(o.restriction).trim(), group, componentId: o.componentId, dice: str(obj(o.dice)?.diceString) }];
    }),
  );
}

const byStatId = (list: unknown, id: number) => num(obj(arr(list).find((s) => obj(s)?.id === id))?.value);

function abilityScores(c: Obj, mods: Modifier[]): Record<Ability, number> | null {
  const out = {} as Record<Ability, number>;
  for (const [i, a] of ABILITIES.entries()) {
    const id = i + 1;
    const override = byStatId(c.overrideStats, id);
    if (override !== null) {
      out[a] = override;
      continue;
    }
    const base = byStatId(c.stats, id);
    if (base === null) return null;
    const sub = `${ABILITY_NAME[a]}-score`;
    let score = base + (byStatId(c.bonusStats, id) ?? 0);
    for (const m of mods) if (m.type === "bonus" && m.subType === sub) score += m.value ?? 0;
    // "Set" items (Amulet of Health, Belt of Giant Strength) raise a score to a floor.
    for (const m of mods) if (m.type === "set" && m.subType === sub && m.value !== null) score = Math.max(score, m.value);
    out[a] = score;
  }
  return out;
}

function maxHitPoints(c: Obj, level: number, con: number, mods: Modifier[]): number | null {
  const override = num(c.overrideHitPoints);
  if (override !== null) return override;
  const base = num(c.baseHitPoints);
  if (base === null) return null;
  let hp = base + (num(c.bonusHitPoints) ?? 0) + abilityMod(con) * level;
  for (const m of mods) {
    if (m.type !== "bonus") continue;
    if (m.subType === "hit-points-per-level") hp += (m.value ?? 0) * level; // Tough, Dwarven Toughness
    else if (m.subType === "hit-points") hp += m.value ?? 0;
  }
  return hp;
}

/** D&D Beyond's AC entries in characterValues: 1 overrides the total, 2 and 3 are magic and misc bonuses, 4 overrides base armor. */
const AC_OVERRIDE = 1;
const AC_BONUS = [2, 3];
const AC_BASE_OVERRIDE = 4;

/**
 * Armor class, worked out the way the sheet does it: no armor (10 + Dex, or Unarmored Defense)
 * or worn armor, a shield, flat "+N to AC" from equipped items (+1 armor, a Ring of Protection),
 * AC bonuses or an override typed into the sheet, and "AC can't be less than N" floors. Anything
 * else that bends AC (Mage Armor, the Defense style, a base-armor override) makes this null, and
 * the atlas says "on the sheet" instead of a wrong number.
 */
function armorClass(c: Obj, scores: Record<Ability, number>, mods: Modifier[]): number | null {
  const known = (m: Modifier) =>
    (m.type === "bonus" && m.subType === "armor-class") || (m.type === "set" && (m.subType === "armor-class" || m.subType === "unarmored-armor-class"));
  if (mods.some((m) => m.subType.includes("armor-class") && !known(m))) return null;
  const sheetValues = arr(c.characterValues).flatMap((v) => {
    const o = obj(v);
    const typeId = num(o?.typeId);
    const value = num(o?.value);
    return typeId !== null && value !== null && (typeId === AC_OVERRIDE || typeId === AC_BASE_OVERRIDE || AC_BONUS.includes(typeId)) ? [{ typeId, value }] : [];
  });
  const override = sheetValues.find((v) => v.typeId === AC_OVERRIDE);
  if (override) return override.value;
  if (sheetValues.some((v) => v.typeId === AC_BASE_OVERRIDE)) return null;
  const dex = scores.dex;
  let body: number | null = null;
  let shield = 0;
  for (const item of arr(c.inventory)) {
    const it = obj(item);
    const def = obj(it?.definition);
    if (!it || !def || it.equipped !== true) continue;
    const typeId = num(def.armorTypeId);
    const base = num(def.armorClass);
    if (typeId === null || base === null) continue;
    if (typeId === 4) shield += base;
    else if (typeId === 1) body = Math.max(body ?? 0, base + abilityMod(dex));
    else if (typeId === 2) body = Math.max(body ?? 0, base + Math.min(abilityMod(dex), 2));
    else if (typeId === 3) body = Math.max(body ?? 0, base);
    else return null;
  }
  // Magic bonuses arrive as modifiers (already limited to equipped, attuned items).
  const bonus =
    mods.reduce((n, m) => (m.type === "bonus" && m.subType === "armor-class" ? n + (m.value ?? 0) : n), 0) +
    sheetValues.reduce((n, v) => (AC_BONUS.includes(v.typeId) ? n + v.value : n), 0);
  // Unarmored Defense: 10 + Dex + Con (Barbarian) or + Wis (Monk, and only without a shield);
  // Draconic Resilience is a flat 3 instead of an ability.
  let unarmored = 10 + abilityMod(dex);
  if (body === null) {
    for (const m of mods) {
      if (m.type !== "set" || m.subType !== "unarmored-armor-class") continue;
      const ability = m.statId ? ABILITY_BY_ID[m.statId] : undefined;
      if (ability === "wis" && shield > 0) continue;
      unarmored = Math.max(unarmored, 10 + abilityMod(dex) + (m.value ?? 0) + (ability ? abilityMod(scores[ability]) : 0));
    }
  }
  const total = (body ?? unarmored) + shield + bonus;
  // "Your AC can't be less than N" (Barkskin and the like).
  return mods.reduce((n, m) => (m.type === "set" && m.subType === "armor-class" && m.value !== null ? Math.max(n, m.value) : n), total);
}

function walkingSpeed(c: Obj, mods: Modifier[]): number | null {
  const race = obj(c.race);
  const base = num(obj(obj(obj(race?.weightSpeeds)?.normal))?.walk);
  if (base === null) return null;
  let speed = base;
  for (const m of mods) if (m.type === "bonus" && (m.subType === "speed" || m.subType === "speed-walking")) speed += m.value ?? 0;
  return speed;
}

/**
 * The stat block for a character, from D&D Beyond's character data (the `data` of its
 * response, or the whole response). Null when it doesn't look like a character at all.
 */
export function statsFromDdb(raw: unknown): SheetStats | null {
  const top = obj(raw);
  const c = obj(top?.data) ?? top;
  if (!c || typeof c.name !== "string") return null;
  const mods = modifiersOf(c);
  const abilities = abilityScores(c, mods);
  if (!abilities) return null;

  const classes = arr(c.classes).flatMap((k) => {
    const o = obj(k);
    const name = str(obj(o?.definition)?.name);
    const level = num(o?.level);
    if (!o || !name || level === null) return [];
    return [{ name, subclass: str(obj(o.subclassDefinition)?.name), level, starting: o.isStartingClass === true }];
  });
  classes.sort((a, b) => Number(b.starting) - Number(a.starting) || b.level - a.level);
  const level = classes.reduce((n, k) => n + k.level, 0);
  const race = obj(c.race);
  const decorations = obj(c.decorations);
  const avatar = str(decorations?.avatarUrl) || str(c.avatarUrl);

  const combat = combatNumbers(c, abilities, proficiencyFor(level), mods);
  const parsed = SheetStats.safeParse({
    name: c.name.trim().slice(0, 200),
    species: (str(race?.fullName) || str(race?.baseName) || str(race?.baseRaceName)).slice(0, 200),
    classes: classes.slice(0, 12).map(({ name, subclass, level }) => ({ name, subclass, level })),
    level,
    abilities,
    maxHp: maxHitPoints(c, level, abilities.con, mods),
    ac: armorClass(c, abilities, mods),
    speed: walkingSpeed(c, mods),
    proficiency: proficiencyFor(level),
    avatarUrl: /^https:\/\//.test(avatar) ? avatar.slice(0, 500) : null,
    ...combat,
    features: classFeatures(c),
    ...inGame(c, abilities, proficiencyFor(level), level, mods),
  });
  return parsed.success ? parsed.data : null;
}

const SKILLS: [string, string, Ability][] = [
  ["acrobatics", "Acrobatics", "dex"],
  ["animal-handling", "Animal Handling", "wis"],
  ["arcana", "Arcana", "int"],
  ["athletics", "Athletics", "str"],
  ["deception", "Deception", "cha"],
  ["history", "History", "int"],
  ["insight", "Insight", "wis"],
  ["intimidation", "Intimidation", "cha"],
  ["investigation", "Investigation", "int"],
  ["medicine", "Medicine", "wis"],
  ["nature", "Nature", "int"],
  ["perception", "Perception", "wis"],
  ["performance", "Performance", "cha"],
  ["persuasion", "Persuasion", "cha"],
  ["religion", "Religion", "int"],
  ["sleight-of-hand", "Sleight of Hand", "dex"],
  ["stealth", "Stealth", "dex"],
  ["survival", "Survival", "wis"],
];
const ABILITY_BY_ID: Record<number, Ability> = { 1: "str", 2: "dex", 3: "con", 4: "int", 5: "wis", 6: "cha" };

function combatNumbers(c: Obj, scores: Record<Ability, number>, prof: number, all: Modifier[]) {
  // Conditional bonuses ("+1 against spells") aren't part of the number on the sheet.
  const mods = all.filter((m) => !m.restriction);
  const mod = (a: Ability) => abilityMod(scores[a]);
  /** A bonus's amount: its value, or an ability modifier when it names one (Aura of Protection: +Cha). */
  const amount = (m: Modifier) => m.value ?? (m.statId && ABILITY_BY_ID[m.statId] ? mod(ABILITY_BY_ID[m.statId]!) : 0);
  const has = (type: string, ...subTypes: string[]) => mods.some((m) => m.type === type && subTypes.includes(m.subType));
  const bonus = (...subTypes: string[]) => mods.reduce((n, m) => (m.type === "bonus" && subTypes.includes(m.subType) ? n + amount(m) : n), 0);
  const half = (...subTypes: string[]) =>
    has("half-proficiency-round-up", ...subTypes) ? Math.ceil(prof / 2) : has("half-proficiency", ...subTypes) ? Math.floor(prof / 2) : 0;

  const saves = ABILITIES.map((a) => {
    const proficient = has("proficiency", `${ABILITY_NAME[a]}-saving-throws`, "saving-throws");
    return { ability: a, prof: proficient, mod: mod(a) + (proficient ? prof : 0) + bonus("saving-throws", `${ABILITY_NAME[a]}-saving-throws`) };
  });

  const skills = SKILLS.map(([key, name, a]) => {
    const level = has("expertise", key) ? "expertise" : has("proficiency", key) ? "proficient" : half(key, "ability-checks", `${ABILITY_NAME[a]}-ability-checks`) ? "half" : "none";
    const profPart = level === "expertise" ? prof * 2 : level === "proficient" ? prof : level === "half" ? half(key, "ability-checks", `${ABILITY_NAME[a]}-ability-checks`) : 0;
    return { name, ability: a, prof: level, mod: mod(a) + profPart + bonus(key, "ability-checks", `${ABILITY_NAME[a]}-ability-checks`) };
  });
  const perception = skills.find((k) => k.name === "Perception")!;

  // D&D Beyond adds half proficiency to initiative only when a feature names initiative
  // (Remarkable Athlete), not from Jack of All Trades on every ability check.
  const initiativeProf = has("proficiency", "initiative") ? prof : half("initiative");
  const initiative = mod("dex") + initiativeProf + bonus("initiative", "ability-checks", "dexterity-ability-checks");

  // Spellcasting: a class that casts, or a subclass that grants it (Eldritch Knight, Arcane Trickster).
  const casters = arr(c.classes).flatMap((k) => {
    const o = obj(k);
    const def = obj(o?.definition);
    const sub = obj(o?.subclassDefinition);
    const source = def?.canCastSpells === true ? def : sub?.canCastSpells === true ? sub : null;
    const ability = ABILITY_BY_ID[num(source?.spellCastingAbilityId) ?? 0];
    if (!o || !def || !source || !ability) return [];
    const row = arr(obj(source.spellRules)?.levelSpellSlots)[num(o.level) ?? 0];
    return [{ className: str(def.name), ability, slots: arr(row).map((n) => num(n) ?? 0) }];
  });
  const spellcasting = casters.map(({ className, ability }) => ({
    className,
    ability,
    dc: 8 + prof + mod(ability) + bonus("spell-save-dc"),
    attack: prof + mod(ability) + bonus("spell-attacks"),
  }));
  // Multiclass slots follow their own table; only a single caster's row is safe to show.
  const slots = casters.length === 1 ? casters[0]!.slots : [];
  while (slots.length && slots[slots.length - 1] === 0) slots.pop();

  return { saves, skills, initiative, passivePerception: 10 + perception.mod + bonus("passive-perception"), spellcasting, spellSlots: slots.slice(0, 9) };
}

/** Entries every class has that say nothing about this character. */
const BOOKKEEPING_FEATURE = /^(?:\d+:\s*)?(?:ability score improvement|core .+ traits|spellcasting|proficiencies|hit points|equipment|epic boon|.+ subclass|.+ spells)$/i;

function classFeatures(c: Obj): { name: string; level: number }[] {
  const seen = new Set<string>();
  const out: { name: string; level: number }[] = [];
  for (const k of arr(c.classes)) {
    const o = obj(k);
    const level = num(o?.level) ?? 0;
    for (const f of arr(o?.classFeatures)) {
      const def = obj(obj(f)?.definition);
      const name = str(def?.name).trim();
      const at = num(def?.requiredLevel) ?? 0;
      if (!name || at > level || BOOKKEEPING_FEATURE.test(name) || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ name: name.slice(0, 80), level: at });
    }
  }
  // Capped so the saved sheet stays well inside the database's 8 KB limit for it.
  return out.sort((a, b) => a.level - b.level).slice(0, 40);
}

// ---- In game: attacks, actions, spells -------------------------------------------------------

const RESET: Record<number, string> = { 1: "Short Rest", 2: "Long Rest", 3: "Dawn" };
const ACTIVATION: Record<number, "action" | "bonus" | "reaction"> = { 1: "action", 3: "bonus", 4: "reaction" };
const ABILITY_LABEL_SHORT: Record<Ability, string> = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };

/** How many uses a limited-use entry has: a fixed number, plus proficiency or an ability modifier. */
function usesOf(lu: Obj | null, prof: number, mod: (a: Ability) => number): { uses: number | null; reset: string } {
  if (!lu) return { uses: null, reset: "" };
  let uses = num(lu.maxUses) ?? 0;
  if (lu.useProficiencyBonus === true) uses = num(lu.proficiencyBonusOperator) === 2 ? uses * prof : uses + prof;
  const stat = ABILITY_BY_ID[num(lu.statModifierUsesId) ?? 0];
  if (stat) uses += mod(stat);
  return { uses: uses > 0 ? uses : null, reset: RESET[num(lu.resetType) ?? 0] ?? "" };
}

function castingTime(act: Obj | null): string {
  const type = num(act?.activationType);
  const n = num(act?.activationTime) ?? 1;
  if (type === 1) return "1 action";
  if (type === 3) return "1 bonus action";
  if (type === 4) return "1 reaction";
  if (type === 6) return `${n} min`;
  if (type === 7) return `${n} hr`;
  if (type === 2) return "no action";
  return "special";
}

function spellRange(r: Obj | null): string {
  const origin = str(r?.origin);
  const value = num(r?.rangeValue);
  const aoe = num(r?.aoeValue) && str(r?.aoeType) ? ` (${num(r?.aoeValue)}-ft. ${str(r?.aoeType).toLowerCase()})` : "";
  if (origin === "Ranged" && value) return `${value} ft.${aoe}`;
  return `${origin || "—"}${aoe}`;
}

function spellDuration(d: Obj | null): string {
  const type = str(d?.durationType);
  const n = num(d?.durationInterval);
  const unit = str(d?.durationUnit).toLowerCase();
  if (type === "Instantaneous") return "Instant";
  if (!n || !unit) return type;
  const short = unit.startsWith("minute") ? "min" : unit.startsWith("hour") ? "hr" : unit.startsWith("round") ? (n === 1 ? "round" : "rounds") : unit.startsWith("day") ? (n === 1 ? "day" : "days") : unit;
  return `${n} ${short}`;
}

function inGame(c: Obj, scores: Record<Ability, number>, prof: number, level: number, all: Modifier[]) {
  const mods = all.filter((m) => !m.restriction);
  const mod = (a: Ability) => abilityMod(scores[a]);
  const sum = (type: string, ...subTypes: string[]) => mods.reduce((n, m) => (m.type === type && subTypes.includes(m.subType) ? n + (m.value ?? 0) : n), 0);
  const proficientIn = (...subTypes: string[]) => mods.some((m) => m.type === "proficiency" && subTypes.includes(m.subType));
  const extra = mods.filter((m) => m.type === "set" && m.subType === "extra-attacks").reduce((n, m) => Math.max(n, m.value ?? 0), 0);

  const withBonus = (dice: string, flat: number) => `${dice}${flat ? (flat > 0 ? `+${flat}` : `−${Math.abs(flat)}`) : ""}`;
  // Per-weapon customizations on the sheet ("Customized"): typeId 10 adds to hit, 12 to damage.
  const custom = new Map<string, { hit: number; dmg: number }>();
  for (const v of arr(c.characterValues)) {
    const o = obj(v);
    const type = num(o?.typeId);
    const value = num(o?.value);
    if (!o || value === null || (type !== 10 && type !== 12)) continue;
    const key = String(o.valueId);
    const cur = custom.get(key) ?? { hit: 0, dmg: 0 };
    if (type === 10) cur.hit += value;
    else cur.dmg += value;
    custom.set(key, cur);
  }
  const meleeBonus = sum("bonus", "weapon-attacks", "melee-weapon-attacks");

  const attacks = arr(c.inventory).flatMap((item) => {
    const it = obj(item);
    const def = obj(it?.definition);
    if (it?.equipped !== true || !def || str(def.filterType) !== "Weapon") return [];
    const props = arr(def.properties).map((p) => str(obj(p)?.name)).filter(Boolean);
    const has = (p: string) => props.some((x) => x.toLowerCase() === p);
    const ranged = num(def.attackType) === 2;
    const ability: Ability = ranged ? "dex" : has("finesse") && mod("dex") > mod("str") ? "dex" : "str";
    const slug = str(def.type).toLowerCase().replace(/\s+/g, "-");
    const proficient = proficientIn(num(def.categoryId) === 2 ? "martial-weapons" : "simple-weapons", slug);
    // "+1 weapon" bonuses belong to that weapon; the rest (Cutlass: +1 melee attacks) to every attack of that kind.
    const magic = mods.reduce((n, m) => (m.group === "item" && m.type === "bonus" && m.subType === "magic" && m.componentId === def.id ? n + (m.value ?? 0) : n), 0);
    const tweak = custom.get(String(it.id)) ?? { hit: 0, dmg: 0 };
    const toHit = mod(ability) + (proficient ? prof : 0) + magic + tweak.hit + sum("bonus", "weapon-attacks", ranged ? "ranged-weapon-attacks" : "melee-weapon-attacks");
    // Dueling: +2 damage with a one-handed melee weapon.
    const dueling = !ranged && !has("two-handed") ? sum("damage", "one-handed-melee-attacks") : 0;
    const flat = mod(ability) + magic + dueling + tweak.dmg;
    const dice = str(obj(def.damage)?.diceString) || (num(def.fixedDamage) !== null ? String(num(def.fixedDamage)) : "");
    // Extra dice the weapon itself adds (Bloodlick: +1d4 necrotic).
    const extraDice = mods.filter((m) => m.group === "item" && m.type === "damage" && m.componentId === def.id && m.dice).map((m) => ` + ${m.dice} ${m.subType}`).join("");
    const damage = `${withBonus(dice, flat)} ${str(def.damageType).toLowerCase()}`.trim() + extraDice;
    const short = num(def.range);
    const long = num(def.longRange);
    const range = ranged ? `${short ?? "—"}/${long ?? "—"} ft.` : `${has("reach") ? 10 : 5} ft.${has("thrown") && short ? ` · thrown ${short}/${long ?? short}` : ""}`;
    return [{ name: str(def.name).slice(0, 80), toHit, damage: damage.slice(0, 60), range, properties: props.filter((p) => p.toLowerCase() !== "thrown").slice(0, 10) }];
  });

  // Unarmed Strike: Str + proficiency to hit, 1 + Str bludgeoning (it counts as a melee attack).
  const unarmed = { name: "Unarmed Strike", toHit: mod("str") + prof + meleeBonus, damage: `${Math.max(1, 1 + mod("str"))} bludgeoning`, range: "5 ft.", properties: [] as string[] };

  const actions = Object.values(obj(c.actions) ?? {}).flatMap((list) =>
    arr(list).flatMap((a) => {
      const o = obj(a);
      const name = str(o?.name).trim();
      if (!o || !name) return [];
      const kind = ACTIVATION[num(obj(o.activation)?.activationType) ?? 0] ?? "other";
      return [{ name: name.slice(0, 80), kind, ...usesOf(obj(o.limitedUse), prof, mod) }];
    }),
  );

  // Spells: the class's prepared list, then always-prepared and granted ones (race, feats, items).
  const active = activeItems(c);
  const spells = new Map<string, SheetSpell>();
  const spellAttacks: SheetStats["attacks"] = [];
  const classAbility = ABILITY_BY_ID[num(obj(arr(c.classes).map((k) => obj(obj(k)?.definition)).find((d) => d?.canCastSpells === true))?.spellCastingAbilityId) ?? 0];
  /** A spell's damage at this character's level: cantrips grow at 5, 11 and 17. */
  const spellDamage = (def: Obj) => {
    const dmg = arr(def.modifiers).map(obj).find((m) => m?.type === "damage");
    if (!dmg) return "";
    let dice = str(obj(dmg.die)?.diceString);
    if (str(def.scaleType) === "characterlevel") {
      for (const h of arr(obj(dmg.atHigherLevels)?.higherLevelDefinitions)) {
        const at = num(obj(h)?.level) ?? 99;
        const d = str(obj(obj(h)?.dice)?.diceString);
        if (at <= level && d) dice = d;
      }
    }
    return dice ? `${dice} ${str(dmg.subType)}` : "";
  };
  const add = (entry: unknown, source: SheetSpell["source"]) => {
    const e = obj(entry);
    const def = obj(e?.definition);
    const name = str(def?.name).trim();
    if (!e || !def || !name) return;
    const key = name.toLowerCase();
    const lu = usesOf(obj(e.limitedUse), prof, mod);
    const free = lu.uses && e.usesSpellSlot !== true ? { uses: lu.uses, reset: lu.reset } : null;
    const known = spells.get(key);
    if (known) {
      // The same spell twice (Divine Smite: once free, once with a slot) reads as one line.
      if (free && !known.free) known.free = free;
      return;
    }
    const save = ABILITY_BY_ID[num(def.saveDcAbilityId) ?? 0];
    const castWith = ABILITY_BY_ID[num(e.spellCastingAbilityId) ?? 0] ?? classAbility;
    if (def.requiresAttackRoll === true && castWith) {
      const lvl = num(def.level) ?? 0;
      spellAttacks.push({
        name: name.slice(0, 80),
        toHit: prof + mod(castWith) + sum("bonus", "spell-attacks"),
        damage: spellDamage(def).slice(0, 60),
        range: spellRange(obj(def.range)).slice(0, 40),
        properties: [lvl === 0 ? "Cantrip" : `${["1st", "2nd", "3rd"][lvl - 1] ?? `${lvl}th`} level`],
      });
    }
    spells.set(key, {
      name: name.slice(0, 80),
      level: Math.min(9, Math.max(0, num(def.level) ?? 0)),
      source,
      time: castingTime(obj(def.activation)),
      range: spellRange(obj(def.range)).slice(0, 40),
      duration: spellDuration(obj(def.duration)).slice(0, 40),
      concentration: def.concentration === true,
      ritual: def.ritual === true,
      roll: def.requiresAttackRoll === true ? "attack" : def.requiresSavingThrow === true && save ? `${ABILITY_LABEL_SHORT[save]} save` : "",
      free,
    });
  };
  for (const k of arr(c.classSpells)) for (const sp of arr(obj(k)?.spells)) add(sp, obj(sp)?.alwaysPrepared === true ? "always" : "class");
  const granted = obj(c.spells);
  for (const sp of arr(granted?.class)) add(sp, "always");
  for (const sp of arr(granted?.race)) add(sp, "race");
  for (const sp of arr(granted?.background)) add(sp, "background");
  for (const sp of arr(granted?.feat)) add(sp, "feat");
  // Item spells only while the item is equipped (and attuned, if it needs it).
  for (const sp of arr(granted?.item)) if (active.has(obj(sp)?.componentId)) add(sp, "item");

  return {
    attacksPerAction: Math.min(5, 1 + extra),
    // In D&D Beyond's order: weapons, spell attacks, then Unarmed Strike.
    attacks: [...attacks, ...spellAttacks.sort((a, b) => a.name.localeCompare(b.name)), unarmed].slice(0, 20),
    actions: actions.slice(0, 50),
    spells: [...spells.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).slice(0, 100),
  };
}

/** "Paladin 10" or "Rogue 3 / Warlock 2". */
export const classLine = (s: Pick<SheetStats, "classes">) => s.classes.map((k) => `${k.name} ${k.level}`).join(" / ");

export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Stats older than this refresh themselves when their player opens the profile. */
export const SHEET_STALE_MS = 24 * 60 * 60 * 1000;

/**
 * Which version of this file's reading a saved stat block came from. Bump it whenever
 * statsFromDdb works a number out differently, so every sheet saved before the change counts
 * as stale and is read again (sheets saved before versions existed count as version 1).
 * 2: Unarmored Defense, AC typed into the sheet, AC floors; no Jack of All Trades on initiative.
 */
export const SHEET_VERSION = 2;

/** True when a saved sheet should be read again: never read, read by older code, or a day old. */
export const isSheetStale = (sheet: { fetchedAt: string | null; version?: number | null }, now = Date.now()) =>
  !sheet.fetchedAt || (sheet.version ?? 1) < SHEET_VERSION || !(now - Date.parse(sheet.fetchedAt) < SHEET_STALE_MS);

/** "just now", "3 hours ago", "yesterday", "12 days ago". */
export function updatedAgo(fetchedAt: string, now = Date.now()) {
  const mins = Math.max(0, Math.floor((now - Date.parse(fetchedAt)) / 60000));
  if (!Number.isFinite(mins)) return "";
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export type SheetFetchError = "bad-id" | "private" | "not-found" | "unreadable" | "unreachable";

/** What to tell the player when their stats couldn't be pulled. */
export const SHEET_ERROR_TEXT: Record<SheetFetchError, string> = {
  "bad-id": "That isn’t a D&D Beyond character link.",
  private: "D&D Beyond says this character is private. In D&D Beyond, open the character’s settings, set Character Privacy to Public, then refresh.",
  "not-found": "D&D Beyond has no character at that link.",
  unreadable: "D&D Beyond answered, but not in a way the atlas can read. The link still works.",
  unreachable: "Couldn’t reach D&D Beyond just now. The last stats stay until the next refresh.",
};
