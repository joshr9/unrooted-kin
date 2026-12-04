import { Link } from "react-router";
import { useMemo, useState } from "react";
import { useCampaign } from "@/app/data";
import { CertaintyBadge, CharacterAvatar, EpisodeTag } from "@/components/campaign";
import { epName } from "@/domain/labels";
import type { Character } from "@/domain/schema";
import { indexEpisodes } from "@/domain/timeline";
import { PageFrame } from "../journal/JournalPage";

/** The Unrooted Kin at a glance: who they are, their key moments, and who shares the most scenes. */
export function PartyPage() {
  const data = useCampaign();
  const index = useMemo(() => indexEpisodes(data.episodes), [data.episodes]);
  const party = data.characters.filter((c) => c.kind === "party");
  const companions = data.characters.filter((c) => c.kind === "creature" && ["meep", "fenrir"].includes(c.id));
  const episodesById = new Map(data.episodes.map((e) => [e.id, e]));

  const stats = useMemo(() => {
    const out = new Map<string, { episodes: Set<string>; first?: string }>();
    for (const c of party) out.set(c.id, { episodes: new Set() });
    for (const e of data.events)
      for (const id of e.characterIds) {
        const s = out.get(id);
        if (!s) continue;
        s.episodes.add(e.episodeId);
        if (!s.first || (index.get(e.episodeId) ?? 0) < (index.get(s.first) ?? 0)) s.first = e.episodeId;
      }
    return out;
  }, [data.events, party, index]);

  return (
    <PageFrame wide>
      <p className="eyebrow">The party</p>
      <h1 className="mt-1 font-serif text-[34px] leading-tight font-semibold">The Unrooted Kin</h1>
      <p className="mt-1 max-w-2xl text-[14px] text-ink-soft">
        {party.map((p) => p.name.split(" ")[0]).join(", ")}, and the companions who ride with them.
      </p>

      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {party.map((c) => {
          const s = stats.get(c.id);
          const moments = [...c.facts].sort((a, b) => (index.get(b.episodeId ?? "") ?? 0) - (index.get(a.episodeId ?? "") ?? 0)).slice(0, 4);
          return (
            <li key={c.id} className="flex flex-col rounded-2xl border border-line bg-panel p-5">
              <div className="flex items-start gap-4">
                <CharacterAvatar character={c} size={64} />
                <div className="min-w-0">
                  <Link to={`/characters/${c.id}`} className="font-serif text-[22px] leading-tight font-semibold hover:text-forest">{c.name}</Link>
                  {c.aliases.length > 0 && <p className="text-[13px] text-ink-faint italic">{c.aliases.join(" · ")}</p>}
                  <p className="mt-1 text-[14px] text-ink-soft">{c.description}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-faint">
                <span><strong className="font-semibold text-ink">{s?.episodes.size ?? 0}</strong> episodes with recorded scenes</span>
                {s?.first && <span>First seen {epName(episodesById.get(s.first))}</span>}
              </div>
              {moments.length > 0 && (
                <div className="mt-4">
                  <h3 className="eyebrow mb-1.5">Key moments</h3>
                  <ol className="space-y-1.5">
                    {moments.map((f) => (
                      <li key={f.id} className="text-[13.5px]">
                        <EpisodeTag episode={f.episodeId ? episodesById.get(f.episodeId) : undefined} className="mr-1.5" />
                        <span>{f.text}</span> {f.certainty !== "fact" && <CertaintyBadge certainty={f.certainty} />}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {c.relationships.length > 0 && (
                <div className="mt-4">
                  <h3 className="eyebrow mb-1.5">Bonds</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {c.relationships.map((r) => {
                      const o = data.characters.find((x) => x.id === r.characterId);
                      return o ? (
                        <Link key={r.characterId} to={`/characters/${o.id}`} title={r.label} className="flex items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pr-2.5 pl-0.5 text-[12.5px] hover:border-forest">
                          <CharacterAvatar character={o} size={22} /> {o.name} <span className="text-ink-faint">· {r.label}</span>
                        </Link>
                      ) : null;
                    })}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {companions.length > 0 && (
        <section className="mt-8">
          <h2 className="font-serif text-[24px] font-semibold">Companions</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {companions.map((c) => (
              <li key={c.id}>
                <Link to={`/characters/${c.id}`} className="flex gap-3 rounded-xl border border-line bg-panel p-4 hover:border-line-strong">
                  <CharacterAvatar character={c} size={44} />
                  <span>
                    <span className="block font-book text-[18px] font-semibold">{c.name}</span>
                    <span className="text-[13.5px] text-ink-soft">{c.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="font-serif text-[24px] font-semibold">Who shares the most scenes</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">Lines are thicker the more recorded events two of the Kin appear in together. Hover a line for the count.</p>
        <SceneWeb party={party} />
      </section>
    </PageFrame>
  );
}

function SceneWeb({ party }: { party: Character[] }) {
  const data = useCampaign();
  const [hover, setHover] = useState<string | null>(null);
  const R = 150;
  const C = 200;
  const pts = party.map((c, i) => {
    const a = (i / party.length) * Math.PI * 2 - Math.PI / 2;
    return { c, x: C + R * Math.cos(a), y: C + R * Math.sin(a) };
  });
  const pairs = useMemo(() => {
    const out: { a: number; b: number; n: number }[] = [];
    for (let i = 0; i < party.length; i++)
      for (let j = i + 1; j < party.length; j++) {
        const n = data.events.filter((e) => e.characterIds.includes(party[i]!.id) && e.characterIds.includes(party[j]!.id)).length;
        if (n) out.push({ a: i, b: j, n });
      }
    return out;
  }, [data.events, party]);
  const max = Math.max(1, ...pairs.map((p) => p.n));
  const label = hover ? pairs.find((p) => `${p.a}-${p.b}` === hover) : undefined;

  return (
    <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-line bg-panel p-4 sm:flex-row sm:items-center sm:gap-8">
      <svg viewBox="0 0 400 400" className="w-full max-w-[400px]" role="img" aria-label="How often members of the Kin share recorded scenes">
        {pairs.map((p) => {
          const A = pts[p.a]!;
          const B = pts[p.b]!;
          const id = `${p.a}-${p.b}`;
          return (
            <line
              key={id}
              x1={A.x}
              y1={A.y}
              x2={B.x}
              y2={B.y}
              stroke={hover === id ? "var(--color-gold)" : "var(--color-forest)"}
              strokeOpacity={hover && hover !== id ? 0.18 : 0.35 + 0.5 * (p.n / max)}
              strokeWidth={1.5 + 9 * (p.n / max)}
              strokeLinecap="round"
              onMouseEnter={() => setHover(id)}
              onMouseLeave={() => setHover(null)}
              style={{ cursor: "default" }}
            >
              <title>{`${A.c.name} & ${B.c.name}: ${p.n} shared events`}</title>
            </line>
          );
        })}
        {pts.map(({ c, x, y }) => (
          <g key={c.id}>
            <circle cx={x} cy={y} r={26} fill="var(--color-card)" stroke="var(--color-forest)" strokeWidth={2} />
            <text x={x} y={y + 5} textAnchor="middle" fontFamily="var(--font-serif)" fontSize={14} fontWeight={700} fill="var(--color-ink)">
              {c.name.split(" ")[0]!.slice(0, 2).toUpperCase()}
            </text>
            <text x={x} y={y + 44} textAnchor="middle" fontFamily="var(--font-book)" fontSize={15} fill="var(--color-ink)">
              {c.name.split(" ")[0]}
            </text>
          </g>
        ))}
      </svg>
      <div className="min-h-12 text-center text-[14px] text-ink-soft sm:text-left">
        {label ? (
          <>
            <strong className="font-book text-[18px] text-ink">{pts[label.a]!.c.name.split(" ")[0]} & {pts[label.b]!.c.name.split(" ")[0]}</strong>
            <br />
            {label.n} recorded events together
          </>
        ) : (
          <>Hover a line to see how many recorded events two of the Kin share.</>
        )}
      </div>
    </div>
  );
}
