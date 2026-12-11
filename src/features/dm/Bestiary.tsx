// The DM desk's bestiary: look up a monster's stat card while prepping, and put it straight into
// the next fight's tracker (in this browser, where the DM screen runs).
import { Check, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useSession } from "@/app/session";
import { searchStatBlocks } from "@/data/srd";
import type { StatBlock } from "@/domain/statblock";
import { cn } from "@/lib/utils";
import { addToTracker } from "../session/DmScreen";
import { StatCard, useStatBlocks } from "../session/StatCard";

const field = "rounded-md border border-line bg-card px-2 py-1.5 text-ui focus:border-forest focus:outline-none";

export function Bestiary() {
  const { campaignId } = useSession();
  const { list, byKey, loading } = useStatBlocks();
  const [q, setQ] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [count, setCount] = useState("1");
  const [added, setAdded] = useState<string | null>(null);
  const results = useMemo(() => (q.trim() ? searchStatBlocks(list, q, 40) : list), [list, q]);
  const block = (key && byKey.get(key)) || null;

  const add = (b: StatBlock) => {
    const n = Math.min(20, Math.max(1, Number.parseInt(count, 10) || 1));
    addToTracker(campaignId, { name: b.name, count: n, initBonus: b.init, hp: b.hp, ac: b.ac, statblock: b.key });
    setAdded(`${n > 1 ? `${n} × ` : ""}${b.name}`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_3fr] lg:items-start">
      <section className="min-w-0">
        <label className="relative block">
          <span className="sr-only">Search monsters</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input className={cn(field, "w-full pl-8")} placeholder="Search the free monsters: goblin, dragon, owlbear…" value={q} onChange={(ev) => setQ(ev.target.value)} />
        </label>
        <p className="mt-1.5 text-xs text-ink-faint">
          {loading ? "Loading monsters…" : `${q.trim() ? `${results.length} found` : `${list.length} monsters`} from the free SRD 5.2. Your own, from your books, come next.`}
        </p>
        <ul className="mt-2 max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-card" aria-label="Monsters">
          {results.map((b) => (
            <li key={b.key}>
              <button
                type="button"
                className={cn("flex w-full items-baseline gap-2 border-b border-line px-3 py-1.5 text-left last:border-0", b.key === key ? "bg-forest-wash" : "hover:bg-parchment")}
                aria-current={b.key === key ? "true" : undefined}
                onClick={() => {
                  setKey(b.key);
                  setAdded(null);
                }}
              >
                <span className="font-semibold">{b.name}</span>
                <span className="ml-auto text-xs whitespace-nowrap text-ink-faint">CR {b.cr} · AC {b.ac} · HP {b.hp}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="min-w-0 lg:sticky lg:top-4">
        {block ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl text-rust">{block.name}</h2>
              <span className="flex-1" />
              <label className="flex items-center gap-1.5 text-sm text-ink-soft">
                How many
                <input className={cn(field, "w-14 py-1 text-center")} inputMode="numeric" value={count} onChange={(ev) => setCount(ev.target.value.replace(/[^\d]/g, ""))} />
              </label>
              <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5 text-sm font-medium hover:border-forest" onClick={() => add(block)}>
                <Plus className="size-3.5" aria-hidden /> Add to next fight
              </button>
            </div>
            {added && (
              <p className="mb-2 flex items-center gap-1.5 text-sm text-forest" role="status">
                <Check className="size-4" aria-hidden /> {added} waiting in the tracker.{" "}
                <Link to="/session" className="underline hover:text-forest-deep">Open At the table</Link>
              </p>
            )}
            <StatCard block={block} />
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-ui text-ink-soft">
            Pick a monster to read its stat card. Add it to the next fight from here, and it waits in the tracker with its card.
          </p>
        )}
      </section>
    </div>
  );
}
