// The DM's view of the table: the party at a glance with live HP from D&D Beyond, the initiative
// tracker, and the 2024 conditions. Everything here stays on the DM's device except the turn
// order players see during a fight (names, round, conditions: see domain/tableTurns).
import { ArrowDownWideNarrow, Castle, Check, ChevronDown, ChevronsDownUp, ChevronsUpDown, BookOpenText, ChevronLeft, ChevronRight, Dices, Flag, GripVertical, Lock, NotebookPen, Plus, RefreshCw, Sparkles, Search, Skull, Swords, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { CONDITIONS, RULES_SOURCE, searchRules, type RuleEntry } from "@/domain/conditions";
import {
  addCondition,
  addLair,
  addMonsters,
  addParty,
  changeHp,
  applyRolls,
  endCombat,
  groupOf,
  markDowned,
  rollD20,
  moveTo,
  nextTurn,
  parseEncounter,
  pcHp,
  previousTurn,
  remove,
  rename,
  removeCondition,
  setInit,
  sortByInitiative,
  turnOrder,
  type Combatant,
  type Encounter,
  type MonsterInput,
  type PartyMember,
} from "@/domain/initiative";
import { isMemory } from "@/domain/sessionNotes";
import { fightLine, summarizeFight } from "@/domain/fights";
import { isOwnNote } from "@/domain/access";
import { shareTurns, turnsKey } from "@/domain/tableTurns";
import type { Character, FightSummary, Note } from "@/domain/schema";
import { hpPercent, hpTone, useLiveParty, type LiveQuery } from "./liveParty";
import { Textarea } from "@/components/ui/input";
import { MemoryCard, newMemory } from "../memories/memories";
import { cn } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { TableHeader, TonightsGoal } from "./table";
import { StatCard, useStatBlocks } from "./StatCard";
import { searchStatBlocks } from "@/data/srd";
import type { StatBlock } from "@/domain/statblock";

const POLL_MS = 15_000;
const EXPANDED_KEY = "unrooted-kin:dm-cards-expanded";
const signed = (n: number | null | undefined) => (n == null ? "—" : n >= 0 ? `+${n}` : `${n}`);

/** Seconds since, ticking. */
function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
};

/** The tracker lives in this browser, one per campaign. */
const encounterKey = (campaignId: string | null) => `unrooted-kin:encounter:${campaignId ?? "none"}`;

function useEncounter(campaignId: string | null) {
  const key = encounterKey(campaignId);
  const [e, setE] = useState<Encounter>(() => parseEncounter(localStorage.getItem(key)));
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(e));
  }, [key, e]);
  // Monsters added from the DM desk in another tab show up here too.
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === key) setE(parseEncounter(ev.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);
  return [e, setE] as const;
}

/** Puts monsters into this browser's tracker from elsewhere (the DM desk's bestiary). */
export function addToTracker(campaignId: string | null, m: MonsterInput) {
  const key = encounterKey(campaignId);
  localStorage.setItem(key, JSON.stringify(addMonsters(parseEncounter(localStorage.getItem(key)), m)));
}

const HEARTBEAT_MS = 10 * 60_000;

/**
 * Publishes what players may see of the tracker (order, round, whose turn, conditions) whenever
 * it changes, and again every few minutes mid-fight so a long turn doesn't read as stale.
 * Ending the fight clears it. Opening the screen with no fight clears nothing, so a second
 * device of the DM's can't wipe a fight running on the first.
 */
