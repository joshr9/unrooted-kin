// "Foes we've fought": every enemy from the fights the DM saved, with the sessions they turned up in.
import { Skull } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { useCampaign } from "@/app/data";
import { foesFaced } from "@/domain/fights";
import { sessionNumber } from "@/domain/journal";

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function FoesSection({ query }: { query: string }) {
  const data = useCampaign();
  const foes = useMemo(() => foesFaced(data.episodes, data.notes), [data.episodes, data.notes]);
  const order = useMemo(() => new Map(data.episodes.map((e) => [e.id, sessionNumber(e)])), [data.episodes]);
  const q = query.trim().toLowerCase();
  const shown = q ? foes.filter((f) => f.name.toLowerCase().includes(q)) : foes;
  if (shown.length === 0) return null;

  return (
    <section aria-labelledby="lore-foes">
      <div className="mt-[34px] mb-3 flex flex-wrap items-baseline gap-x-3">
        <h2 id="lore-foes" className="font-serif text-[22px] font-semibold">Foes we've fought</h2>
        <span className="font-sans text-[14px] text-ink-faint">{shown.length}</span>
        <span className="font-book text-[16px] text-ink-faint italic">from the fights the DM saved, latest first</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((f) => (
          <li key={f.name} className="flex items-start gap-3 rounded-xl border border-line bg-card px-3.5 py-3">
            <span className="grid size-9 flex-none place-items-center rounded-full bg-rust-wash text-rust" aria-hidden>
              <Skull className="size-4" />
            </span>
            <div className="min-w-0 flex-1 font-sans">
              <p className="truncate font-book text-[17px] font-semibold text-rust">{f.name}</p>
              <p className="text-[13px] text-ink-soft">
                Fought {times(f.fights)}
                {f.count > f.fights && ` · ${f.count} in all`}
                {f.defeated > 0 && ` · ${f.defeated === f.count ? "all" : f.defeated} defeated`}
              </p>
              {f.episodeIds.length > 0 && (
                <p className="mt-1 flex flex-wrap gap-x-2 text-[13px]">
                  {f.episodeIds.map((id) => (
                    <Link key={id} to={`/journal/${id}`} className="text-forest underline underline-offset-[3px] hover:text-forest-deep">
                      Session {order.get(id) ?? "?"}
                    </Link>
                  ))}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
