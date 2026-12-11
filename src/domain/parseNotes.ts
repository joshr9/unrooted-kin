// Turns a pasted session write-up into suggestions: which known places, people and lore it
// mentions (by name or alias), the order places come up in (proposed stops), and capitalised
// names the atlas doesn't know yet. Pure and deterministic: nothing is saved from here; the
// person reviews every suggestion before it touches the campaign.
import type { CampaignData } from "./schema";

export type EntityKind = "location" | "character" | "lore";

/** `highlight`: the sentence right after a "!" or "★" that starts a line: it always goes in the recap. */
export type Sentence = { index: number; start: number; end: number; text: string; line: number; highlight?: boolean };

/** What comes before a highlighted sentence on its line: only the marker. */
const HIGHLIGHT_MARK = /^[ \t]*[!★][ \t]*$/;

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
    // "★" isn't punctuation, so it can lead a sentence; it's a marker, not part of the text.
    const trimmed = raw.trim().replace(/^★\s*/, "");
    if (trimmed.length < 2) continue;
    const start = m.index + raw.indexOf(trimmed);
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    out.push({
      index: out.length,
      start,
      end: start + trimmed.length,
      text: trimmed,
      line: text.slice(0, start).split("\n").length,
      ...(HIGHLIGHT_MARK.test(text.slice(lineStart, start)) ? { highlight: true } : {}),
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

/** Arriving, leaving and travelling: the sentences that move the story to a new scene. */
const TRAVEL = /\b(arrive[sd]?|reach(?:es|ed)?|lands?|landed|depart(?:s|ed)?|set off|sets off|head(?:s|ed)? (?:to|for|toward|towards|into)|travel(?:s|led|ed)?|rid(?:e|es|ing)|rode|enter(?:s|ed)?|leave|leaves|left|approach(?:es|ed)?|sucked (?:in|into|out)|swirled into)\b/i;
/** How a scene ends: saving, winning, persuading, setting right. */
const RESOLVED = /\b(sav(?:e|es|ed|ing)|rescu(?:es|ed|ing)|defeat(?:s|ed)?|convinc(?:e|es|ed|ing)|persuad(?:e|es|ed)|restor(?:e|es|ed)|put (?:\w+ ){0,3}back|kill(?:s|ed)?|slay|slew|won|win|wins|united|reunite[sd]?|kiss(?:es|ed)?|chang(?:e|es|ed) (?:this|the) town|freed?)\b/i;
/** What sets a scene going: something taken, lost, broken or attacking. */
const TROUBLE = /\b(stole|stolen|took|taken|missing|went dark|attack(?:s|ed|ing)?|kidnap(?:s|ped)?|cursed?|trapped|stuck|chaos)\b/i;

/**
 * A suggested recap that spans the whole night: 3 sentences for a short session, up to 6 for a
 * long one. Every sentence is scored as a moment: arriving or leaving, a place or new name first
 * named, something going wrong, something set right (most of all late in the night), a paragraph's
 * opening line, and the people, places and lore it names (two at most). Asides ("Meanwhile…") and
 * dialogue count for less; run-ons are skipped. The opening and the end of the night always make
 * it in; the rest are the strongest moments, shared fairly between the beginning, middle and end,
 * never two from neighbouring paragraphs. When it's too long, the weakest inner pick goes.
 */
export function suggestSummary(
  sentences: Sentence[],
  mentions: Pick<Mention, "kind" | "sentences">[] = [],
  newNames: Pick<NewName, "sentences">[] = [],
  max = 1200,
): string {
  if (!sentences.length) return "";
  const score = new Map<number, number>();
  const add = (i: number | undefined, n: number) => i !== undefined && score.set(i, (score.get(i) ?? 0) + n);
  // Names count, but only up to two: a sentence listing the whole party isn't a bigger moment.
  const names = new Map<number, number>();
  for (const m of mentions) for (const s of m.sentences) names.set(s, (names.get(s) ?? 0) + 1);
  for (const [i, n] of names) add(i, Math.min(2, n));
  // Where a place is first named is usually where the party arrives; a new name, someone they meet.
  for (const m of mentions) if (m.kind === "location") add(m.sentences[0], 2);
  for (const n of newNames) add(n.sentences[0], 1);
  // Arriving somewhere named for the first time opens a scene, whether the atlas knows it yet or not.
  const firstNamed = new Set([...mentions.filter((m) => m.kind === "location"), ...newNames].map((m) => m.sentences[0]));
  sentences.forEach((s, i) => {
    if (TRAVEL.test(s.text) && firstNamed.has(i)) add(i, 2);
    if (i === 0) add(i, 2);
    if (i === 0 || sentences[i - 1]!.line !== s.line) add(i, 1);
    if (TRAVEL.test(s.text)) add(i, 2);
    // A resolution late in the night is most likely the climax.
    if (RESOLVED.test(s.text)) add(i, s.start * 3 >= (sentences.at(-1)!.end || 1) * 2 ? 4 : 3);
    if (TROUBLE.test(s.text)) add(i, 1);
    if (/^(meanwhile|and |then |also )/i.test(s.text)) add(i, -2);
    if (/["“”]/.test(s.text)) add(i, -2);
    // Something said again isn't news; an exclamation is the note taker's own highlight.
    if (/\b(again|as usual|once more)\b/i.test(s.text)) add(i, -2);
    if (/!/.test(s.text)) add(i, 1);
  });

  const fits = (s: Sentence) => s.text.length >= 25 && s.text.length <= 320;
  const pool = sentences.filter(fits);
  const candidates = pool.length ? pool : sentences;
  const end = sentences.at(-1)!.end || 1;
  const count = Math.min(7, Math.max(3, Math.round(end / 1100)));
  const at = (s: Sentence) => score.get(s.index) ?? 0;
  // Paragraph number of each sentence: a new line starts a new paragraph.
  const para = new Map<number, number>();
  sentences.forEach((s, i) => para.set(s.index, i === 0 ? 0 : para.get(sentences[i - 1]!.index)! + (sentences[i - 1]!.line !== s.line ? 1 : 0)));
  const apart = (a: Sentence, b: Sentence) => Math.abs(para.get(a.index)! - para.get(b.index)!) >= 2;
  const best = (xs: Sentence[]) => xs.reduce<Sentence | undefined>((a, s) => (!a || at(s) > at(a) ? s : a), undefined);

  // The opening and the end of the night always; then the strongest sentences elsewhere, at most
  // one per stretch of paragraphs, so every scene has a chance.
  // The note taker's highlights first, however long; then the opening and the end of the night.
  const highlights = sentences.filter((s) => s.highlight);
  let picks = [...highlights];
  const opening = best(candidates.filter((s) => s.start < end * 0.1)) ?? candidates[0]!;
  if (!picks.includes(opening) && picks.every((p) => apart(p, opening))) picks.push(opening);
  const ending = best(candidates.filter((s) => s.start >= end * 0.85 && picks.every((p) => p === s || apart(p, s))));
  if (ending && !picks.includes(ending)) picks.push(ending);
  // Each third of the night gets its share first, so a long last act isn't squeezed out by a busy start.
  const third = (s: Sentence) => Math.min(2, Math.floor((s.start * 3) / end));
  const share = Math.ceil(count / 3);
  const ranked = [...candidates].sort((a, b) => at(b) - at(a) || a.index - b.index);
  for (const fair of [true, false]) {
    for (const s of ranked) {
      if (picks.length >= count) break;
      if (picks.includes(s) || !picks.every((p) => apart(p, s))) continue;
      if (fair && picks.filter((p) => third(p) === third(s)).length >= share) continue;
      picks.push(s);
    }
  }
  picks.sort((a, b) => a.index - b.index);
  const length = (xs: Sentence[]) => xs.reduce((n, s) => n + s.text.length + 1, -1);
  // Too long: drop the weakest pick, keeping highlights, then the opening and the end, longest.
  const limit = Math.max(max, length(highlights));
  while (length(picks) > limit) {
    const droppable = picks.filter((s) => !s.highlight);
    const inner = droppable.length > 2 ? droppable.slice(1, -1) : droppable;
    if (!inner.length) break;
    const weakest = inner.reduce((a, s) => (at(s) < at(a) ? s : a));
    picks = picks.filter((s) => s !== weakest);
  }
  return picks.map((s) => s.text).join(" ");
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
