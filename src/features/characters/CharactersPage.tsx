import { LayoutGrid, List, Plus, Search } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSession } from "@/app/session";
import { useReturnPosition, useStoredPrefs } from "@/app/useReturnPosition";
import { EditorialHeader, FilterPills, PillRow } from "@/components/editorial";
import {
  characterPrefsKey,
  indexView,
  metAt,
  parseCharacterPrefs,
  parseTier,
  shortDescription,
  tierCounts,
  tileMeta,
  type CastEntry,
  type CastSort,
  type CharacterPrefs,
  type Section,
  type TierFilter,
} from "@/domain/characters";
import { useMyCharacter } from "../memories/memories";
import { useCast } from "./cast";
import { CharacterPortrait } from "./CharacterPortrait";
import { CharacterEditor } from "./editors";
import { classLine } from "@/domain/ddbSheet";

export { CharacterPage } from "./CharacterPage";
export { FactDialog } from "./editors";

const PILLS: [TierFilter, string][] = [
  ["all", "Everyone"],
  ["kin", "The Kin"],
  ["recurring", "Recurring"],
  ["deity", "Deities"],
  ["once", "Met once"],
];

const SECTION: Record<Section["tier"], { title: string; note: string }> = {
  companions: { title: "Companions", note: "who ride with the Kin" },
  kin: { title: "The Kin", note: "" },
  recurring: { title: "Recurring", note: "the people who keep turning up" },
  deity: { title: "Deities", note: "gods, demigods and powers" },
  once: { title: "Met once", note: "each is linked from the session where they appeared" },
};

