// The words behind a D&D Beyond sheet: what each spell, action, feature, weapon and weapon
// property does. Served on demand by /api/ddb/:id?details=1 (too long to keep on every
// character) and saved on the device for the table. Pure: no fetch, no DOM.
//
// D&D Beyond writes descriptions as HTML with its own markup ("[action]Attack[/action]") and
// placeholders ("{{scalevalue}}-ft.", "{{savedc:cha}}", "{{1+modifier:cha@min:1#unsigned}}").
// Placeholders are filled in from the character where they can be; anything else is dropped,
// so the reader never sees raw braces.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export type SheetDetails = {
  spells: Record<string, string>;
  actions: Record<string, string>;
  features: Record<string, string>;
  items: Record<string, string>;
  properties: Record<string, string>;
};

/** Lookup key for a name: case and curly quotes don't matter. */
export const detailKey = (name: string) => name.trim().toLowerCase().replace(/[’‘]/g, "'");

const ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  mdash: "—", ndash: "–", hellip: "…", times: "×", minus: "−", deg: "°", frac12: "½", frac14: "¼",
};
function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const MARKUP = /\[(action|condition|spells?|rules|items?|wprop|skills?|monsters?|senses?|d|tooltip|damage|magicitems?)(?:\s[^\]]*)?\]([\s\S]*?)\[\/\1\]/gi;

/**
 * Readable plain text from D&D Beyond's HTML: one paragraph per block (joined by blank lines),
 * list items as "• …", table rows as "a — b — c".
 */
