// Claude sorts a night's notes into an episode: title, recap (the episode summary the journal, the
// home page and the Discord post show), the route the party actually travelled (its last stop is
// where they ended up), who was there, which new names are new people or places, which lore moved,
// and the key moments.
// Served by api/recap-draft.ts on Vercel and by the dev server's /api passthrough (vite.config.ts).
// ANTHROPIC_API_KEY is a server-only secret: it bills the campaign owner's account, so it never
// reaches the browser and is never a VITE_ variable. Only an owner or editor of the campaign may
// sort; that is checked against Supabase with the caller's own sign-in token.
// The result is a suggestion: the sort page shows it for review and nothing is saved until an
// editor adds the episode. Only ids from the campaign the page sent survive; new names can only
// be ones the page's own matcher found in the notes.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export type DraftEnv = {
  ANTHROPIC_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
};

export type Named = { id: string; name: string; aliases?: string[] };

export type DraftRequest = {
  campaignId: string;
  /** The notes split into sentences; everything cites them by index. */
  sentences: string[];
  /** The whole campaign, so misspellings and nicknames can be matched. */
  places: Named[];
  people: Named[];
  lore: Named[];
  /** Capitalised names in the notes the campaign doesn't know yet. */
  candidates: string[];
};

/** A new name the draft refers to before it has an id. */
export const NEW = "new:";

export const MOMENT_KINDS = ["event", "encounter", "discovery", "battle", "departure"] as const;

/** What Claude is asked to return. */
export const DraftOutput = z.object({
  title: z.string(),
  recap: z.string(),
  route: z.array(z.object({ placeId: z.string(), sentence: z.number().int() })),
  people: z.array(z.string()),
  newNames: z.array(z.object({ name: z.string(), kind: z.enum(["character", "place", "ignore"]), sameAs: z.string().nullable() })),
  lore: z.array(z.object({ loreId: z.string(), beat: z.string() })),
  moments: z.array(
    z.object({
      kind: z.enum(MOMENT_KINDS),
      title: z.string(),
      summary: z.string(),
      placeId: z.string().nullable(),
      characterIds: z.array(z.string()),
      sentences: z.array(z.number().int()),
    }),
  ),
});
export type DraftOutput = z.infer<typeof DraftOutput>;

export type DraftMoment = DraftOutput["moments"][number];
export type NewNameCall = { name: string; kind: "character" | "place" | "ignore"; sameAs: string | null };
export type Draft = {
  title: string;
  recap: string;
  route: { placeId: string; sentence: number | null }[];
  people: string[];
  newNames: NewNameCall[];
  lore: { loreId: string; beat: string }[];
  moments: DraftMoment[];
};

export type DraftError = "not-configured" | "bad-request" | "signed-out" | "not-an-editor" | "draft-failed" | "refused";

const MAX_SENTENCES = 1500;
const MAX_NOTES = 100_000;
const MAX_MOMENTS = 12;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (error: DraftError, status: number) => json({ error }, status);

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

function named(v: unknown, max: number): Named[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: Named[] = [];
  for (const x of v) {
    const r = (x ?? {}) as Named;
    const id = str(r.id, 120);
    const name = str(r.name, 160);
    if (!id || !name) return null;
    const aliases = Array.isArray(r.aliases) ? r.aliases.map((a) => str(a, 120)).filter((a): a is string => !!a).slice(0, 12) : [];
    out.push(aliases.length ? { id, name, aliases } : { id, name });
  }
  return out;
}

/** The request body, or null if anything is missing or oversized. */
export function parseDraftRequest(body: unknown): DraftRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const campaignId = str(b.campaignId, 64);
  const places = named(b.places, 1000);
  const people = named(b.people, 1000);
  const lore = named(b.lore ?? [], 1000);
  if (!campaignId || !places || !people || !lore || !Array.isArray(b.sentences) || b.sentences.length === 0 || b.sentences.length > MAX_SENTENCES) return null;
  if (!b.sentences.every((s) => typeof s === "string")) return null;
  const sentences = b.sentences as string[];
  if (sentences.reduce((n, s) => n + s.length, 0) > MAX_NOTES) return null;
  const rawCandidates = b.candidates ?? [];
  if (!Array.isArray(rawCandidates) || rawCandidates.length > 200) return null;
  const candidates = rawCandidates.map((c) => str(c, 80)).filter((c): c is string => !!c);
  return { campaignId, sentences, places, people, lore, candidates };
}