export function CharactersPage() {
  const { canEdit, campaignId, user } = useSession();
  const me = useMyCharacter();
  const cast = useCast();
  const [params, setParams] = useSearchParams();
  const tier = parseTier(params.get("tier"));
  const q = params.get("q") ?? "";
  const [prefs, setPrefs] = useStoredPrefs<CharacterPrefs>(characterPrefsKey(campaignId, user?.id ?? null), parseCharacterPrefs);
  const [creating, setCreating] = useState(false);
  const scroller = useReturnPosition("characters");

  const setParam = (key: "tier" | "q", value: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (value && !(key === "tier" && value === "all")) n.set(key, value);
        else n.delete(key);
        return n;
      },
      { replace: true },
    );

  const counts = useMemo(() => tierCounts(cast), [cast]);
  const v = useMemo(() => indexView(cast, { tier, query: q, sort: prefs.sort, view: prefs.view }), [cast, tier, q, prefs.sort, prefs.view]);
  const searching = !!q.trim();

  return (
    <div ref={scroller} className="characters h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-[18px] pt-4 pb-14 sm:px-8 sm:pt-6 lg:px-14 lg:pb-24">
        <EditorialHeader
          title="Who we’ve met"
          action={
            canEdit && (
              <button type="button" onClick={() => setCreating(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-[14px] text-forest hover:bg-forest-wash">
                <Plus className="size-4" aria-hidden /> <span className="max-sm:sr-only">New character</span>
              </button>
            )
          }
        />

        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-b border-line pb-[18px] font-sans">
          <PillRow bleed={18}>
            <FilterPills
              items={PILLS.map(([k, label]) => ({ key: k, label, count: k === "all" ? counts.all : counts[k] }))}
              value={tier}
              onChange={(k) => setParam("tier", k)}
              label="Who to show"
            />
          </PillRow>
          <span className="hidden flex-1 sm:block" />
          <label className="relative min-w-0 flex-1 sm:w-[240px] sm:flex-none">
            <Search className="pointer-events-none absolute top-[9px] left-3 size-[15px] text-ink-faint" aria-hidden />
            <input
              type="search"
              aria-label="Search characters"
              placeholder="Search everyone"
              value={q}
              onChange={(e) => setParam("q", e.target.value)}
              className="h-[34px] w-full rounded-[17px] border border-line bg-panel pr-3 pl-[34px] text-[14px] text-ink placeholder:text-ink-faint focus:border-forest focus:outline-none"
            />
          </label>
          <select
            aria-label="Sort"
            value={prefs.sort}
            onChange={(e) => setPrefs({ sort: e.target.value as CastSort })}
            className="h-[34px] rounded-lg bg-transparent px-1 text-[14px] text-ink-soft"
          >
            <option value="recent">Seen lately</option>
            <option value="az">A–Z</option>
            <option value="first">First met</option>
          </select>
          <span role="group" aria-label="View" className="flex gap-0.5 rounded-[17px] border border-line p-0.5">
            {(
              [
                ["grid", "Portrait grid", LayoutGrid],
                ["list", "List", List],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                aria-label={label}
                aria-pressed={prefs.view === k}
                onClick={() => setPrefs({ view: k })}
                className="fp-pill grid h-7 w-[30px] place-items-center rounded-[14px]"
              >
                <Icon className="size-3.5" aria-hidden />
              </button>
            ))}
          </span>
        </div>

        {searching && (
          <p className="mt-3.5 font-sans text-[15px] text-ink-soft" role="status">
            {v.shown} {v.shown === 1 ? "match" : "matches"} for “{q.trim()}”.{" "}
            <button type="button" onClick={() => setParam("q", "")} className="text-forest underline underline-offset-[3px]">
              Clear
            </button>
          </p>
        )}

        {v.kin.length > 0 && (
          <section className="mt-12" aria-labelledby="ch-kin">
            <div className="mb-[22px] flex flex-wrap items-baseline gap-x-3.5">
              <h2 id="ch-kin" className="font-serif text-[28px] font-semibold">The Kin</h2>
              {v.companionLine.length > 0 && (
                <span className="font-book text-[17px] text-ink-faint italic">
                  with{" "}
                  {v.companionLine.map((e, i) => (
                    <Fragment key={e.character.id}>
                      {i > 0 && (i === v.companionLine.length - 1 ? " and " : ", ")}
                      <Link to={`/characters/${e.character.id}`} className="text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-forest">
                        {e.character.name}
                      </Link>
                    </Fragment>
                  ))}
                </span>
              )}
            </div>
            <ul className="ch-kin">
              {v.kin.map((e) => (
                <li key={e.character.id}>
                  <KinTile entry={e} me={me?.id === e.character.id} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {v.sections.map((s) => (
          <section key={s.tier} className={v.kin.length || s !== v.sections[0] ? "mt-[72px]" : "mt-12"} aria-labelledby={`ch-${s.tier}`}>
            <div className="mb-[22px] flex flex-wrap items-baseline gap-x-3.5">
              <h2 id={`ch-${s.tier}`} className="font-serif text-[28px] font-semibold">
                {SECTION[s.tier].title}
                <span className="ml-2.5 font-sans text-[15px] font-normal text-ink-faint">{s.items.length}</span>
              </h2>
              {SECTION[s.tier].note && <span className="font-book text-[17px] text-ink-faint italic">{SECTION[s.tier].note}</span>}
            </div>
            {s.list ? (
              <ul className="border-t border-line">
                {s.items.map((e) => (
                  <li key={e.character.id} className="border-b border-line">
                    <Row entry={e} me={me?.id === e.character.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="ch-grid">
                {s.items.map((e) => (
                  <li key={e.character.id}>
                    <Tile entry={e} me={me?.id === e.character.id} meta={s.tier === "companions" ? sessionsMeta(e) : tileMeta(e, prefs.sort)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {v.shown === 0 && (
          <p className="mt-16 font-book text-[24px] text-ink-soft italic">
            {searching ? "No one by that name, alias or description." : "No one here yet."}
          </p>
        )}
      </div>
      {creating && <CharacterEditor open onOpenChange={setCreating} />}
    </div>
  );
}

const sessionsMeta = (e: CastEntry) => {
  const n = e.sceneEpisodes.length;
  return n ? `In ${n} ${n === 1 ? "session" : "sessions"}` : "No recorded scene yet";
};

/** Class, HP and AC from a linked D&D Beyond sheet: "Paladin 10 · HP 104 · AC 22". */
function SheetLine({ entry }: { entry: CastEntry }) {
  const s = entry.character.sheet?.stats;
  if (!s) return null;
  const cls = classLine(s);
  const parts = [
    cls ? <span key="c">{cls}</span> : null,
    s.maxHp != null ? (
      <span key="hp" className="whitespace-nowrap">
        <span className="font-ledger text-ink-faint">HP</span> <b className="font-semibold text-ink">{s.maxHp}</b>
      </span>
    ) : null,
    s.ac != null ? (
      <span key="ac" className="whitespace-nowrap">
        <span className="font-ledger text-ink-faint">AC</span> <b className="font-semibold text-ink">{s.ac}</b>
      </span>
    ) : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className="mt-1 block font-sans text-[14px] text-ink-soft">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-ink-faint"> · </span>}
          {p}
        </Fragment>
      ))}
    </span>
  );
}

/** A member of the party: a large portrait, then who they are, their sheet and when we last saw them. */
function KinTile({ entry, me }: { entry: CastEntry; me: boolean }) {
  const c = entry.character;
  const desc = shortDescription(c.description);
  const seen = entry.last ? `${tileMeta(entry, "recent")} · ${sessionsMeta(entry)}` : sessionsMeta(entry);
  return (
    <Link to={`/characters/${c.id}`} className="ch-tile gap-4">
      <CharacterPortrait entry={entry} size="kin" flag />
      <span>
        <span className="ch-name block font-book text-[21px] leading-[1.15] font-bold sm:text-[27px]">
          {c.name}
          {me && <YouMark />}
        </span>
        <SheetLine entry={entry} />
        {desc && (
          <span className="mt-1.5 hidden font-book text-[16px] leading-snug text-ink-soft sm:block">
            <span className="line-clamp-2">{desc}</span>
          </span>
        )}
        <span className="mt-1.5 block font-sans text-[13px] text-ink-faint">{seen}</span>
      </span>
    </Link>
  );
}

function YouMark() {
  return <span className="ml-2 font-sans text-[12px] font-medium tracking-[0.06em] text-forest">YOU</span>;
}

function Tile({ entry, meta, me }: { entry: CastEntry; meta: string; me: boolean }) {
  const c = entry.character;
  return (
    <Link to={`/characters/${c.id}`} className="ch-tile gap-2.5">
      <CharacterPortrait entry={entry} size="tile" flag />
      <span>
        <span className="ch-name block font-book text-[17px] leading-[1.2] font-bold">
          {c.name}
          {me && <YouMark />}
        </span>
        <span className="block font-sans text-[12.5px] text-ink-faint">{meta}</span>
      </span>
    </Link>
  );
}

function Row({ entry, me }: { entry: CastEntry; me: boolean }) {
  const c = entry.character;
  return (
    <Link to={`/characters/${c.id}`} className="ch-row flex items-center gap-4 rounded-[4px] px-2 py-2.5">
      <CharacterPortrait entry={entry} size="thumb" />
      <span className="ch-name min-w-0 flex-1 font-book text-[17px] font-bold sm:w-[220px] sm:flex-none">
        {c.name}
        {me && <YouMark />}
      </span>
      <span className="hidden min-w-0 flex-1 truncate font-sans text-[15px] text-ink-soft sm:block">{shortDescription(c.description)}</span>
      <span className="hidden w-[190px] shrink-0 text-right font-sans text-[13px] text-ink-faint md:block">{metAt(entry)}</span>
    </Link>
  );
}

