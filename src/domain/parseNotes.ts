// Turns a pasted session write-up into suggestions: which known places, people and lore it
// mentions (by name or alias), the order places come up in (proposed stops), and capitalised
// names the atlas doesn't know yet. Pure and deterministic: nothing is saved from here; the
// person reviews every suggestion before it touches the campaign.
import type { CampaignData } from "./schema";

export type EntityKind = "location" | "character" | "lore";

export type Sentence = { index: number; start: number; end: number; text: string; line: number };

export type Mention = {
  kind: EntityKind;
  id: string;
  name: string;
  /** Character offset of the first mention (drives proposed stop order). */
  first: number;
  count: number;
  /** Sentences that mention it. */
  sentences: number[];
  /** Only matched by a name that's also an ordinary word ("Grace", "Father"): suggest, don't assume. */
  ambiguous: boolean;
};

/** `tagged`: written as "@Name" at least once, so the note taker meant it as a name. */
export type NewName = { text: string; count: number; sentences: number[]; tagged: boolean };

export type ParsedNotes = {
  sentences: Sentence[];
  mentions: Mention[];
  newNames: NewName[];
  /** Spans of recognised names in the text (for highlighting/linking). */
  spans: { start: number; end: number; kind: EntityKind; id: string; ambiguous: boolean }[];
};

/** Names too ambiguous to match on their own (common words that are also NPC names). */
const AMBIGUOUS = new Set(["Father", "Ink", "Plug", "Blade", "Grace", "Dusk", "Willow", "the lighthouse where Seiros resides"]);

