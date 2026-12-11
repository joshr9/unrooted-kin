// A Kin character's D&D Beyond sheet on their profile: the player pastes the link once, and the
// atlas keeps a stat block from it. D&D Beyond stays the real sheet; this is the summary.
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  abilityMod,
  classLine,
  ddbSheetUrl,
  isSheetStale,
  parseDdbLink,
  SHEET_ERROR_TEXT,
  SHEET_VERSION,
  signed,
  updatedAgo,
  type SheetFetchError,
} from "@/domain/ddbSheet";
import { SheetStats, type CharacterSheet } from "@/domain/schema";
import { cn } from "@/lib/utils";
import { detailKey } from "@/domain/ddbText";
import { ABILITY_HINTS, SAVE_HINT, SKILL_HINTS, STAT_HINTS, TERM_HINTS } from "@/domain/rulesHints";
import { DetailsProvider, Expandable, Hint, useDetails, useSheetDetails } from "./sheetDetails";

/** Pull the stat block for a D&D Beyond character through the atlas's /api/ddb helper. */
export async function fetchSheetStats(ddbId: string): Promise<{ stats: SheetStats } | { error: SheetFetchError }> {
  let res: Response;
  try {
    res = await fetch(`/api/ddb/${encodeURIComponent(ddbId)}`, { headers: { accept: "application/json" } });
  } catch {
    return { error: "unreachable" };
  }
  const body = (await res.json().catch(() => null)) as { stats?: unknown; error?: string } | null;
  if (res.ok) {
    const stats = SheetStats.safeParse(body?.stats);
    return stats.success ? { stats: stats.data } : { error: "unreadable" };
  }
  const known = body?.error && body.error in SHEET_ERROR_TEXT ? (body.error as SheetFetchError) : "unreachable";
  return { error: known };
}

const ABILITY_LABEL = [
  ["str", "Str"],
  ["dex", "Dex"],
  ["con", "Con"],
  ["int", "Int"],
  ["wis", "Wis"],
  ["cha", "Cha"],
] as const;

const textAction = "font-sans text-ui text-forest underline-offset-4 hover:underline disabled:opacity-60";

