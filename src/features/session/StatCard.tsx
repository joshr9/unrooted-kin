// A monster's stat card: under its row in the tracker (with recharges, legendary actions and
// rolls), and read-only in the DM desk's bestiary. Everything here stays on the DM's device.
import { useQuery } from "@tanstack/react-query";
import { Dices, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { CC_BY_URL, SRD_PREFIX, SRD_URL, loadSrd } from "@/data/srd";
import { isRechargeUsed, setRecharge, spendLegendary, type Combatant, type Encounter } from "@/domain/initiative";
import {
  ABILITY_NAMES,
  LEGENDARY_PER_ROUND,
  abilityMod,
  critDice,
  damageLine,
  rollDice,
  signed,
  summarizeAction,
  type ActionSummary,
  type StatAction,
  type StatBlock,
} from "@/domain/statblock";
import { cn } from "@/lib/utils";

/** All stat blocks the DM can pick from, by key. Loads the bundled file the first time it's asked for. */
export function useStatBlocks() {
  const q = useQuery({ queryKey: ["srd-monsters"], queryFn: loadSrd, staleTime: Number.POSITIVE_INFINITY, gcTime: Number.POSITIVE_INFINITY });
  const byKey = useMemo(() => new Map((q.data ?? []).map((b) => [b.key, b])), [q.data]);
  return { list: q.data ?? [], byKey, loading: q.isPending };
}

const d = (sides: number) => 1 + Math.floor(Math.random() * sides);

/** What a tap on an action rolled: to hit (an attack) and damage, as one line. */
function rollAction(s: ActionSummary): string {
  const parts: string[] = [];
  let crit = false;
  if (s.kind === "attack") {
    const nat = d(20);
    crit = nat === 20;
    parts.push(`${nat === 20 ? "Natural 20! " : nat === 1 ? "Natural 1. " : ""}${nat + s.toHit} to hit (d20 ${nat} ${signed(s.toHit)})`);
  }
  const dmg = s.damage
    .map((x) => {
      const r = rollDice(crit ? critDice(x.dice) : x.dice, d);
      return r ? `${r.total} ${x.type}` : null;
    })
    .filter(Boolean);
  if (dmg.length) {
    const total = s.damage.length > 1 ? ` (${dmg.reduce((a, x) => a + Number.parseInt(x!, 10), 0)} total)` : "";
    parts.push(`${dmg.join(" + ")}${total}${crit ? ", critical" : ""}${s.kind === "save" ? " on a failure" : ""}`);
  }
  return parts.join(" · ");
}

type Live = { c: Combatant; active: boolean; set: (f: (e: Encounter) => Encounter) => void };

export function StatCard({ block, live, className }: { block: StatBlock; live?: Live; className?: string }) {
  const facts: [string, string | undefined][] = [
    ["Speed", block.speed],
    ["Saves", block.saves],
    ["Skills", block.skills],
    ["Vulnerable", block.vulnerable],
    ["Resists", block.resist],
    ["Immune", block.immune],
    ["Senses", block.senses],
    ["Languages", block.languages],
  ];
  const legendary = block.legendary ?? [];
  const spentLegendary = live?.c.spent?.legendary ?? 0;
  return (
    <div className={cn("rounded-lg border border-line bg-ivory/60 px-3 py-2.5 text-sm", className)}>
      <p className="text-xs text-ink-faint">
        {block.meta} · CR {block.cr}
        {block.hitDice && <> · HP {block.hp} ({block.hitDice})</>} · Init {signed(block.init)}
      </p>
      <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex gap-1.5">
              <dt className="font-ledger text-ink-faint">{k}</dt>
              <dd className="text-ink-soft">{v}</dd>
            </div>
          ))}
      </dl>
      <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Ability scores">
        {block.abilities.map((score, i) => (
          <span key={ABILITY_NAMES[i]} className="rounded border border-line bg-card px-1.5 py-0.5 text-xs tabular-nums">
            <span className="font-ledger text-ink-faint">{ABILITY_NAMES[i]}</span> {score} ({signed(abilityMod(score))})
          </span>
        ))}
      </div>

      <Actions title="Actions" list={block.actions} live={live} />
      <Actions title="Bonus actions" list={block.bonus} live={live} />
      <Actions title="Reactions" list={block.reactions} live={live} />
      {legendary.length > 0 && (
        <Actions
          title="Legendary actions"
          list={legendary}
          live={live}
          aside={
            live ? (
              <span className="flex items-center gap-1" role="group" aria-label={`Legendary actions spent: ${spentLegendary} of ${LEGENDARY_PER_ROUND}`}>
                {Array.from({ length: LEGENDARY_PER_ROUND }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={cn("size-3.5 rounded-full border-[1.5px] border-rust", i < spentLegendary && "bg-rust")}
                    aria-label={i < spentLegendary ? "Give one back" : "Spend one"}
                    title={i < spentLegendary ? "Spent: click to give back" : "Click to spend"}
                    onClick={() => live.set((x) => spendLegendary(x, live.c.id, i < spentLegendary ? -1 : 1, LEGENDARY_PER_ROUND))}
                  />
                ))}
                <span className="ml-1 text-xs text-ink-faint">back on its turn</span>
              </span>
            ) : (
              <span className="text-xs text-ink-faint">{LEGENDARY_PER_ROUND} per round (4 in its lair)</span>
            )
          }
        />
      )}

      {block.traits && block.traits.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-ledger text-ink-soft hover:text-forest">Traits: {block.traits.map((t) => t.name).join(" · ")}</summary>
          <ul className="mt-1 space-y-1">
            {block.traits.map((t) => (
              <li key={t.name}>
                <span className="font-semibold">{t.name}.</span> <span className="text-ink-soft">{t.desc}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {block.key.startsWith(SRD_PREFIX) && (
        <p className="mt-2 text-xs text-ink-faint">
          From the free{" "}
          <a href={SRD_URL} target="_blank" rel="noreferrer" className="underline hover:text-forest">SRD 5.2</a>, licensed{" "}
          <a href={CC_BY_URL} target="_blank" rel="noreferrer" className="underline hover:text-forest">CC-BY 4.0</a>
        </p>
      )}
    </div>
  );
}

function Actions({ title, list, live, aside }: { title: string; list: StatAction[] | undefined; live?: Live; aside?: React.ReactNode }) {
  if (!list || list.length === 0) return null;
  return (
    <section className="mt-2.5">
      <h4 className="mb-0.5 flex items-center gap-3 font-ledger text-xs tracking-[0.04em] text-ink-faint uppercase">
        {title}
        {aside}
      </h4>
      <ul>
        {list.map((a) => (
          <ActionRow key={a.name} a={a} live={live} />
        ))}
      </ul>
    </section>
  );
}

function ActionRow({ a, live }: { a: StatAction; live?: Live }) {
  const s = useMemo(() => summarizeAction(a.desc), [a.desc]);
  const [roll, setRoll] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const used = live && a.recharge ? isRechargeUsed(live.c, a.name) : false;
  const limit = a.recharge ? `Recharge ${a.recharge === 6 ? "6" : `${a.recharge}–6`}` : a.perDay ? `${a.perDay}/day` : a.perRest ? "per rest" : a.cost ? `costs ${a.cost}` : null;

  const rollRecharge = () => {
    const n = d(6);
    const back = n >= (a.recharge ?? 7);
    if (back) live?.set((x) => setRecharge(x, live.c.id, a.name, false));
    setRoll(`Recharge roll: ${n}, ${back ? "ready again" : "still used"}`);
  };

  return (
    <li className="rounded-md px-1.5 py-1 hover:bg-card">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-left"
          onClick={() => {
            if (s) {
              setRoll(rollAction(s));
              // Using a recharge ability spends it.
              if (live && a.recharge && !used) live.set((x) => setRecharge(x, live.c.id, a.name, true));
            } else setOpen(!open);
          }}
          title={s ? "Click to roll" : "Click to read"}
        >
          <span className="font-semibold">{a.name}</span>
          {s?.kind === "attack" && <span className="font-semibold text-forest tabular-nums">{signed(s.toHit)}</span>}
          {s?.kind === "save" && <span className="font-semibold text-rust">DC {s.dc} {s.ability}</span>}
          {s && s.damage.length > 0 && <span>{damageLine(s.damage)}</span>}
          {s && <span className="text-xs text-ink-faint">{s.kind === "attack" ? s.reach : s.area}</span>}
          {s?.kind === "attack" && s.note && <span className="text-xs text-ink-faint italic">{s.note}</span>}
          {s && <Dices className="size-3.5 self-center text-ink-faint" aria-hidden />}
          {!s && !open && <span className="min-w-0 flex-1 truncate text-ink-soft">{a.desc}</span>}
        </button>
        {limit &&
          (live && a.recharge ? (
            <button
              type="button"
              className={cn("rounded-full px-2 py-0.5 text-xs font-medium", used ? "bg-rust-wash text-rust" : "bg-forest-wash text-forest")}
              onClick={() => live.set((x) => setRecharge(x, live.c.id, a.name, !used))}
              title={used ? "Used: click to mark ready" : "Ready: click to mark used"}
            >
              {used ? `Used · ${limit.toLowerCase()}` : `Ready · ${limit.toLowerCase()}`}
            </button>
          ) : (
            <span className="rounded-full bg-parchment px-2 py-0.5 text-xs text-ink-soft">{limit}</span>
          ))}
        {live?.active && used && (
          <button type="button" className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2 py-0.5 text-xs hover:border-forest" onClick={rollRecharge}>
            <RefreshCw className="size-3" aria-hidden /> Roll recharge
          </button>
        )}
      </div>
      {open && <p className="mt-0.5 text-ink-soft">{a.desc}</p>}
      {roll && (
        <p className="mt-0.5 text-sm text-gold-ink" role="status">
          {roll}
          <button type="button" className="ml-2 text-xs text-ink-faint underline hover:text-ink" onClick={() => setOpen(!open)}>
            {open ? "hide text" : "full text"}
          </button>
        </p>
      )}
    </li>
  );
}