export const SYSTEM = `You are the chronicler of a Dungeons & Dragons campaign set in the world of Dirge. After each session, one player's notes are sorted into an episode of the party's journal. Players read the recap to remember what happened, and the route moves the party's pin on the campaign map.

You're given the campaign's known places, people and lore (id: name, then any other spellings), the capitalised names in the notes the campaign doesn't know yet (candidates), and the notes as numbered sentences. Notes are typed fast at the table: expect misspellings, nicknames and "we" for the party.

Return:
- title: 3 to 7 words naming what the session was about, like a chapter title, true to the notes.
- recap: 3 to 5 sentences, past tense, third person, covering the whole session from start to finish, not only its opening. Name the characters; never write "we" or "the players". This is the episode summary everyone reads. Note sentences starting with ★ were marked by the note taker as the night's highlights: the recap must include each of them, in your own words, keeping what made it memorable or funny.
- route: the places the party actually went, in the order they were there, each with the number of the sentence that shows it. Leave out places that are only talked about, remembered, warned of or planned. The last entry must be where the party was when the session ended. Use a place inside a city only when the notes put the party there.
- people: everyone who was present or took part, party and others.
- newNames: one entry for every candidate. kind "character" or "place" if it's a new person or place, otherwise "ignore" (an ordinary word, an item, a deity only sworn by, or similar). If a candidate is a misspelling or other name of a known place or person, set sameAs to that id and kind to "ignore"; otherwise sameAs is null.
- lore: known lore entries the session moved: a revelation, a change, a step forward. beat is one sentence saying what changed, or "" if it was only mentioned in passing (then leave it out unless it matters).
- moments: the session's key beats in order, usually 3 to 8. A headline title of at most 8 words (not a copy of a note sentence), a summary of 1 or 2 sentences that adds detail the recap doesn't, a kind ("battle" for a fight, "encounter" for meeting someone, "discovery" for learning or finding something, "departure" for leaving a place, otherwise "event"), the place it happened (or null), who was involved, and the numbers of the note sentences it comes from.

Refer to known places, people and lore only by their ids. Refer to a new person or place as "new:" followed by the candidate exactly as given (for example "new:Talan"), and only if newNames gives it that kind. Only use what the notes say: don't invent events, names, motives or outcomes, and don't resolve anything the notes leave open.`;

const list = (xs: Named[]) =>
  xs.length ? xs.map((x) => `- ${x.id}: ${x.name}${x.aliases?.length ? ` (also: ${x.aliases.join(", ")})` : ""}`).join("\n") : "(none)";

/** The user turn: the campaign, the candidates, then the numbered notes. */
export function draftPrompt(r: DraftRequest): string {
  return [
    `<places>\n${list(r.places)}\n</places>`,
    `<people>\n${list(r.people)}\n</people>`,
    `<lore>\n${list(r.lore)}\n</lore>`,
    `<candidates>\n${r.candidates.length ? r.candidates.map((c) => `- ${c}`).join("\n") : "(none)"}\n</candidates>`,
    `<notes>\n${r.sentences.map((s, i) => `[${i}] ${s}`).join("\n")}\n</notes>`,
  ].join("\n\n");
}