export function SheetSection({
  name,
  sheet,
  editable,
  autoRefresh,
  onSave,
  headingClass,
  tab,
  onTab,
  tabsClassName,
}: {
  name: string;
  sheet: CharacterSheet | null;
  /** The player (or an editor): may link, refresh and unlink. */
  editable: boolean;
  /** Refresh stats older than a day on open (the player's own profile). */
  autoRefresh: boolean;
  /** Saves the sheet onto the latest copy of the character. `quiet`: no undo toast or history. */
  onSave: (sheet: CharacterSheet | null, opts?: { quiet?: boolean; label?: string }) => Promise<void>;
  headingClass: string;
  /** Drive the Stats / Actions / Spells tabs from outside (see SheetTabs). */
  tab?: SheetTab;
  onTab?: (tab: SheetTab) => void;
  tabsClassName?: string;
}) {
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SheetFetchError | null>(null);
  const tried = useRef<string | null>(null);

  async function refresh(target: CharacterSheet) {
    setBusy(true);
    setError(null);
    try {
      const out = await fetchSheetStats(target.ddbId);
      if ("error" in out) setError(out.error);
      else await onSave({ ...target, stats: out.stats, fetchedAt: new Date().toISOString(), version: SHEET_VERSION }, { quiet: true });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!autoRefresh || !sheet || tried.current === sheet.ddbId || !isSheetStale(sheet)) return;
    tried.current = sheet.ddbId;
    void refresh(sheet);
    // Once per linked sheet per visit; `refresh` is stable enough for that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, sheet?.ddbId, sheet?.fetchedAt]);

  // Someone who can't save this sheet still sees it as it stands: an out-of-date saved copy
  // (a day old, or read by older code) is read again from D&D Beyond for this visit, and never
  // stored, like the DM screen's live party. The copy updates when the player or an editor opens it.
  const readForViewer = !!sheet && !autoRefresh && isSheetStale(sheet);
  const viewerRead = useQuery({
    queryKey: ["ddb-sheet", sheet?.ddbId ?? null],
    queryFn: async () => {
      const out = await fetchSheetStats(sheet!.ddbId);
      if ("error" in out) throw new Error(out.error);
      return out.stats;
    },
    enabled: readForViewer,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const current = readForViewer ? viewerRead.data : undefined;

  if (!sheet && !editable) return null;

  async function linkSheet(e: FormEvent) {
    e.preventDefault();
    const id = parseDdbLink(link);
    if (!id) {
      setLinkError("Paste the link from D&D Beyond, like dndbeyond.com/characters/123456.");
      return;
    }
    setLinkError("");
    const next: CharacterSheet = { url: ddbSheetUrl(id), ddbId: id, stats: null, fetchedAt: null, version: null };
    tried.current = id;
    await onSave(next, { label: "Linking sheet…" });
    setLink("");
    await refresh(next);
  }

  if (!sheet) {
    return (
      <section aria-labelledby="sheet-h">
        <h3 id="sheet-h" className={headingClass}>Character sheet</h3>
        <form onSubmit={linkSheet} className="space-y-2">
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="dndbeyond.com/characters/…"
            aria-label={`D&D Beyond link for ${name}`}
            aria-invalid={!!linkError}
            className="font-sans text-base"
          />
          {linkError && <p role="alert" className="font-sans text-sm text-rust">{linkError}</p>}
          <div className="flex items-start justify-between gap-3">
            <p className="font-sans text-sm leading-snug text-ink-faint">
              Set the character to Public in D&D Beyond so its stats show here.
            </p>
            <Button type="submit" variant="primary" disabled={busy || !link.trim()} className="shrink-0">Link</Button>
          </div>
        </form>
      </section>
    );
  }

  const s = current ?? sheet.stats;
  return (
    <section aria-labelledby="sheet-h">
      <h3 id="sheet-h" className={headingClass}>Character sheet</h3>
      {s ? (
        <SheetTabs sheet={{ ...sheet, stats: s }} tab={tab} onTab={onTab} tabsClassName={tabsClassName} />
      ) : (
        !busy && !error && <p className="font-book text-lg text-ink-faint italic">Linked. Stats show here once D&D Beyond shares them.</p>
      )}
      {busy && <p role="status" className="mt-2 font-sans text-sm text-ink-faint">Reading D&D Beyond…</p>}
      {error && <p role="alert" className="mt-2 font-sans text-sm leading-snug text-rust">{SHEET_ERROR_TEXT[error]}</p>}
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <a href={sheet.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-sans text-ui font-medium text-forest hover:underline">
          Open in D&D Beyond <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {editable && (
          <button type="button" className={textAction} disabled={busy} onClick={() => void refresh(sheet)}>Refresh</button>
        )}
        {editable && (
          <button type="button" className={textAction} disabled={busy} onClick={() => void onSave(null, { label: "Unlinking sheet…" })}>Unlink</button>
        )}
      </div>
      {current ? (
        <p className="mt-1 font-sans text-sm text-ink-faint">Read from D&D Beyond {updatedAgo(new Date(viewerRead.dataUpdatedAt).toISOString())}</p>
      ) : (
        sheet.fetchedAt && <p className="mt-1 font-sans text-sm text-ink-faint">Updated {updatedAgo(sheet.fetchedAt)}</p>
      )}
    </section>
  );
}

export type SheetTab = "stats" | "actions" | "spells";
type Tab = SheetTab;

/** Which tabs a stat block fills, in the profile's order. */
export function sheetTabsFor(stats: SheetStats): [SheetTab, string][] {
  return [
    ["stats", "Stats"],
    ...(stats.attacks.length || stats.actions.length ? ([["actions", "Actions"]] as [SheetTab, string][]) : []),
    ...(stats.spells.length || stats.spellSlots.length ? ([["spells", "Spells"]] as [SheetTab, string][]) : []),
  ];
}

/**
 * The sheet as tabs, like D&D Beyond's: Stats, Actions, Spells (a tab with nothing in it is left
 * out). Rows open in place to show what they do; numbers and terms carry short hints.
 */
export function SheetTabs({
  sheet,
  compact = false,
  tab: controlled,
  onTab,
  tabsClassName,
}: {
  sheet: CharacterSheet & { stats: SheetStats };
  compact?: boolean;
  /** Set from outside (At the table on a phone picks the tab from its own switch). */
  tab?: SheetTab;
  onTab?: (tab: SheetTab) => void;
  tabsClassName?: string;
}) {
  const stats = sheet.stats;
  const details = useSheetDetails(sheet);
  const tabs = sheetTabsFor(stats);
  const [own, setOwn] = useState<Tab>("stats");
  const tab = controlled ?? own;
  const setTab = (t: Tab) => (onTab ? onTab(t) : setOwn(t));
  const current = tabs.some(([t]) => t === tab) ? tab : "stats";
  return (
    <DetailsProvider value={details}>
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Character sheet" className={cn("mb-2 flex gap-1 rounded-lg bg-parchment/70 p-1", tabsClassName)}>
          {tabs.map(([t, label]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={current === t}
              onClick={() => setTab(t)}
              className={cn(
                "flex-1 rounded-md px-2 py-1 font-ledger text-ui tracking-[0.04em]",
                current === t ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div role="tabpanel">
        {current === "stats" && <StatBlock stats={stats} compact={compact} />}
        {current === "actions" && <ActionsPanel stats={stats} />}
        {current === "spells" && <SpellsPanel stats={stats} />}
      </div>
      {current !== "stats" && <p className="mt-1.5 font-sans text-xs text-ink-faint">Tap a line to see what it does.</p>}
    </DetailsProvider>
  );
}

const card = "rounded-lg border border-line bg-card px-4 pt-3 pb-4";
const KIND_TITLE = { action: "Actions", bonus: "Bonus actions", reaction: "Reactions", other: "Other" } as const;

function Uses({ uses, reset }: { uses: number | null; reset: string }) {
  if (!uses) return null;
  return (
    <span className="shrink-0 rounded-full bg-forest-wash px-2 py-px font-sans text-xs whitespace-nowrap text-forest">
      {uses}
      {reset && <span className="text-ink-soft"> / {reset}</span>}
    </span>
  );
}

/** Notes shown above a description when a row opens (a weapon's properties, a spell's terms). */
function Notes({ items }: { items: [string, string | null][] }) {
  const shown = items.filter((x): x is [string, string] => !!x[1]);
  if (!shown.length) return null;
  return (
    <ul className="mb-2 space-y-1 font-sans text-sm leading-snug text-ink-soft">
      {shown.map(([name, text]) => (
        <li key={name}>
          <b className="font-semibold text-ink">{name}.</b> {text.charAt(0).toUpperCase() + text.slice(1)}
        </li>
      ))}
    </ul>
  );
}

/** One attack on one line: name and to-hit, then damage and range. Properties show when it opens. */
function AttackRow({ a, spell }: { a: SheetStats["attacks"][number]; spell: boolean }) {
  const { details } = useDetails();
  const line = (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className="font-book text-base font-bold">{a.name}</span>
      <span className="font-book text-base font-bold text-forest">{signed(a.toHit)}</span>
      <span className="ml-auto font-sans text-sm text-ink-soft">
        <b className="font-medium text-ink">{a.damage}</b> · {a.range}
      </span>
    </div>
  );
  if (a.name === "Unarmed Strike") return <div className="pr-5">{line}</div>;
  const props = a.properties.map((p) => [p, spell ? null : (details?.properties[detailKey(p)] ?? null)] as [string, string | null]);
  const bare = props.filter(([, t]) => !t).map(([p]) => p);
  return (
    <Expandable
      kind={spell ? "spells" : "items"}
      name={a.name}
      extra={
        <>
          {bare.length > 0 && <p className="mb-2 font-sans text-sm text-ink-soft">{bare.join(", ")}</p>}
          <Notes items={props} />
        </>
      }
    >
      {line}
    </Expandable>
  );
}

function ActionsPanel({ stats: s }: { stats: SheetStats }) {
  const groups = (["action", "bonus", "reaction", "other"] as const).map((k) => [k, s.actions.filter((a) => a.kind === k)] as const).filter(([, l]) => l.length);
  const spellNames = new Set(s.spells.map((x) => x.name));
  return (
    <div className={card}>
      {s.attacks.length > 0 && (
        <>
          <h4 className="mb-1 flex items-baseline justify-between font-ledger text-sm tracking-[0.06em] text-ink-soft">
            Attacks
            {s.attacksPerAction > 1 && (
              <Hint text={TERM_HINTS.attacksPerAction} className="font-sans text-xs tracking-normal">
                {s.attacksPerAction} per Attack action
              </Hint>
            )}
          </h4>
          <ul>
            {s.attacks.map((a) => (
              <li key={a.name} className="border-b border-line py-1 last:border-0">
                <AttackRow a={a} spell={spellNames.has(a.name)} />
              </li>
            ))}
          </ul>
        </>
      )}
      {groups.map(([kind, list]) => (
        <SheetPart key={kind} title={KIND_TITLE[kind]}>
          <ul>
            {list.map((a, i) => (
              <li key={`${a.name}-${i}`} className="py-0.5">
                <Expandable kind="actions" name={a.name}>
                  <span className="flex items-baseline justify-between gap-2 font-sans text-ui">
                    <span>{a.name}</span>
                    <Uses uses={a.uses} reset={a.reset} />
                  </span>
                </Expandable>
              </li>
            ))}
          </ul>
        </SheetPart>
      ))}
    </div>
  );
}

const SOURCE_TAG: Partial<Record<SheetStats["spells"][number]["source"], string>> = { always: "Always", item: "Item", feat: "Feat", race: "Species", background: "Background" };

function SpellsPanel({ stats: s }: { stats: SheetStats }) {
  const levels = [...new Set([...s.spells.map((x) => x.level), ...s.spellSlots.flatMap((n, i) => (n > 0 ? [i + 1] : []))])].sort((a, b) => a - b);
  return (
    <div className={card}>
      {s.spellcasting.length > 0 && (
        <p className="font-sans text-ui text-ink-soft">
          {s.spellcasting.map((c, i) => (
            <Fragment key={c.className}>
              {i > 0 && " — "}
              {s.spellcasting.length > 1 && `${c.className} `}
              {ABILITY_SHORT[c.ability]} · <Hint text={STAT_HINTS["Spell DC"]}>DC {c.dc}</Hint> · <Hint text={STAT_HINTS["Spell hit"]}>{signed(c.attack)} to hit</Hint>
            </Fragment>
          ))}
        </p>
      )}
      {levels.map((lvl, li) => {
        const list = s.spells.filter((x) => x.level === lvl);
        const slots = lvl > 0 ? (s.spellSlots[lvl - 1] ?? 0) : 0;
        return (
          <div key={lvl} className={cn(li > 0 || s.spellcasting.length ? "mt-3 border-t border-line pt-2" : "")}>
            <h4 className="mb-1 flex items-baseline justify-between font-ledger text-sm tracking-[0.06em] text-ink-soft">
              {lvl === 0 ? "Cantrips" : `${ORDINAL[lvl - 1]} level`}
              {slots > 0 && (
                <Hint text={`${slots} slots. ${TERM_HINTS.slots}`} className="font-sans text-xs tracking-[0.1em] text-forest no-underline hover:no-underline">
                  <span aria-label={`${slots} slots`}>{"●".repeat(slots)}</span>
                </Hint>
              )}
            </h4>
            <ul>
              {list.map((x) => (
                <li key={x.name} className="py-0.5">
                  <Expandable
                    kind="spells"
                    name={x.name}
                    extra={
                      <Notes
                        items={[
                          ["Concentration", x.concentration ? TERM_HINTS.concentration.replace(/^Concentration: /, "") : null],
                          ["Ritual", x.ritual ? TERM_HINTS.ritual.replace(/^Ritual: /, "") : null],
                          ["Always prepared", x.source === "always" ? TERM_HINTS.always.replace(/^Always prepared: /, "") : null],
                          [x.free ? `${x.free.uses} free per ${x.free.reset}` : "", x.free ? TERM_HINTS.free : null],
                        ]}
                      />
                    }
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-book text-base font-bold">
                        {x.name}
                        {x.concentration && <Mark title="Concentration">C</Mark>}
                        {x.ritual && <Mark title="Ritual">R</Mark>}
                      </span>
                      <span className="shrink-0 font-sans text-xs text-ink-soft">{x.time}</span>
                    </div>
                    <p className="font-sans text-sm text-ink-soft">
                      {[x.range, x.duration, x.roll].filter(Boolean).join(" · ")}
                      {SOURCE_TAG[x.source] && <span className="text-ink-faint"> · {SOURCE_TAG[x.source]}</span>}
                      {x.free && <span className="text-forest"> · {x.free.uses} free / {x.free.reset}</span>}
                    </p>
                  </Expandable>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Mark({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span title={title} aria-label={title} className="ml-1.5 inline-block rounded border border-line-strong px-1 align-[2px] font-sans text-xs font-medium text-ink-soft">
      {children}
    </span>
  );
}

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const ABILITY_SHORT = Object.fromEntries(ABILITY_LABEL) as Record<string, string>;
const TILE_HINT: Record<string, string> = { ...STAT_HINTS };

/**
 * The stat block: the profile's full one, or `compact` for At the table (no species line, skills
 * and features folded away). Stats saved before the combat numbers existed show what they have.
 */
export function StatBlock({ stats: s, compact = false }: { stats: SheetStats; compact?: boolean }) {
  const saves = new Map(s.saves.map((v) => [v.ability, v]));
  const trained = s.skills.filter((k) => k.prof === "proficient" || k.prof === "expertise");
  const caster = s.spellcasting;
  const tiles: [string, string | number, string?][] = [
    ["HP", s.maxHp ?? "—"],
    ["AC", s.ac ?? "—", s.ac === null ? `${STAT_HINTS.AC} Worked out on the sheet: it depends on items or features the atlas doesn't add up.` : undefined],
    ["Init", s.initiative === null ? "—" : signed(s.initiative)],
    ["Speed", s.speed ?? "—"],
    ["Prof", signed(s.proficiency)],
    ["Passive", s.passivePerception ?? "—"],
    ...(caster.length === 1 ? ([["Spell DC", caster[0]!.dc], ["Spell hit", signed(caster[0]!.attack)]] as [string, string | number][]) : []),
  ];
  return (
    <div className="rounded-lg border border-line bg-card px-4 pt-3.5 pb-4">
      <p className="font-book text-lg leading-snug font-bold">{classLine(s) || "No class yet"}</p>
      {!compact && <p className="mt-0.5 font-sans text-ui text-ink-soft">{[s.species, s.classes[0]?.subclass].filter(Boolean).join(" · ")}</p>}
      <dl className="mt-3.5 grid grid-cols-4 gap-2 text-center">
        {tiles.map(([label, value, hint]) => (
          <Stat key={label} label={label} value={value} hint={hint ?? TILE_HINT[label]} />
        ))}
      </dl>
      <dl className="mt-2.5 grid grid-cols-3 gap-2 text-center">
        {ABILITY_LABEL.map(([k, label]) => {
          const save = saves.get(k);
          return (
            <div key={k} className="rounded-md bg-parchment/60 py-1.5">
              <dt className="font-ledger text-sm tracking-[0.06em] text-ink-soft">
                <Hint text={ABILITY_HINTS[k]}>{label}</Hint>
              </dt>
              <dd className="font-book text-xl leading-tight font-bold">{signed(abilityMod(s.abilities[k]))}</dd>
              <dd className="font-sans text-xs text-ink-faint">{s.abilities[k]}</dd>
              {save && (
                <dd className={cn("mt-0.5 font-sans text-xs", save.prof ? "font-semibold text-forest" : "text-ink-soft")}>
                  <Hint text={SAVE_HINT}>
                    Save {signed(save.mod)}
                    {save.prof && <span aria-label="proficient"> ●</span>}
                  </Hint>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {s.ac === null && !compact && <p className="mt-2.5 font-sans text-sm text-ink-faint">AC is on the sheet: it depends on items or features the atlas doesn’t add up.</p>}

      {trained.length > 0 && (
        <SheetPart title="Proficient in">
          <p className="font-sans text-ui leading-relaxed">
            {trained.map((k, i) => (
              <Fragment key={k.name}>
                {i > 0 && <span className="text-ink-faint"> · </span>}
                <span className="whitespace-nowrap">
                  <Hint text={`${SKILL_HINTS[k.name] ?? k.name}${k.prof === "expertise" ? ` ${TERM_HINTS.expertise}` : ""}`}>{k.name}</Hint> <b>{signed(k.mod)}</b>
                  {k.prof === "expertise" && <span className="text-forest"> ●●</span>}
                </span>
              </Fragment>
            ))}
          </p>
        </SheetPart>
      )}
      {s.skills.length > 0 && (
        <details className="mt-2 font-sans text-sm">
          <summary className="cursor-pointer text-forest">All skills</summary>
          <ul className="mt-1.5 grid grid-cols-2 gap-x-3">
            {s.skills.map((k) => (
              <li key={k.name} className={cn("flex justify-between gap-2 border-b border-line py-0.5", k.prof === "none" && "text-ink-soft")}>
                <span className="truncate">
                  <Hint text={SKILL_HINTS[k.name] ?? k.name}>{k.name}</Hint>
                  <span className="text-ink-faint"> {ABILITY_SHORT[k.ability]}</span>
                </span>
                <b className={k.prof === "none" ? "font-normal" : undefined}>{signed(k.mod)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {s.features.length > 0 &&
        (compact ? (
          <details className="mt-2 font-sans text-sm">
            <summary className="cursor-pointer text-forest">Features ({s.features.length})</summary>
            <FeatureList features={s.features} />
          </details>
        ) : (
          <SheetPart title="Features">
            <FeatureList features={s.features} />
          </SheetPart>
        ))}
    </div>
  );
}

function SheetPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3.5 border-t border-line pt-2.5">
      <h4 className="mb-1 font-ledger text-sm tracking-[0.06em] text-ink-soft">{title}</h4>
      {children}
    </div>
  );
}

function FeatureList({ features }: { features: SheetStats["features"] }) {
  return (
    <ul className="mt-1">
      {features.map((f) => (
        <li key={f.name} className="py-0.5">
          <Expandable kind="features" name={f.name}>
            <span className="flex items-baseline justify-between gap-2 font-sans text-ui">
              <span>{f.name}</span>
              <span className="shrink-0 text-xs text-ink-faint">Lv {f.level}</span>
            </span>
          </Expandable>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-md border border-line py-1.5">
      <dt className="font-ledger text-xs tracking-[0.06em] text-ink-soft">{hint ? <Hint text={hint}>{label}</Hint> : label}</dt>
      <dd className="font-book text-xl leading-tight font-bold">{value}</dd>
    </div>
  );
}