/** Capitalised words that are just English, table talk, or game terms. */
const COMMON = new Set(
  `A An And As At But By For From He Her His How I If In Into It Its Me My No Not Of On Once One Or Our She So That The Their Them Then There These They This Those To Up Us We What When Where Which While Who Why With You Your
  After Again All Also Amidst Another Any Back Before Both Cut Each Even Every Eventually Finally First Here Just Later Last Lastly Meanwhile Next Now Once Only Other Over Right Since Some Still Suddenly Through Today Together Tomorrow Tonight Upon Very Yes
  Episode Episodes Session Battle Highlights Kin Unrooted DM Nat Talking Loot Long Rest Short Long Rest Initiative Perception Persuasion Insight Investigation Stealth Survival Performance Deception Intimidation Arcana History Nature Religion Athletics Acrobatics Medicine Wisdom Charisma Intelligence Strength Dexterity Constitution Check Saving Throw Advantage Disadvantage Heroic Inspiration Bardic Level Fireball Moonbeam Revivify Shield Bless Hex Map Montage Cue LOL OMG Oh Ohh`.split(/\s+/),
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  const re = /[^.!?\n]+(?:[.!?]+["”’)]*|\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    const raw = m[0];
    const trimmed = raw.trim();
    if (trimmed.length < 2) continue;
    const start = m.index + raw.indexOf(trimmed);
    out.push({
      index: out.length,
      start,
      end: start + trimmed.length,
      text: trimmed,
      line: text.slice(0, start).split("\n").length,
    });
  }
  return out;
}

type Matcher = { kind: EntityKind; id: string; name: string; pattern: string; ambiguous: boolean };

function matchers(data: Pick<CampaignData, "locations" | "characters" | "lore">): Matcher[] {
  const out: Matcher[] = [];
  const add = (kind: EntityKind, id: string, name: string, names: string[]) => {
    const seen = new Set<string>();
    for (const raw of names) {
      for (const variant of [raw, raw.replace(/^the\s+/i, "")]) {
        const v = variant.trim();
        if (v.length < 3 || seen.has(v) || !/[A-Z]/.test(v[0]!)) continue;
        seen.add(v);
        out.push({ kind, id, name, pattern: v, ambiguous: AMBIGUOUS.has(v) });
      }
    }
  };
  for (const l of data.locations) add("location", l.id, l.name, [l.name, ...l.aliases]);
  for (const c of data.characters) {
    // "Leo Rayewood" is usually just "Leo"; "Sir Callum Vale" is "Callum".
    const short = c.name.replace(/^(Sir|Dr\.|Captain|Mayor|Magistrate|Lady|King|Queen)\s+/, "").split(/\s+/)[0] ?? "";
    const extra = c.kind === "party" || /^(Sir|Dr\.|Captain|Mayor|Magistrate)\s/.test(c.name) ? [short] : [];
    add("character", c.id, c.name, [c.name.replace(/\s*\(.*\)\s*$/, ""), ...c.aliases, ...extra]);
  }
  for (const l of data.lore) if (l.kind !== "thread") add("lore", l.id, l.title, [l.title, ...l.aliases]);
  // People and places before lore titles (so "Wren and Talan" finds both girls), then
  // longest names first so "Moonfall Strait" wins over "Moonfall".
  const rank = (m: Matcher) => (m.kind === "lore" ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || b.pattern.length - a.pattern.length);
}

export function parseNotes(text: string, data: Pick<CampaignData, "locations" | "characters" | "lore">): ParsedNotes {
  const sentences = splitSentences(text);
  const sentenceAt = (pos: number) => sentences.findIndex((s) => pos >= s.start && pos < s.end);
  const taken: [number, number][] = [];
  const overlaps = (a: number, b: number) => taken.some(([x, y]) => a < y && x < b);
  const spans: ParsedNotes["spans"] = [];
  const byKey = new Map<string, Mention>();

  for (const m of matchers(data)) {
    // Possessives count: "Grace's people" mentions Grace.
    const re = new RegExp(`(?<![\\w'’-])${escape(m.pattern)}(?![\\w-]|['’](?!s\\b))`, "g");
    let r: RegExpExecArray | null;
    while ((r = re.exec(text))) {
      const start = r.index;
      const end = start + r[0].length;
      if (overlaps(start, end)) continue;
      taken.push([start, end]);
      // "@Grace" means the person, not the word: an @ settles an ambiguous name.
      const ambiguous = m.ambiguous && text[start - 1] !== "@";
      spans.push({ start, end, kind: m.kind, id: m.id, ambiguous });
      const key = `${m.kind}:${m.id}`;
      const s = sentenceAt(start);
      const prev = byKey.get(key);
      if (prev) {
        prev.count++;
        prev.first = Math.min(prev.first, start);
        prev.ambiguous &&= ambiguous;
        if (s >= 0 && !prev.sentences.includes(s)) prev.sentences.push(s);
      } else {
        byKey.set(key, { kind: m.kind, id: m.id, name: m.name, first: start, count: 1, sentences: s >= 0 ? [s] : [], ambiguous });
      }
    }
  }

  // Unknown capitalised names (not at the very start of a sentence unless multi-word).
  const unknown = new Map<string, NewName>();
  const capRe = /(?<![\w'’])([A-Z][a-zà-ÿ'’]+(?:[ -](?:of|the|de|du|von)?[ -]?[A-Z][a-zà-ÿ'’]+)*)/g;
  // Names written as "@Name" anywhere count everywhere, even at the start of a sentence.
  const taggedNames = new Set([...text.matchAll(capRe)].filter((x) => text[x.index - 1] === "@").map((x) => x[1]!.replace(/['’]s$/, "")));
  let c: RegExpExecArray | null;
  while ((c = capRe.exec(text))) {
    const start = c.index;
    const word = c[1]!.replace(/['’]s$/, "");
    const end = start + word.length;
    if (overlaps(start, end)) continue;
    const tagged = text[start - 1] === "@";
    const named = tagged || taggedNames.has(word);
    const words = word.split(/[ -]+/);
    if (!named && words.every((w) => COMMON.has(w))) continue;
    const s = sentenceAt(start);
    const atSentenceStart = s >= 0 && sentences[s]!.start === start;
    if (!named && atSentenceStart && words.length === 1) continue;
    const cleaned = named ? words.join(" ") : words.filter((w, i) => !(i === 0 && COMMON.has(w))).join(" ");
    if (cleaned.length < 3) continue;
    const prev = unknown.get(cleaned);
    if (prev) {
      prev.count++;
      prev.tagged ||= tagged;
      if (s >= 0 && !prev.sentences.includes(s)) prev.sentences.push(s);
    } else unknown.set(cleaned, { text: cleaned, count: 1, sentences: s >= 0 ? [s] : [], tagged });
  }

  const mentions = [...byKey.values()].sort((a, b) => a.first - b.first);
  for (const m of mentions) m.sentences.sort((a, b) => a - b);
  return {
    sentences,
    mentions,
    newNames: [...unknown.values()].sort((a, b) => Number(b.tagged) - Number(a.tagged) || b.count - a.count || a.text.localeCompare(b.text)),
    spans: spans.sort((a, b) => a.start - b.start),
  };
}

/**
 * A suggested recap that spans the night: the sentence naming the most people, places and lore
 * from the start, the middle and the end of the notes, in order. Short asides and run-ons are
 * skipped. Notes without known names fall back to their opening sentences.
 */
export function suggestSummary(sentences: Sentence[], mentions: Pick<Mention, "sentences">[] = [], max = 420): string {
  const named = new Map<number, number>();
  for (const m of mentions) for (const s of m.sentences) named.set(s, (named.get(s) ?? 0) + 1);
  const fits = (s: Sentence) => s.text.length >= 25 && s.text.length <= 320;
  const pool = sentences.filter(fits);
  const candidates = pool.length ? pool : sentences;

  let picks: Sentence[];
  if (candidates.length <= 3 || named.size === 0) picks = candidates.slice(0, 3);
  else {
    // Thirds of the night by position in the notes; the best-named sentence of each, earliest on ties.
    const last = sentences.length;
    picks = [0, 1, 2].flatMap((t) => {
      const inThird = candidates.filter((s) => Math.floor((s.index * 3) / last) === t);
      const best = inThird.reduce<Sentence | undefined>((a, s) => (!a || (named.get(s.index) ?? 0) > (named.get(a.index) ?? 0) ? s : a), undefined);
      return best ? [best] : [];
    });
  }

  let out = "";
  for (const s of picks) {
    if (out && out.length + 1 + s.text.length > max) break;
    out += (out ? " " : "") + s.text;
  }
  return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
}

/**
 * A key moment drafted from the sentences that mention a place. The heading names the place and
 * who was there; the body is the place's sentences that the recap doesn't already say, so the
 * page never prints one sentence twice.
 */
export function draftMoment(place: string, people: string[], placeSentences: string[], recap: string): { title: string; summary: string } {
  const first = people.map((p) => p.split(/\s+/)[0]!).filter((p, i, a) => p && a.indexOf(p) === i);
  const who = first.length > 3 ? `${first.slice(0, 3).join(", ")} +${first.length - 3}` : first.join(", ");
  const said = (s: string) => recap.includes(s.trim());
  return {
    title: who ? `${place} · ${who}` : place,
    summary: placeSentences.filter((s) => s.trim() && !said(s)).slice(0, 2).join(" "),
  };
}