const clip = (s: string, n: number) => {
  const t = s.trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** Keeps only what the sort page can trust: known ids, real candidates and sentence numbers, sane lengths. */
export function cleanDraft(out: DraftOutput, r: DraftRequest): Draft {
  const knownPlaces = new Set(r.places.map((p) => p.id));
  const knownPeople = new Set(r.people.map((p) => p.id));
  const knownLore = new Set(r.lore.map((l) => l.id));
  const candidates = new Map(r.candidates.map((c) => [c.toLowerCase(), c]));
  const sentence = (i: number | null | undefined) => (typeof i === "number" && i >= 0 && i < r.sentences.length ? i : null);

  // One call per candidate, first answer wins.
  const newNames: NewNameCall[] = [];
  for (const n of out.newNames) {
    const name = candidates.get(n.name.trim().toLowerCase());
    if (!name || newNames.some((x) => x.name === name)) continue;
    const sameAs = n.sameAs && (knownPlaces.has(n.sameAs) || knownPeople.has(n.sameAs)) ? n.sameAs : null;
    newNames.push({ name, kind: sameAs ? "ignore" : n.kind, sameAs });
  }
  const call = (name: string) => newNames.find((x) => x.name.toLowerCase() === name.toLowerCase());
  /** A known id, a "new:" name of the right kind, or a new name that turned out to be a known one. */
  const ref = (id: string, kind: "place" | "character"): string | null => {
    const known = kind === "place" ? knownPlaces : knownPeople;
    if (known.has(id)) return id;
    if (!id.startsWith(NEW)) return null;
    const c = call(id.slice(NEW.length).trim());
    if (!c) return null;
    if (c.sameAs) return known.has(c.sameAs) ? c.sameAs : null;
    return c.kind === kind ? NEW + c.name : null;
  };

  const route: Draft["route"] = [];
  for (const stop of out.route) {
    const placeId = ref(stop.placeId, "place");
    if (placeId && route.at(-1)?.placeId !== placeId) route.push({ placeId, sentence: sentence(stop.sentence) });
  }

  const moments = out.moments
    .filter((m) => m.title.trim())
    .slice(0, MAX_MOMENTS)
    .map((m) => ({
      kind: m.kind,
      title: clip(m.title, 90),
      summary: clip(m.summary, 500),
      placeId: m.placeId ? ref(m.placeId, "place") : null,
      characterIds: uniq(m.characterIds.map((id) => ref(id, "character")).filter((id): id is string => !!id)),
      sentences: uniq(m.sentences.map(sentence).filter((i): i is number => i !== null)).sort((a, b) => a - b),
    }));

  return {
    title: clip(out.title, 120),
    recap: clip(out.recap, 1500),
    route,
    people: uniq(out.people.map((id) => ref(id, "character")).filter((id): id is string => !!id)),
    newNames,
    lore: out.lore.filter((l, i, a) => knownLore.has(l.loreId) && a.findIndex((x) => x.loreId === l.loreId) === i).map((l) => ({ loreId: l.loreId, beat: clip(l.beat, 400) })),
    moments,
  };
}

/** Asks Claude. Returns null when the request was declined. */
export type AskClaude = (apiKey: string, r: DraftRequest) => Promise<DraftOutput | null>;

export const askClaude: AskClaude = async (apiKey, r) => {
  const client = new Anthropic({ apiKey });
  const res = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(DraftOutput) },
    system: SYSTEM,
    messages: [{ role: "user", content: draftPrompt(r) }],
  });
  if (res.stop_reason === "refusal") return null;
  if (!res.parsed_output) throw new Error(`No draft (stop: ${res.stop_reason})`);
  return res.parsed_output;
};

export async function handleDraftRequest(request: Request, env: DraftEnv, ask: AskClaude = askClaude, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const { ANTHROPIC_API_KEY: key, SUPABASE_URL: sb, SUPABASE_ANON_KEY: anon } = env;
  if (!key || !sb || !anon) return fail("not-configured", 503);

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return fail("signed-out", 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("bad-request", 400);
  }
  const draft = parseDraftRequest(body);
  if (!draft) return fail("bad-request", 400);

  // Asked as the caller: the database answers from their own membership.
  const check = await fetchImpl(`${sb.replace(/\/$/, "")}/rest/v1/rpc/can_edit_campaign`, {
    method: "POST",
    headers: { apikey: anon, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ p_campaign_id: draft.campaignId }),
  }).catch(() => null);
  if (!check) return fail("draft-failed", 502);
  if (check.status === 401) return fail("signed-out", 401);
  if (!check.ok || (await check.json().catch(() => false)) !== true) return fail("not-an-editor", 403);

  let out: DraftOutput | null;
  try {
    out = await ask(key, draft);
  } catch {
    return fail("draft-failed", 502);
  }
  if (!out) return fail("refused", 422);
  return json(cleanDraft(out, draft), 200);
}
