// D&D Beyond character sheets: reading a share link, and turning the character data D&D Beyond
// serves for a public character into the small stat block the atlas keeps. That data isn't an
// official API, so everything here reads defensively: a stat we can't work out with confidence is
// null ("see the sheet"), never a guess. Pure: no fetch, no React. Used by api/ddb/[id].ts too.
import { SheetStats } from "./schema";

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
type Modifier = { type: string; subType: string; value: number | null; statId: number | null; restriction: string };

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
      return [{ type: str(o.type), subType: str(o.subType), value: num(o.value) ?? num(o.fixedValue), statId: num(o.statId), restriction: str(o.restriction).trim() }];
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

/**
 * Armor class, only when it's plain arithmetic: no armor (10 + Dex) or worn armor, a shield, and
 * flat "+N to AC" from equipped items (+1 armor, a +3 shield, a Ring of Protection). Anything else
 * that bends AC (Unarmored Defense, Mage Armor, the Defense style, an override on the sheet)
 * makes this null, and the atlas says "on the sheet" instead of a wrong number.
 */
function armorClass(c: Obj, dex: number, mods: Modifier[]): number | null {
  if (mods.some((m) => m.subType.includes("armor-class") && !(m.type === "bonus" && m.subType === "armor-class"))) return null;
  // characterValues typeId 1-4 are D&D Beyond's AC overrides and bonuses.
  if (arr(c.characterValues).some((v) => [1, 2, 3, 4].includes(num(obj(v)?.typeId) ?? -1) && obj(v)?.value != null)) return null;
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
  const bonus = mods.reduce((n, m) => (m.type === "bonus" && m.subType === "armor-class" ? n + (m.value ?? 0) : n), 0);
  return (body ?? 10 + abilityMod(dex)) + shield + bonus;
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
    ac: armorClass(c, abilities.dex, mods),
    speed: walkingSpeed(c, mods),
    proficiency: proficiencyFor(level),
    avatarUrl: /^https:\/\//.test(avatar) ? avatar.slice(0, 500) : null,
    ...combat,
    features: classFeatures(c),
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

  const initiativeProf = has("proficiency", "initiative") ? prof : half("initiative", "ability-checks", "dexterity-ability-checks");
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

/** "Paladin 10" or "Rogue 3 / Warlock 2". */
export const classLine = (s: Pick<SheetStats, "classes">) => s.classes.map((k) => `${k.name} ${k.level}`).join(" / ");

export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Stats older than this refresh themselves when their player opens the profile. */
export const SHEET_STALE_MS = 24 * 60 * 60 * 1000;
export const isSheetStale = (fetchedAt: string | null, now = Date.now()) =>
  !fetchedAt || !(now - Date.parse(fetchedAt) < SHEET_STALE_MS);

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