function usePublishTurns(encounter: Encounter) {
  const { campaignId, supabaseRepo } = useSession();
  const shared = shareTurns(encounter);
  const key = turnsKey(shared);
  const last = useRef<string | null>(null);
  const latest = useRef(shared);
  latest.current = shared;
  useEffect(() => {
    if (!supabaseRepo || !campaignId) return;
    if (last.current === null && !key) {
      last.current = key;
      return;
    }
    if (last.current === key) return;
    last.current = key;
    const t = setTimeout(() => {
      supabaseRepo.publishTableTurns(campaignId, latest.current).catch((err) => console.warn(err));
    }, 300);
    return () => clearTimeout(t);
  }, [key, campaignId, supabaseRepo]);
  useEffect(() => {
    if (!supabaseRepo || !campaignId || !key) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") supabaseRepo.publishTableTurns(campaignId, latest.current).catch((err) => console.warn(err));
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [key, campaignId, supabaseRepo]);
}

export function DmScreen() {
  const data = useCampaign();
  const { campaignId } = useSession();
  const party = useMemo(() => data.characters.filter((c) => c.kind === "party").sort((a, b) => a.name.localeCompare(b.name)), [data.characters]);
  const live = useLiveParty(party, POLL_MS);
  const [encounter, setEncounter] = useEncounter(campaignId);
  usePublishTurns(encounter);
  const [rule, setRuleOnly] = useState<string | null>(null);
  const [side, setSide] = useState<"notes" | "rules">("notes");
  /** Opening a rule from a chip shows the Rules tab. */
  const setRule = (id: string | null) => {
    setRuleOnly(id);
    if (id) setSide("rules");
  };
  const byCharacter = useMemo(() => new Map(party.map((c) => [c.id, c])), [party]);
  const fighting = encounter.round > 0;
  // In combat the cards fold into a strip so the tracker gets the screen; his choice sticks on this laptop.
  const [expanded, setExpandedState] = useState(() => localStorage.getItem(EXPANDED_KEY) === "1");
  const setExpanded = (v: boolean) => {
    localStorage.setItem(EXPANDED_KEY, v ? "1" : "0");
    setExpandedState(v);
  };
  const compact = fighting && !expanded;

  const sheetOf = (c: Character) => live.byId.get(c.id)?.data?.stats ?? c.sheet?.stats ?? null;
  const liveHp = (characterId: string | undefined) => (characterId ? (live.byId.get(characterId)?.data?.live.hp ?? null) : null);
  // Someone at 0 on their sheet went down in this fight, even if they're healed before the end.
  const downKey = fighting ? encounter.combatants.filter((c) => c.kind === "pc" && liveHp(c.characterId) === 0).map((c) => c.id).join(",") : "";
  useEffect(() => {
    if (downKey) setEncounter((x) => markDowned(x, downKey.split(",")));
  }, [downKey, setEncounter]);
  const members: PartyMember[] = party.map((c) => {
    const s = sheetOf(c);
    return { characterId: c.id, name: c.name.split(" ")[0]!, initBonus: s?.initiative ?? null, maxHp: s?.maxHp ?? null, ac: s?.ac ?? null };
  });

  return (
    <PageFrame wide>
      {!fighting && <TableHeader />}
      {!fighting && <TonightsGoal className="mt-3" />}
      <section className={fighting ? undefined : "mt-5"}>
        <div className="mb-2 flex items-center gap-3">
          <h2 className="eyebrow">The party</h2>
          <span className="flex-1" />
          {fighting && (
            <button type="button" onClick={() => setExpanded(!expanded)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-forest" aria-pressed={expanded}>
              {expanded ? <ChevronsDownUp className="size-3.5 text-forest" aria-hidden /> : <ChevronsUpDown className="size-3.5 text-forest" aria-hidden />}
              {expanded ? "Compact for combat" : "Full cards"}
            </button>
          )}
          <button type="button" onClick={live.refreshAll} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-forest" title="Pull every sheet from D&D Beyond now">
            <RefreshCw className={cn("size-3.5 text-forest", live.refreshing && "animate-spin")} aria-hidden /> Refresh sheets
          </button>
        </div>
        {compact ? (
          <PartyStrip
            party={party}
            live={live.byId}
            encounter={encounter}
            onRule={setRule}
            onJoin={(id) => setEncounter((x) => addParty(x, members.filter((m) => m.characterId === id)))}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            {party.map((c) => (
              <PartyCard key={c.id} c={c} q={live.byId.get(c.id)} onRule={setRule} />
            ))}
          </div>
        )}
      </section>

      <div className={cn("grid gap-8 lg:grid-cols-[3fr_2fr] lg:items-start", compact ? "mt-5" : "mt-8")}>
        <Tracker e={encounter} set={setEncounter} members={members} characters={byCharacter} liveHp={liveHp} onRule={setRule} />
        <aside className="min-w-0 lg:sticky lg:top-0 lg:max-h-[calc(var(--dvh)*100-7rem)] lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:thin]">
          <div role="tablist" aria-label="DM panel" className="mb-3 flex gap-1 rounded-lg bg-parchment/70 p-0.5">
            {(
              [
                ["notes", "My notes", NotebookPen],
                ["rules", "Conditions & rules", BookOpenText],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={side === v}
                onClick={() => setSide(v)}
                className={cn("flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 font-ledger text-ui tracking-[0.03em]", side === v ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest")}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>
          {side === "notes" ? <DmNotes /> : <RulesPanel open={rule} onOpen={setRuleOnly} />}
        </aside>
      </div>
    </PageFrame>
  );
}


function PartyCard({ c, q, onRule }: { c: Character; q: LiveQuery | undefined; onRule: (id: string) => void }) {
  const now = useNow();
  const s = q?.data?.stats ?? c.sheet?.stats ?? null;
  const live = q?.data?.live ?? null;
  const skill = (name: string) => s?.skills.find((k) => k.name === name)?.mod;
  const passive = (name: string) => (skill(name) == null ? "—" : 10 + skill(name)!);
  const dc = s?.spellcasting[0]?.dc;
  const hp = live?.hp ?? null;
  const max = live?.maxHp ?? s?.maxHp ?? null;
  const pct = hpPercent(hp, max);
  const down = hp === 0;

  return (
    <article className={cn("rounded-xl border bg-card p-3", down ? "border-rust" : "border-line")}>
      <header className="flex items-center gap-2">
        <CharacterAvatar character={c} size={44} />
        <Link to={`/characters/${c.id}`} className="min-w-0 flex-1 truncate font-book text-lg font-semibold hover:text-forest">
          {c.name.split(" ")[0]}
        </Link>
        <span className="rounded-md bg-parchment px-2 py-0.5 font-sans text-sm font-bold" title="Armor Class">AC {s?.ac ?? "—"}</span>
      </header>

      {!c.sheet ? (
        <p className="mt-3 text-sm text-ink-soft">No D&D Beyond sheet linked.</p>
      ) : (
        <>
          <div className="mt-2.5">
            <div className="flex items-baseline gap-1.5 font-sans">
              <span className={cn("text-3xl leading-none font-bold tabular-nums", down && "text-rust")}>{hp ?? "—"}</span>
              <span className="text-ui text-ink-soft tabular-nums">/ {max ?? "—"} HP</span>
              {live && live.temp > 0 && <span className="ml-1 rounded bg-sky-wash px-1.5 text-xs font-semibold text-sky tabular-nums">+{live.temp} temp</span>}
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-parchment" aria-hidden>
              <div className={cn("h-full rounded-full", hpTone(pct))} style={{ width: `${pct ?? 0}%` }} />
            </div>
            {down && live && (
              <p className="mt-1.5 flex items-center gap-1.5 text-sm text-rust">
                <Skull className="size-3.5" aria-hidden />
                {live.deathSaves.stable ? "Stable" : `Death saves: ${live.deathSaves.successes} ✓ · ${live.deathSaves.failures} ✗`}
              </p>
            )}
          </div>

          <dl className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-1.5 font-sans text-xs">
            <Stat label="Init" value={signed(s?.initiative)} />
            <Stat label="Speed" value={s?.speed != null ? `${s.speed} ft` : "—"} />
            <Stat label="Spell DC" value={dc ?? "—"} />
            <Stat label="Perception" value={s?.passivePerception ?? passive("Perception")} hint="Passive Perception" />
            <Stat label="Insight" value={passive("Insight")} hint="Passive Insight" />
            <Stat label="Investig." value={passive("Investigation")} hint="Passive Investigation" />
          </dl>

          {live && live.conditions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {live.conditions.map((k) => (
                <ConditionChip key={k.name} name={k.name} level={k.level} onOpen={onRule} />
              ))}
            </div>
          )}

          <p className="mt-2 text-xs text-ink-faint">
            {q?.isError ? (
              <span className="text-rust">Couldn't reach the sheet{q.data ? `; showing ${ago(q.data.at, now)}` : ""}.</span>
            ) : q?.data ? (
              `From D&D Beyond · ${ago(q.data.at, now)}`
            ) : (
              "Reading the sheet…"
            )}
          </p>
        </>
      )}
    </article>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div title={hint}>
      <dt className="text-xs tracking-[0.06em] text-ink-faint uppercase">{label}</dt>
      <dd className="text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function ConditionChip({ name, level, rounds, onOpen, onRemove }: { name: string; level?: number; rounds?: number | null; onOpen: (id: string) => void; onRemove?: () => void }) {
  const entry = CONDITIONS.find((c) => c.name === name);
  return (
    <span className="inline-flex items-center rounded-full border border-gold/50 bg-gold-wash text-xs text-gold-ink">
      <button type="button" className="py-0.5 pr-1 pl-2 hover:underline" title={entry?.gist} onClick={() => entry && onOpen(entry.id)}>
        {name}
        {level ? ` ${level}` : ""}
        {rounds ? ` · ${rounds}r` : ""}
      </button>
      {onRemove && (
        <button type="button" className="rounded-full p-0.5 pr-1.5 hover:text-rust" aria-label={`Remove ${name}`} onClick={onRemove}>
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5 text-sm font-medium hover:border-forest disabled:opacity-50 disabled:hover:border-line";
const field = "rounded-md border border-line bg-card px-2 py-1 text-ui tabular-nums focus:border-forest focus:outline-none";

function Tracker({
  e,
  set,
  members,
  characters,
  liveHp,
  onRule,
}: {
  e: Encounter;
  set: (f: (e: Encounter) => Encounter) => void;
  members: PartyMember[];
  characters: Map<string, Character>;
  liveHp: (characterId: string | undefined) => number | null;
  onRule: (id: string) => void;
}) {
  const order = turnOrder(e);
  const blocks = useStatBlocks();
  const missing = members.filter((m) => !e.combatants.some((c) => c.characterId === m.characterId));
  const fighting = e.round > 0;
  const newcomers = fighting ? e.combatants.filter((c) => c.init === null).length : 0;
  const [rolling, setRolling] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState(false);
  const [joiningOpen, setJoiningOpen] = useState(false);
  // Who sits this fight out (character ids). Everyone's in by default; reset each time the panel opens.
  const [out, setOut] = useState<Set<string>>(() => new Set());
  const joining = members.filter((m) => !out.has(m.characterId));
  const openRoll = () => {
    if (!fighting) setOut(new Set());
    setRolling(true);
  };
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

  const drop = () => {
    if (dragId !== null && dropAt !== null) {
      const from = order.findIndex((c) => c.id === dragId);
      set((x) => moveTo(x, dragId, dropAt > from ? dropAt - 1 : dropAt));
    }
    setDragId(null);
    setDropAt(null);
  };

  return (
    <section className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="eyebrow mr-2">Initiative{fighting && <span className="ml-2 text-ink normal-case">· Round {e.round}</span>}</h2>
        <span className="flex-1" />
        {fighting && missing.length > 0 && (
          <button type="button" className={btn} onClick={() => setJoiningOpen(!joiningOpen)} aria-expanded={joiningOpen}>
            <UserPlus className="size-3.5" aria-hidden /> Add a member
          </button>
        )}
        {newcomers > 0 && (
          <button type="button" className={btn} onClick={openRoll}>
            <Dices className="size-3.5" aria-hidden /> Roll for newcomers ({newcomers})
          </button>
        )}
        {e.order && (
          <button type="button" className={btn} onClick={() => set(sortByInitiative)} title="Drop the dragged order and sort by the rolls entered">
            <ArrowDownWideNarrow className="size-3.5" aria-hidden /> Sort by roll
          </button>
        )}
        {fighting ? (
          <>
            <button type="button" className={btn} onClick={() => setAdding(!adding)} aria-expanded={adding} title="Add monsters or a lair action mid-fight">
              <Plus className="size-3.5" aria-hidden /> Monster
            </button>
            <button type="button" className={btn} onClick={() => set(previousTurn)} aria-label="Previous turn"><ChevronLeft className="size-3.5" /></button>
            <button type="button" className={cn(btn, "border-forest bg-forest text-on-accent hover:bg-forest-deep")} onClick={() => set(nextTurn)}>
              Next turn <ChevronRight className="size-3.5" aria-hidden />
            </button>
            <button type="button" className={btn} onClick={() => setEnding(true)}>
              <Flag className="size-3.5" aria-hidden /> End
            </button>
          </>
        ) : (
          <button type="button" className={cn(btn, "border-forest bg-forest text-on-accent hover:bg-forest-deep")} disabled={!e.combatants.length && !members.length} onClick={openRoll}>
            <Dices className="size-3.5" aria-hidden /> Roll initiative!
          </button>
        )}
      </div>

      {fighting && joiningOpen && missing.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2">
          <span className="eyebrow mr-1">Bring in</span>
          {missing.map((m) => {
            const character = characters.get(m.characterId);
            return (
              <button
                key={m.characterId}
                type="button"
                onClick={() => {
                  set((x) => addParty(x, [m]));
                  if (missing.length === 1) setJoiningOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-line py-0.5 pr-3 pl-0.5 text-ui font-medium hover:border-forest hover:bg-forest-wash"
              >
                {character && <CharacterAvatar character={character} size={24} />}
                {m.name}
              </button>
            );
          })}
          {missing.length > 1 && (
            <button
              type="button"
              className={cn(btn, "py-1")}
              onClick={() => {
                set((x) => addParty(x, members));
                setJoiningOpen(false);
              }}
            >
              <Check className="size-3.5" aria-hidden /> Everyone
            </button>
          )}
          <span className="flex-1" />
          <span className="text-sm text-ink-soft">Then roll for newcomers.</span>
        </div>
      )}

      {(!fighting || adding) && (
        <AddMonster
          blocks={blocks.list}
          onAdd={(m) => {
            set((x) => addMonsters(x, m));
            if (fighting) setAdding(false);
          }}
          onLair={() => {
            set((x) => addLair(x));
            if (fighting) setAdding(false);
          }}
        />
      )}

      {order.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-ui text-ink-soft">
          Add this fight's monsters above, then press Roll initiative! Click names there to choose who's in the fight; the rest stay out.
        </p>
      ) : (
        <ol
          className="space-y-1.5"
          onDragOver={(ev) => {
            if (!dragId) return;
            ev.preventDefault();
            const rows = [...ev.currentTarget.children] as HTMLElement[];
            const i = rows.findIndex((r) => ev.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
            setDropAt(i < 0 ? rows.length : i);
          }}
          onDrop={(ev) => {
            ev.preventDefault();
            drop();
          }}
        >
          {order.map((c, i) => (
            <Row
              key={c.id}
              c={c}
              character={c.characterId ? characters.get(c.characterId) : undefined}
              block={c.statblock ? blocks.byKey.get(c.statblock) : undefined}
              active={c.id === e.turnId}
              set={set}
              sheetHp={c.kind === "pc" ? liveHp(c.characterId) : null}
              onRule={onRule}
              dragging={dragId === c.id}
              dropBefore={dragId !== null && dropAt === i}
              dropAfter={dragId !== null && dropAt === order.length && i === order.length - 1}
              onDragStart={() => setDragId(c.id)}
              onDragEnd={() => {
                setDragId(null);
                setDropAt(null);
              }}
              onMove={(by) => set((x) => moveTo(x, c.id, i + by))}
            />
          ))}
        </ol>
      )}
      {ending && (
        <EndFightPanel
          e={e}
          characters={characters}
          liveHp={liveHp}
          onClose={() => setEnding(false)}
          onEnd={() => {
            set(endCombat);
            setEnding(false);
          }}
        />
      )}
      {rolling && (
        <RollPanel
          // Before the fight the party is in the panel but only joins the tracker on Start.
          e={fighting ? e : addParty(e, members)}
          characters={characters}
          picker={
            fighting
              ? undefined
              : {
                  members,
                  out,
                  toggle: (id) =>
                    setOut((s) => {
                      const next = new Set(s);
                      if (!next.delete(id)) next.add(id);
                      return next;
                    }),
                  everyone: () => setOut(new Set()),
                }
          }
          onClose={() => setRolling(false)}
          onApply={(rolls) => {
            set((x) => applyRolls(fighting ? x : addParty(x, joining), rolls));
            setRolling(false);
          }}
        />
      )}
    </section>
  );
}

function Row({
  c,
  character,
  block,
  active,
  set,
  sheetHp,
  onRule,
  dragging,
  dropBefore,
  dropAfter,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  c: Combatant;
  character: Character | undefined;
  block: StatBlock | undefined;
  active: boolean;
  set: (f: (e: Encounter) => Encounter) => void;
  sheetHp: number | null;
  onRule: (id: string) => void;
  dragging: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  const [amount, setAmount] = useState("");
  const [cond, setCond] = useState("");
  const [picking, setPicking] = useState(false);
  const li = useRef<HTMLLIElement>(null);
  // Follow the turn: when it comes round to this row, bring it on screen if it isn't.
  useEffect(() => {
    if (active) li.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  const [rounds, setRounds] = useState("");
  // A monster's card opens when its turn comes and closes when the turn passes, unless the DM
  // opened it himself (pinned): then it stays until he closes it.
  const [cardOpen, setCardOpen] = useState(active);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (active) setCardOpen(true);
    else if (!pinned) setCardOpen(false);
  }, [active, pinned]);
  const toggleCard = () => {
    setPinned(!cardOpen);
    setCardOpen(!cardOpen);
  };
  // Only the handle starts a drag, so the inputs in the row keep working normally.
  const [armed, setArmed] = useState(false);
  const hp = c.kind === "pc" ? pcHp(c, sheetHp) : c.hp;
  const fromSheet = c.kind === "pc" && hp === sheetHp && sheetHp !== null;
  const apply = (sign: 1 | -1) => {
    const n = Number.parseInt(amount, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    set((x) => changeHp(x, c.id, sign * n, sheetHp));
    setAmount("");
  };
  const addCond = (ev: FormEvent) => {
    ev.preventDefault();
    if (!cond) return;
    const r = Number.parseInt(rounds, 10);
    set((x) => addCondition(x, c.id, { name: cond, rounds: Number.isFinite(r) && r > 0 ? r : null }));
    closePicker();
  };
  const closePicker = () => {
    setCond("");
    setRounds("");
    setPicking(false);
  };
  const down = hp === 0;

  return (
    <li
      ref={li}
      draggable={armed}
      onDragStart={(ev) => {
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", c.name);
        onDragStart();
      }}
      onDragEnd={() => {
        setArmed(false);
        onDragEnd();
      }}
      className={cn(
        "relative rounded-xl border bg-card py-2 pr-2 pl-1",
        active ? "border-forest ring-2 ring-forest/25" : "border-line",
        down && "opacity-70",
        dragging && "opacity-40",
        dropBefore && "before:absolute before:inset-x-2 before:-top-1.25 before:h-0.5 before:rounded before:bg-forest",
        dropAfter && "after:absolute after:inset-x-2 after:-bottom-1.25 after:h-0.5 after:rounded after:bg-forest",
      )}
      aria-current={active ? "step" : undefined}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="cursor-grab touch-none rounded p-1 text-ink-faint hover:text-ink active:cursor-grabbing"
          aria-label={`Move ${c.name} (arrow keys)`}
          title="Drag to change the turn order"
          onPointerDown={() => setArmed(true)}
          onPointerUp={() => setArmed(false)}
          onKeyDown={(ev) => {
            if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
              ev.preventDefault();
              onMove(ev.key === "ArrowUp" ? -1 : 1);
            }
          }}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        {character ? (
          <CharacterAvatar character={character} size={46} />
        ) : c.kind === "lair" ? (
          <span className="grid size-[46px] flex-none place-items-center rounded-full bg-plum-wash text-plum" aria-hidden>
            <Castle className="size-5" />
          </span>
        ) : (
          <span className={cn("grid size-[46px] flex-none place-items-center rounded-full", down ? "bg-rust text-on-accent" : "bg-rust-wash text-rust")} aria-hidden>
            <Skull className="size-5" />
          </span>
        )}
        <InitBox c={c} onCommit={(n) => set((x) => setInit(x, c.id, n))} />
        {c.kind === "lair" ? (
          <>
            <div className="min-w-0 flex-1">
              <input
                className="w-full truncate rounded border border-transparent bg-transparent px-1 font-book text-lg leading-tight font-semibold text-plum hover:border-line focus:border-forest focus:outline-none"
                aria-label="Lair action name"
                value={c.name}
                onChange={(ev) => set((x) => rename(x, c.id, ev.target.value))}
              />
              <p className="px-1 text-xs text-ink-soft">{active ? "▸ Lair action now" : "Lair action · loses ties"}</p>
            </div>
            <button type="button" className="rounded p-1 text-ink-faint hover:text-rust" aria-label={`Remove ${c.name}`} onClick={() => set((x) => remove(x, c.id))}>
              <Trash2 className="size-4" />
            </button>
          </>
        ) : (
        <>
        <div className="min-w-0 flex-1">
          <p className={cn("flex items-center gap-1 font-book text-lg leading-tight font-semibold", c.kind === "monster" && "text-rust")}>
            {active && <span className="text-forest" aria-hidden>▸</span>}
            <span className={cn("truncate", down && c.kind === "monster" && "line-through decoration-2")}>{c.name}</span>
            {block && (
              <button
                type="button"
                className="flex-none rounded p-0.5 text-ink-faint hover:text-forest"
                aria-expanded={cardOpen}
                aria-label={cardOpen ? `Close ${c.name}'s stat card` : `Open ${c.name}'s stat card`}
                title={cardOpen ? "Close the stat card" : "Open the stat card"}
                onClick={toggleCard}
              >
                <ChevronDown className={cn("size-4 transition-transform", cardOpen && "rotate-180")} aria-hidden />
              </button>
            )}
          </p>
          <p className="text-xs text-ink-soft">
            {down ? (
              <span className="font-semibold text-rust">{c.kind === "monster" ? "Defeated · turn skipped" : "Down · death saves"}</span>
            ) : (
              <>AC {c.ac ?? "—"}</>
            )}
          </p>
        </div>
        {c.conditions.length > 0 && (
          // In line with the name, so a condition never adds a line to the row.
          <div className="flex max-w-[45%] flex-wrap justify-end gap-1">
            {c.conditions.map((k) => (
              <ConditionChip key={k.name} name={k.name} level={k.level} rounds={k.rounds} onOpen={onRule} onRemove={() => set((x) => removeCondition(x, c.id, k.name))} />
            ))}
          </div>
        )}
        <span
          className={cn("text-right font-sans text-base font-semibold whitespace-nowrap tabular-nums", down && "text-rust")}
          title={fromSheet ? "From D&D Beyond" : c.kind === "pc" ? "Set here; the sheet takes over when it changes" : undefined}
        >
          {hp ?? "—"}
          <span className="font-normal text-ink-faint">/{c.maxHp ?? "—"}</span>
        </span>
        {picking ? (
          // The picker takes the place of the damage controls, so the row never grows.
          <form
            onSubmit={addCond}
            className="flex items-center gap-1"
            onKeyDown={(ev) => {
              if (ev.key === "Escape") closePicker();
            }}
          >
            <select autoFocus className={cn(field, "py-1 text-sm")} value={cond} onChange={(ev) => setCond(ev.target.value)} aria-label={`Condition for ${c.name}`}>
              <option value="">Condition…</option>
              {CONDITIONS.map((k) => <option key={k.id} value={k.name}>{k.name}</option>)}
            </select>
            {cond && (
              <>
                <input className={cn(field, "w-16 text-sm")} inputMode="numeric" placeholder="rounds" aria-label="Rounds (blank: until removed)" title="Blank: until you remove it" value={rounds} onChange={(ev) => setRounds(ev.target.value.replace(/[^\d]/g, ""))} />
                <button type="submit" className={cn(btn, "px-2 text-gold-ink")}>Add</button>
              </>
            )}
          </form>
        ) : (
          <>
          <input
            className={cn(field, "w-12 text-center")}
            inputMode="numeric"
            aria-label={`Damage or healing for ${c.name}`}
            placeholder="±"
            value={amount}
            onChange={(ev) => setAmount(ev.target.value.replace(/[^\d]/g, ""))}
            onKeyDown={(ev) => ev.key === "Enter" && apply(1)}
          />
          <button type="button" className={cn(btn, "px-2 text-rust")} onClick={() => apply(1)} disabled={hp === null}>Dmg</button>
          <button type="button" className={cn(btn, "px-2 text-forest")} onClick={() => apply(-1)} disabled={hp === null}>Heal</button>
          </>
        )}
        <button
          type="button"
          className={cn("rounded p-1 hover:text-gold-ink", picking ? "text-gold-ink" : "text-ink-faint")}
          aria-label={picking ? "Cancel" : `Add a condition to ${c.name}`}
          aria-expanded={picking}
          title={picking ? "Back to damage and healing" : "Add a condition"}
          onClick={() => (picking ? closePicker() : setPicking(true))}
        >
          {picking ? <X className="size-4" /> : <Sparkles className="size-4" />}
        </button>
        <button type="button" className="rounded p-1 text-ink-faint hover:text-rust" aria-label={`Remove ${c.name}`} onClick={() => set((x) => remove(x, c.id))}>
          <Trash2 className="size-4" />
        </button>
        </>
        )}
      </div>
      {block && cardOpen && <StatCard block={block} live={{ c, active, set }} className="mt-2 ml-9" />}
    </li>
  );
}

function AddMonster({
  blocks,
  onAdd,
  onLair,
}: {
  blocks: readonly StatBlock[];
  onAdd: (m: { name: string; count: number; initBonus: number | null; hp: number | null; ac: number | null; statblock?: string }) => void;
  onLair: () => void;
}) {
  const empty = { name: "", count: "1", init: "", hp: "", ac: "" };
  const [m, setM] = useState(empty);
  // The stat block picked from the search, if any; typing a different name lets it go.
  const [picked, setPicked] = useState<StatBlock | null>(null);
  const [hi, setHi] = useState(0);
  // Escape hides the list until the name changes again.
  const [dismissed, setDismissed] = useState(false);
  const matches = useMemo(() => (picked || dismissed ? [] : searchStatBlocks(blocks, m.name)), [blocks, m.name, picked, dismissed]);
  const int = (v: string) => (v.trim() === "" || !Number.isFinite(Number.parseInt(v, 10)) ? null : Number.parseInt(v, 10));
  const pick = (b: StatBlock) => {
    setPicked(b);
    setM({ ...m, name: b.name, init: String(b.init), hp: String(b.hp), ac: String(b.ac) });
  };
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!m.name.trim()) return;
    onAdd({ name: m.name, count: int(m.count) ?? 1, initBonus: int(m.init), hp: int(m.hp), ac: int(m.ac), ...(picked ? { statblock: picked.key } : {}) });
    setM(empty);
    setPicked(null);
  };
  const input = (key: keyof typeof m, label: string, cls: string, placeholder = "") => (
    <label className="flex flex-col gap-0.5 text-xs tracking-[0.05em] text-ink-faint uppercase">
      {label}
      <input className={cn(field, cls)} placeholder={placeholder} value={m[key]} onChange={(ev) => setM({ ...m, [key]: ev.target.value })} />
    </label>
  );
  return (
    <form onSubmit={submit} className="mb-3 rounded-xl border border-dashed border-line p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="relative flex flex-col gap-0.5 text-xs tracking-[0.05em] text-ink-faint uppercase">
          Monster
          <span className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-ink-faint" aria-hidden />
            <input
              className={cn(field, "w-56 pl-7")}
              placeholder="Search or type a name"
              role="combobox"
              aria-expanded={matches.length > 0}
              aria-controls="monster-matches"
              aria-autocomplete="list"
              value={m.name}
              onChange={(ev) => {
                setM({ ...m, name: ev.target.value });
                setPicked(null);
                setDismissed(false);
                setHi(0);
              }}
              onKeyDown={(ev) => {
                if (!matches.length) return;
                if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                  ev.preventDefault();
                  setHi((h) => (h + (ev.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
                } else if (ev.key === "Enter") {
                  ev.preventDefault();
                  pick(matches[hi] ?? matches[0]!);
                } else if (ev.key === "Escape") setDismissed(true);
              }}
            />
          </span>
          {matches.length > 0 && (
            <ul id="monster-matches" role="listbox" className="absolute top-full left-0 z-20 mt-1 w-80 overflow-hidden rounded-lg border border-line bg-card text-ui tracking-normal text-ink normal-case shadow-lg">
              {matches.map((b, i) => (
                <li key={b.key} role="option" aria-selected={i === hi}>
                  <button
                    type="button"
                    className={cn("flex w-full items-baseline gap-2 px-3 py-1.5 text-left", i === hi ? "bg-forest-wash" : "hover:bg-parchment")}
                    onMouseEnter={() => setHi(i)}
                    onClick={() => pick(b)}
                  >
                    <span className="font-semibold">{b.name}</span>
                    <span className="ml-auto text-xs whitespace-nowrap text-ink-faint">CR {b.cr} · AC {b.ac} · HP {b.hp}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </label>
        {input("count", "How many", "w-16 text-center")}
        {input("init", "Init bonus", "w-20 text-center", "+2")}
        {input("hp", "HP", "w-16 text-center")}
        {input("ac", "AC", "w-16 text-center")}
        <button type="submit" className={btn} disabled={!m.name.trim()}>
          <Plus className="size-3.5" aria-hidden /> Add
        </button>
        <span className="flex-1" />
        <button type="button" className={cn(btn, "text-plum")} onClick={onLair} title="A lair action on initiative count 20, losing ties. Rename it in its row.">
          <Castle className="size-3.5" aria-hidden /> Lair action
        </button>
      </div>
      {picked && <p className="mt-1.5 text-xs text-ink-soft">With its stat card (CR {picked.cr}, free SRD 5.2). Change the numbers if your version differs.</p>}
    </form>
  );
}

function RulesPanel({ open, onOpen }: { open: string | null; onOpen: (id: string | null) => void }) {
  const [q, setQ] = useState("");
  const results = searchRules(q);
  return (
    <div className="min-w-0">
      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-faint" aria-hidden />
        <input className={cn(field, "w-full py-1.5 pl-8")} placeholder="Search: prone, cover, crit…" value={q} onChange={(ev) => setQ(ev.target.value)} aria-label="Search conditions and rules" />
      </label>
      <ul className="mt-2 space-y-1.5">
        {results.map((r) => (
          <RuleItem key={r.id} r={r} open={open === r.id} onToggle={() => onOpen(open === r.id ? null : r.id)} />
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-faint">{RULES_SOURCE}</p>
    </div>
  );
}

function RuleItem({ r, open, onToggle }: { r: RuleEntry; open: boolean; onToggle: () => void }) {
  return (
    <li id={`rule-${r.id}`} className={cn("rounded-lg border bg-card", open ? "border-forest" : "border-line")}>
      <button
        type="button"
        className="w-full px-3 py-2 text-left"
        aria-expanded={open}
        onClick={onToggle}
        ref={(el) => {
          if (open && el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }}
      >
        <span className="font-book text-base font-semibold">{r.name}</span>
        {r.kind === "rule" && <span className="ml-2 text-xs tracking-[0.06em] text-ink-faint uppercase">Rule</span>}
        {!open && <span className="mt-0.5 block text-sm text-ink-soft">{r.gist}</span>}
      </button>
      {open && (
        <ul className="list-disc space-y-1 px-3 pb-3 pl-7 text-ui leading-snug">
          {r.points.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </li>
  );
}

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Tonight";
  if (d.toDateString() === yesterday.toDateString()) return "Last night";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
};

/** The DM's own quick notes: always private (the database lets only him read them), newest first. */
export function DmNotes() {
  const data = useCampaign();
  const { viewer, user } = useSession();
  const m = useCampaignMutations();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = data.notes
    .filter((n): n is Note => isMemory(n) && n.origin === "user" && n.private && isOwnNote(viewer, n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const days = mine.reduce<[string, Note[]][]>((out, n) => {
    const label = dayLabel(n.createdAt);
    const last = out[out.length - 1];
    if (last && last[0] === label) last[1].push(n);
    else out.push([label, [n]]);
    return out;
  }, []);

  const save = async (ev?: FormEvent) => {
    ev?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await m.upsert(
        "notes",
        [newMemory({ body, private: true }, { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId: null })],
        "Saving private note…",
      );
      setBody("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0">
      <form onSubmit={save} className="space-y-2">
        <Textarea
          value={body}
          onChange={(ev) => setBody(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && !ev.shiftKey) {
              ev.preventDefault();
              void save();
            }
          }}
          placeholder="An improvised name, loot handed out, a reminder…"
          rows={2}
          aria-label="Private note"
          className="font-hand text-xl leading-snug"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <Lock className="size-3.5" aria-hidden /> Only you can read these. Enter saves; Shift+Enter for a new line.
          </p>
          <button type="submit" className={btn} disabled={!body.trim() || busy}>
            Save
          </button>
        </div>
      </form>
      {days.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-5 text-center text-ui text-ink-soft">
          Nothing yet. Jot down what you make up at the table so it's here next session.
        </p>
      ) : (
        days.map(([label, notes]) => (
          <section key={label} className="mt-5">
            <h3 className="eyebrow mb-2">{label}</h3>
            <ul className="space-y-2">
              {notes.map((n) => <MemoryCard key={n.id} note={n} when="time" size="sm" showAuthor={false} />)}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** A roll typed into a tracker row. It's saved (and the list re-sorts) only on leaving the box
 * or pressing Enter, so a row never jumps away halfway through "18". */
function InitBox({ c, onCommit }: { c: Combatant; onCommit: (n: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number.parseInt(draft, 10);
    onCommit(draft.trim() === "" || !Number.isFinite(n) ? null : n);
    setDraft(null);
  };
  return (
    <input
      className={cn(field, "w-12 text-center font-bold")}
      inputMode="numeric"
      aria-label={`${c.name} initiative`}
      title="Initiative roll"
      placeholder={signed(c.initBonus)}
      value={draft ?? c.init ?? ""}
      onChange={(ev) => setDraft(ev.target.value.replace(/[^\d-]/g, ""))}
      onBlur={commit}
      onKeyDown={(ev) => ev.key === "Enter" && (ev.currentTarget as HTMLInputElement).blur()}
    />
  );
}

type Draft = { value: string; auto: boolean };

/**
 * "Roll initiative!": one big box per combatant for the numbers the players shout, in any order.
 * Monsters arrive pre-rolled (greyed until overwritten). Nothing re-sorts until Start.
 * Before the fight it covers everyone; during it, only the newcomers.
 */
function RollPanel({
  e,
  characters,
  picker,
  onApply,
  onClose,
}: {
  e: Encounter;
  characters: Map<string, Character>;
  /** Before a fight: who's in it. Click a name to bench or bring back; Everyone brings all back. */
  picker?: { members: PartyMember[]; out: Set<string>; toggle: (characterId: string) => void; everyone: () => void };
  onApply: (rolls: Record<string, number>) => void;
  onClose: () => void;
}) {
  const fighting = e.round > 0;
  const benched = (c: Combatant) => c.kind === "pc" && !!c.characterId && !!picker?.out.has(c.characterId);
  const targets = (fighting ? e.combatants.filter((c) => c.init === null) : e.combatants)
    .filter((c) => !benched(c))
    .slice()
    .sort((a, b) => (a.kind === "pc" ? 0 : 1) - (b.kind === "pc" ? 0 : 1));
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const boxes = useRef(new Map<string, HTMLInputElement>());
  const startRef = useRef<HTMLButtonElement>(null);
  const targetKey = targets.map((c) => c.id).join("|");

  // New rows (the party joining as the panel opens): their current roll, or a pre-roll for monsters.
  useEffect(() => {
    setDrafts((d) => {
      const next = { ...d };
      for (const c of targets) {
        if (next[c.id]) continue;
        if (c.init !== null) next[c.id] = { value: String(c.init), auto: false };
        else next[c.id] = { value: "", auto: false };
      }
      return next;
    });
  }, [targetKey]);

  const filled = (id: string) => /^-?\d+$/.test(drafts[id]?.value.trim() ?? "");
  const entered = targets.filter((c) => filled(c.id)).length;
  const firstEmpty = targets.find((c) => !filled(c.id));

  useEffect(() => {
    const t = setTimeout(() => (firstEmpty ? boxes.current.get(firstEmpty.id)?.focus() : startRef.current?.focus()), 30);
    return () => clearTimeout(t);
  }, [targetKey]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** Enter: on to the next empty box after this one (wrapping), else to Start. */
  const advance = (from: string) => {
    const i = targets.findIndex((c) => c.id === from);
    const rest = [...targets.slice(i + 1), ...targets.slice(0, i)];
    const next = rest.find((c) => !filled(c.id));
    if (next) boxes.current.get(next.id)?.focus();
    else startRef.current?.focus();
  };

  /** One roll per group (Goblin ×3 share it), for every box still empty. */
  const rollEveryone = () =>
    setDrafts((d) => {
      const next = { ...d };
      const rolled = new Map<string, string>();
      for (const c of targets) {
        if (filled(c.id)) continue;
        const key = c.groupId ?? c.id;
        if (!rolled.has(key)) rolled.set(key, String(rollD20(c.initBonus)));
        next[c.id] = { value: rolled.get(key)!, auto: true };
      }
      return next;
    });

  /** Typing one enemy's roll fills the rest of its group, except boxes typed by hand. */
  const type = (c: Combatant, value: string) =>
    setDrafts((x) => {
      const next = { ...x, [c.id]: { value, auto: false } };
      for (const mate of groupOf({ combatants: targets }, c)) {
        if (mate.id === c.id) continue;
        const d = x[mate.id];
        if (!d || d.auto || d.value === "") next[mate.id] = { value, auto: true };
      }
      return next;
    });

  const apply = () => {
    const rolls: Record<string, number> = {};
    for (const c of targets) if (filled(c.id)) rolls[c.id] = Number.parseInt(drafts[c.id]!.value, 10);
    onApply(rolls);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="roll-title">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col rounded-2xl border border-line bg-ivory shadow-xl">
        <header className="flex items-center gap-2 border-b border-line px-5 py-3">
          <h2 id="roll-title" className="font-serif text-2xl font-semibold">{fighting ? "Newcomers' initiative" : "Roll initiative!"}</h2>
          <span className="flex-1" />
          <button type="button" className="rounded p-1 text-ink-faint hover:text-ink" aria-label="Close" onClick={onClose}><X className="size-4" /></button>
        </header>
        {picker && picker.members.length > 0 && (
          <div className="border-b border-line px-5 py-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="eyebrow">Who's in this fight?</span>
              <span className="flex-1" />
              <button
                type="button"
                className={cn(btn, "py-1")}
                onClick={picker.everyone}
                disabled={picker.out.size === 0}
                aria-pressed={picker.out.size === 0}
              >
                <Check className="size-3.5" aria-hidden /> Everyone
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {picker.members.map((m) => {
                const inFight = !picker.out.has(m.characterId);
                const character = characters.get(m.characterId);
                return (
                  <button
                    key={m.characterId}
                    type="button"
                    aria-pressed={inFight}
                    title={inFight ? `${m.name} is in. Click to leave them out` : `${m.name} sits this out. Click to bring them in`}
                    onClick={() => picker.toggle(m.characterId)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-3 pl-0.5 text-ui font-medium transition",
                      inFight ? "border-forest bg-forest-wash text-ink" : "border-dashed border-line bg-transparent text-ink-faint line-through opacity-70",
                    )}
                  >
                    {character && <CharacterAvatar character={character} size={24} />}
                    {m.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <p className="px-5 pt-3 text-sm text-ink-soft">
          Type each number as it's shouted; Enter jumps to the next empty box. One roll fills a whole group of enemies; type over any of them to split it off.
        </p>
        <ul className="flex-1 space-y-1.5 overflow-y-auto px-5 py-3">
          {targets.map((c) => {
            const d = drafts[c.id];
            const character = c.characterId ? characters.get(c.characterId) : undefined;
            return (
              <li key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2">
                {character ? (
                  <CharacterAvatar character={character} size={48} />
                ) : c.kind === "lair" ? (
                  <span className="grid size-12 flex-none place-items-center rounded-full bg-plum-wash text-plum" aria-hidden><Castle className="size-5" /></span>
                ) : (
                  <span className="grid size-12 flex-none place-items-center rounded-full bg-rust-wash text-rust" aria-hidden><Skull className="size-5" /></span>
                )}
                <label htmlFor={`roll-${c.id}`} className="min-w-0 flex-1">
                  <span className={cn("block truncate font-book text-lg font-semibold", c.kind === "monster" && "text-rust")}>{c.name}</span>
                  <span className="text-xs text-ink-soft">{c.kind === "lair" ? "Lair action · loses ties" : `Init ${signed(c.initBonus)}`}</span>
                </label>
                {filled(c.id) && <Check className="size-4 text-forest" aria-hidden />}
                <input
                  id={`roll-${c.id}`}
                  ref={(el) => {
                    if (el) boxes.current.set(c.id, el);
                    else boxes.current.delete(c.id);
                  }}
                  className={cn(field, "w-20 py-1.5 text-center text-2xl font-bold", d?.auto && "text-ink-faint")}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`${c.name}'s initiative`}
                  value={d?.value ?? ""}
                  onFocus={(ev) => ev.currentTarget.select()}
                  onChange={(ev) => type(c, ev.target.value.replace(/[^\d-]/g, "").slice(0, 3))}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter") {
                      ev.preventDefault();
                      advance(c.id);
                    }
                  }}
                />
              </li>
            );
          })}
        </ul>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <span className="text-sm text-ink-soft tabular-nums">{entered} of {targets.length} entered</span>
          <span className="flex-1" />
          {entered < targets.length && (
            <button type="button" className={btn} onClick={rollEveryone} title="Roll d20 + bonus for every empty box">
              <Dices className="size-3.5" aria-hidden /> Roll the rest
            </button>
          )}
          <button ref={startRef} type="button" className={cn(btn, "border-forest bg-forest text-on-accent hover:bg-forest-deep")} onClick={apply} disabled={entered === 0}>
            <Swords className="size-3.5" aria-hidden /> {fighting ? "Add to the fight" : "Start combat"}
          </button>
        </footer>
      </div>
    </div>
  );
}

/**
 * The party during a fight: one slim line each, in a fixed order (never initiative order, so
 * everyone stays where the DM expects them). Whoever's turn it is lights up; the next one is marked.
 */
function PartyStrip({
  party,
  live,
  encounter,
  onRule,
  onJoin,
}: {
  party: Character[];
  live: Map<string, LiveQuery>;
  encounter: Encounter;
  onRule: (id: string) => void;
  /** Brings someone who sat out into the fight; they then roll as a newcomer. */
  onJoin: (characterId: string) => void;
}) {
  const order = turnOrder(encounter);
  const at = order.findIndex((c) => c.id === encounter.turnId);
  const nextId = at >= 0 && order.length > 1 ? order[(at + 1) % order.length]!.id : null;
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {party.map((c) => {
        const q = live.get(c.id);
        const s = q?.data?.stats ?? c.sheet?.stats ?? null;
        const sheet = q?.data?.live ?? null;
        const tracked = encounter.combatants.find((x) => x.characterId === c.id);
        const hp = tracked ? pcHp(tracked, sheet?.hp ?? null) : (sheet?.hp ?? null);
        const max = sheet?.maxHp ?? s?.maxHp ?? null;
        const pct = hpPercent(hp, max);
        const conditions = [...new Map([...(sheet?.conditions ?? []), ...(tracked?.conditions ?? [])].map((k) => [k.name, k])).values()];
        const now = tracked && tracked.id === encounter.turnId;
        const next = tracked && tracked.id === nextId;
        const down = hp === 0;
        const away = encounter.round > 0 && !tracked;
        return (
          <li
            key={c.id}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border bg-card px-2.5 py-1.5",
              now ? "border-forest ring-2 ring-forest/25" : down ? "border-rust" : away ? "border-dashed border-line bg-transparent" : "border-line",
            )}
            aria-current={now ? "step" : undefined}
          >
            <CharacterAvatar character={c} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <Link to={`/characters/${c.id}`} className="truncate font-book text-base font-semibold hover:text-forest">{c.name.split(" ")[0]}</Link>
                {now && <span className="text-xs font-semibold tracking-[0.06em] text-forest uppercase">Turn</span>}
                {next && !now && <span className="text-xs tracking-[0.06em] text-ink-faint uppercase">Next</span>}
                {away && <span className="text-xs tracking-[0.06em] text-ink-faint uppercase">Not in this fight</span>}
                <span className="flex-1" />
                {away && (
                  <button type="button" className={cn(btn, "py-0.5")} onClick={() => onJoin(c.id)} title={`Bring ${c.name.split(" ")[0]} into the fight; then roll for newcomers`}>
                    <UserPlus className="size-3.5" aria-hidden /> Join
                  </button>
                )}
                <span className={cn("font-sans text-ui font-semibold tabular-nums", down && "text-rust")}>
                  {hp ?? "—"}
                  <span className="font-normal text-ink-faint">/{max ?? "—"}</span>
                  {sheet && sheet.temp > 0 && <span className="ml-1 text-xs text-sky">+{sheet.temp}</span>}
                </span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-parchment" aria-hidden>
                <div className={cn("h-full rounded-full", hpTone(pct))} style={{ width: `${pct ?? 0}%` }} />
              </div>
              {conditions.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {conditions.map((k) => <ConditionChip key={k.name} name={k.name} level={k.level} onOpen={onRule} />)}
                </div>
              )}
            </div>
            <dl className="flex flex-none gap-2.5 font-sans text-center">
              <div title="Armor Class">
                <dt className="text-xs tracking-[0.06em] text-ink-faint uppercase">AC</dt>
                <dd className="text-ui font-semibold tabular-nums">{s?.ac ?? "—"}</dd>
              </div>
              <div title="Passive Perception">
                <dt className="text-xs tracking-[0.06em] text-ink-faint uppercase">PP</dt>
                <dd className="text-ui font-semibold tabular-nums">{s?.passivePerception ?? "—"}</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

/** End of a fight: save who the party faced to the journal (the DM can tidy names first), or just clear. */
function EndFightPanel({
  e,
  characters,
  liveHp,
  onClose,
  onEnd,
}: {
  e: Encounter;
  characters: Map<string, Character>;
  liveHp: (characterId: string | undefined) => number | null;
  onClose: () => void;
  onEnd: () => void;
}) {
  const data = useCampaign();
  const { user } = useSession();
  const m = useCampaignMutations();
  const [f, setF] = useState<FightSummary>(() => summarizeFight(e, (c) => (c.kind === "pc" ? pcHp(c, liveHp(c.characterId)) : c.hp)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => characters.get(id)?.name.split(" ")[0] ?? "Someone";
  const named = { ...f, foes: f.foes.filter((x) => x.name.trim()).map((x) => ({ ...x, name: x.name.trim() })) };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const note: Note = {
        ...newMemory({ body: fightLine(named, name) }, { takenIds: data.notes.map((n) => n.id), userId: user?.id ?? null, userEmail: user?.email ?? null, characterId: null }),
        kind: "fight",
        fight: named,
      };
      await m.upsert("notes", [note], "Saving the fight…");
      onEnd();
    } catch {
      setError("Couldn't save the fight. Try again, or end without saving.");
      setBusy(false);
    }
  };
  const setFoe = (i: number, name: string) => setF((x) => ({ ...x, foes: x.foes.map((foe, j) => (j === i ? { ...foe, name } : foe)) }));
  const toggleDown = (id: string) =>
    setF((x) => ({ ...x, downedIds: x.downedIds.includes(id) ? x.downedIds.filter((d) => d !== id) : [...x.downedIds, id] }));

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col rounded-2xl border border-line bg-ivory shadow-xl">
        <header className="flex items-center gap-2 border-b border-line px-5 py-3">
          <h2 id="end-title" className="font-serif text-2xl font-semibold">End the fight</h2>
          <span className="flex-1" />
          <button type="button" className="rounded p-1 text-ink-faint hover:text-ink" aria-label="Keep fighting" onClick={onClose} disabled={busy}><X className="size-4" /></button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="text-sm text-ink-soft">
            Save it to the journal so the party can look back on who they fought. It shows on this session's page. Rename anyone whose real name would spoil a reveal.
          </p>
          {f.foes.length > 0 && (
            <fieldset>
              <legend className="eyebrow mb-1.5">Foes</legend>
              <ul className="space-y-1.5">
                {f.foes.map((foe, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="grid size-8 flex-none place-items-center rounded-full bg-rust-wash text-rust" aria-hidden><Skull className="size-4" /></span>
                    <input className={cn(field, "min-w-0 flex-1 font-book font-semibold text-rust")} aria-label="Foe name" value={foe.name} onChange={(ev) => setFoe(i, ev.target.value)} />
                    <span className="w-28 text-right text-sm text-ink-soft tabular-nums">{[foe.count > 1 && `×${foe.count}`, foe.defeated > 0 && (foe.defeated === foe.count ? "defeated" : `${foe.defeated} defeated`)].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {f.characterIds.length > 0 && (
            <fieldset>
              <legend className="eyebrow mb-1.5">Who went down</legend>
              <div className="flex flex-wrap gap-1.5">
                {f.characterIds.map((id) => {
                  const down = f.downedIds.includes(id);
                  const c = characters.get(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={down}
                      onClick={() => toggleDown(id)}
                      className={cn("inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-3 pl-0.5 text-sm", down ? "border-rust bg-rust-wash text-rust" : "border-line bg-card text-ink-soft hover:border-forest")}
                    >
                      {c ? <CharacterAvatar character={c} size={24} /> : null}
                      {name(id)}
                      {down && <Skull className="size-3.5" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
          <label className="block">
            <span className="eyebrow mb-1.5 block">How it ended <span className="normal-case text-ink-faint">(optional)</span></span>
            <input className={cn(field, "w-full")} placeholder="The ogre fled into the marsh" maxLength={500} value={f.outcome} onChange={(ev) => setF((x) => ({ ...x, outcome: ev.target.value }))} />
          </label>
          <p className="rounded-lg bg-parchment px-3 py-2 text-sm text-ink-soft">
            <Swords className="mr-1.5 inline size-3.5 text-rust" aria-hidden />
            {fightLine(named, name)}
          </p>
          {error && <p className="text-sm text-rust">{error}</p>}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <button type="button" className={btn} onClick={() => confirm("End without saving? The tracker clears for next time.") && onEnd()} disabled={busy}>
            End without saving
          </button>
          <span className="flex-1" />
          <button type="button" className={cn(btn, "border-forest bg-forest text-on-accent hover:bg-forest-deep")} onClick={save} disabled={busy} autoFocus>
            <BookOpenText className="size-3.5" aria-hidden /> {busy ? "Saving…" : "Save to journal & end"}
          </button>
        </footer>
      </div>
    </div>
  );
}