export function htmlToText(html: string): string {
  let s = html.replace(/\r/g, "");
  s = s.replace(MARKUP, "$2").replace(MARKUP, "$2");
  s = s
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n\n• ")
    .replace(/<\s*\/\s*(t[hd])\s*>\s*<\s*t[hd][^>]*>/gi, " — ")
    .replace(/<\s*(?:\/\s*)?(?:p|div|h\d|tr|table|thead|tbody|caption|ul|ol|blockquote)[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t\f\v]+/g, " ").replace(/ *\n */g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

export type TemplateContext = {
  level: number;
  proficiency: number;
  /** Ability modifiers by three-letter key: str, dex, con, int, wis, cha. */
  mods: Record<string, number>;
  /** The feature's scaling value (Aura of Protection: 10), when it has one. */
  scale?: number | string | null;
};

/** Evaluate one placeholder ("1+modifier:cha@min:1#unsigned"); null if it can't be. */
function evaluate(body: string, ctx: TemplateContext): string | null {
  const [expr = "", fmt = ""] = body.split("#");
  const formats = fmt.split(",").map((f) => f.trim()).filter(Boolean);
  if (/^\s*scalevalue\s*$/.test(expr) && typeof ctx.scale === "string") return ctx.scale;

  const value = (token: string): number | null => {
    const [base = "", ...ops] = token.split("@");
    let v: number | null;
    const [name, arg] = base.split(":");
    if (/^\d+(\.\d+)?$/.test(base)) v = Number(base);
    else if (name === "classlevel" || name === "characterlevel") v = ctx.level;
    else if (name === "proficiency") v = ctx.proficiency;
    else if (name === "scalevalue") v = typeof ctx.scale === "number" ? ctx.scale : null;
    else if (name === "modifier" && arg) v = ctx.mods[arg] ?? null;
    else if (name === "savedc" && arg) v = ctx.mods[arg] === undefined ? null : 8 + ctx.proficiency + ctx.mods[arg]!;
    else if (name === "spellattack" && arg) v = ctx.mods[arg] === undefined ? null : ctx.proficiency + ctx.mods[arg]!;
    else v = null;
    if (v === null) return null;
    for (const op of ops) {
      const [k, n] = op.split(":");
      if (k === "min" && n) v = Math.max(v, Number(n));
      else if (k === "max" && n) v = Math.min(v, Number(n));
      else if (k === "roundup") v = Math.ceil(v);
      else if (k === "rounddown") v = Math.floor(v);
    }
    return v;
  };

  // Arithmetic over + - * / and parentheses, left to right with the usual precedence.
  const tokens = expr.replace(/\s+/g, "").match(/[a-z]+(?::[a-z]+)?(?:@[a-z]+(?::\d+)?)*|\d+(?:\.\d+)?(?:@[a-z]+(?::\d+)?)*|[-+*/()]/gi);
  if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "")) return null;
  let i = 0;
  const primary = (): number | null => {
    const t = tokens[i++];
    if (t === "(") {
      const v = sum();
      return tokens[i++] === ")" ? v : null;
    }
    if (t === "-") {
      const v = primary();
      return v === null ? null : -v;
    }
    return t ? value(t) : null;
  };
  const product = (): number | null => {
    let v = primary();
    while (v !== null && (tokens[i] === "*" || tokens[i] === "/")) {
      const op = tokens[i++];
      const r = primary();
      if (r === null) return null;
      v = op === "*" ? v * r : r === 0 ? null : v / r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (v !== null && (tokens[i] === "+" || tokens[i] === "-")) {
      const op = tokens[i++];
      const r = product();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  let v = sum();
  if (v === null || i !== tokens.length) return null;
  for (const f of formats) {
    const [k, n] = f.split(":");
    if (k === "min" && n) v = Math.max(v, Number(n));
    if (k === "max" && n) v = Math.min(v, Number(n));
  }
  v = Math.floor(v);
  if (formats.includes("signed")) return v >= 0 ? `+${v}` : `−${Math.abs(v)}`;
  return String(formats.includes("unsigned") ? Math.abs(v) : v);
}

/** Fill D&D Beyond's {{…}} placeholders; one that can't be worked out is removed. */
export function fillTemplates(text: string, ctx: TemplateContext): string {
  return text.replace(/\{\{([^}]*)\}\}/g, (_, body: string) => evaluate(body.trim(), ctx) ?? "").replace(/ {2,}/g, " ");
}

const MAX_TEXT = 8000;
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

/**
 * Descriptions for everything the stat block lists, keyed by detailKey(name). `ctx` supplies
 * the numbers placeholders need (statsFromDdb has already worked them out).
 */
export function detailsFromDdb(raw: unknown, ctx: Omit<TemplateContext, "scale">): SheetDetails | null {
  const top = obj(raw);
  const c = obj(top?.data) ?? top;
  if (!c || typeof c.name !== "string") return null;
  const out: SheetDetails = { spells: {}, actions: {}, features: {}, items: {}, properties: {} };
  const put = (into: Record<string, string>, name: unknown, html: unknown, scale?: number | string | null) => {
    const key = detailKey(str(name));
    const text = fillTemplates(htmlToText(str(html)), { ...ctx, scale }).slice(0, MAX_TEXT);
    if (key && text && !into[key]) into[key] = text;
  };

  // Features carry their scaling value (Aura of Protection: 10 ft.); actions borrow it from
  // the feature they come from.
  const scaleById = new Map<unknown, number | string | null>();
  for (const k of arr(c.classes)) {
    const level = num(obj(k)?.level) ?? 0;
    for (const f of arr(obj(k)?.classFeatures)) {
      const fo = obj(f);
      const def = obj(fo?.definition);
      if (!def || (num(def.requiredLevel) ?? 0) > level) continue;
      const ls = obj(fo?.levelScale);
      const scale = ls ? (num(ls.fixedValue) ?? (str(obj(ls.dice)?.diceString) || null)) : null;
      scaleById.set(def.id, scale);
      put(out.features, def.name, def.description || def.snippet, scale);
    }
  }
  for (const list of Object.values(obj(c.actions) ?? {})) {
    for (const a of arr(list)) {
      const o = obj(a);
      if (o) put(out.actions, o.name, o.description || o.snippet, scaleById.get(o.componentId) ?? null);
    }
  }
  const spellEntries = [...arr(c.classSpells).flatMap((k) => arr(obj(k)?.spells)), ...Object.values(obj(c.spells) ?? {}).flatMap(arr)];
  for (const s of spellEntries) {
    const def = obj(obj(s)?.definition);
    if (def) put(out.spells, def.name, def.description);
  }
  for (const item of arr(c.inventory)) {
    const it = obj(item);
    const def = obj(it?.definition);
    if (it?.equipped !== true || !def) continue;
    put(out.items, def.name, def.description || def.snippet);
    for (const p of arr(def.properties)) {
      const po = obj(p);
      if (po) put(out.properties, po.name, po.description);
    }
  }
  return out;
}

/** Ability modifiers in the shape TemplateContext wants, from a stat block's scores. */
export const modsFromScores = (scores: Record<string, number>) =>
  Object.fromEntries(ABILITY_KEYS.map((k) => [k, Math.floor(((scores[k] ?? 10) - 10) / 2)]));
