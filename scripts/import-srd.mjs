#!/usr/bin/env node
// Downloads the free monsters of the System Reference Document 5.2 (the 2024 rules, CC-BY 4.0)
// from Open5e once and writes the fields the DM screen's stat cards use.
// Output: src/data/srd/monsters.json. The app never calls Open5e at run time.
// Attribution is required by the licence: see SRD_ATTRIBUTION in src/data/srd/index.ts.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "src/data/srd/monsters.json");
const API = "https://api.open5e.com/v2/creatures/?document__key=srd-2024&limit=100&format=json";

const CR = { 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" };
const cr = (n) => CR[n] ?? String(Number(n));
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
const ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const SHORT = { strength: "Str", dexterity: "Dex", constitution: "Con", intelligence: "Int", wisdom: "Wis", charisma: "Cha" };
const mod = (score) => Math.floor((score - 10) / 2);

function speed(s) {
  if (!s) return "";
  const parts = [];
  if (s.walk) parts.push(`${s.walk} ft.`);
  for (const k of ["burrow", "climb", "fly", "swim"]) if (s[k]) parts.push(`${k} ${s[k]} ft.${k === "fly" && s.hover ? " (hover)" : ""}`);
  return parts.join(", ");
}

/** Only saves that differ from the plain ability modifier: the ones the monster is proficient in. */
function saves(c) {
  const out = [];
  for (const a of ABILITIES) {
    const v = c.saving_throws?.[a];
    if (typeof v === "number" && v !== mod(c.ability_scores?.[a] ?? 10)) out.push(`${SHORT[a]} ${signed(v)}`);
  }
  return out.join(", ");
}

function senses(c) {
  const parts = [];
  for (const [k, label] of [["blindsight_range", "blindsight"], ["darkvision_range", "darkvision"], ["tremorsense_range", "tremorsense"], ["truesight_range", "truesight"]]) {
    if (c[k]) parts.push(`${label} ${c[k]} ft.`);
  }
  if (typeof c.passive_perception === "number") parts.push(`passive Perception ${c.passive_perception}`);
  return parts.join(", ");
}

/** Open5e leaves some cross-reference markup in the text, such as "Sphere [Area of Effect]|XPHB|Sphere". */
const clean = (text) =>
  text
    .replace(/([A-Za-z]+) \[[^\]]*\]\|[A-Z]{3,}\|\1/g, "$1")
    // "has Cover|XPHB|Total Cover" → "has Total Cover": the key before the source goes, the shown words stay.
    .replace(/(?:[A-Z][a-z]+ )*[A-Z][a-z]+\|[A-Z]{3,}\|/g, "")
    .replace(/\s*\[[^\]]*\]\|[A-Z]{3,}\|/g, " ")
    // Spell lists come as Markdown: "- **At Will:** Command" → "At Will: Command; …".
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/:\s+-\s+/g, ": ")
    .replace(/\s+-\s+(?=[A-Z0-9])/g, "; ");

const usageTypes = new Set();
function action(a) {
  const out = { name: a.name, desc: clean(a.desc) };
  const u = a.usage_limits;
  if (u) {
    usageTypes.add(u.type);
    if (u.type === "RECHARGE_ON_ROLL" || u.type === "RECHARGE") {
      out.recharge = u.param;
      // A few names carry it too ("Teleport (Recharge 4-6)"); the card shows its own tag.
      out.name = a.name.replace(/\s*\(Recharge [^)]*\)/i, "");
    }
    else if (u.type === "PER_DAY") out.perDay = u.param;
    else if (u.type === "RECHARGE_AFTER_REST") out.perRest = true;
  }
  if (a.action_type === "LEGENDARY_ACTION" && a.legendary_action_cost > 1) out.cost = a.legendary_action_cost;
  return out;
}

function monster(c) {
  const ri = c.resistances_and_immunities ?? {};
  const acts = [...(c.actions ?? [])].sort((a, b) => (a.order_in_statblock ?? 0) - (b.order_in_statblock ?? 0));
  const of = (type) => acts.filter((a) => a.action_type === type).map(action);
  const m = {
    key: c.key.replace(/^srd-2024_/, ""),
    name: c.name,
    meta: [c.size?.name, c.type?.name?.toLowerCase(), c.alignment].filter(Boolean).join(" ").replace(/^(\S+ \S+) /, "$1, "),
    cr: cr(c.challenge_rating),
    ac: c.armor_class,
    // armor_detail is left out: Open5e fills it in where the SRD 5.2 stat block says nothing.
    hp: c.hit_points,
    hitDice: c.hit_dice || undefined,
    init: c.initiative_bonus ?? mod(c.ability_scores?.dexterity ?? 10),
    speed: speed(c.speed),
    abilities: ABILITIES.map((a) => c.ability_scores?.[a] ?? 10),
    saves: saves(c) || undefined,
    skills: Object.entries(c.skill_bonuses ?? {}).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1).replace(/_/g, " ")} ${signed(v)}`).join(", ") || undefined,
    vulnerable: ri.damage_vulnerabilities_display || undefined,
    resist: ri.damage_resistances_display || undefined,
    immune: [ri.damage_immunities_display, ri.condition_immunities_display].filter(Boolean).join("; ") || undefined,
    senses: senses(c) || undefined,
    languages: c.languages?.as_string || undefined,
    traits: (c.traits ?? []).map((t) => ({ name: t.name, desc: clean(t.desc) })),
    actions: of("ACTION"),
    bonus: of("BONUS_ACTION"),
    reactions: of("REACTION"),
    legendary: of("LEGENDARY_ACTION"),
  };
  for (const k of ["traits", "bonus", "reactions", "legendary"]) if (m[k].length === 0) delete m[k];
  return m;
}

async function main() {
  const all = [];
  let url = API;
  while (url) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`Open5e answered ${res.status} for ${url}`);
    const page = await res.json();
    all.push(...page.results);
    url = page.next;
  }
  const monsters = all.map(monster).sort((a, b) => a.name.localeCompare(b.name));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(monsters) + "\n");
  const types = new Set(all.flatMap((c) => (c.actions ?? []).map((a) => a.action_type)));
  console.log(`Wrote ${monsters.length} monsters to ${OUT}`);
  console.log(`Action types: ${[...types].join(", ")} · usage limits: ${[...usageTypes].join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
