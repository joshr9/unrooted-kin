import { LayoutGrid, List, Plus, Search } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router";
import { useSession } from "@/app/session";
import {
  characterPrefsKey,
  indexView,
  introLine,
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
import { cn } from "@/lib/utils";
import { useMyCharacter } from "../memories/memories";
import { INDEX_URL_KEY, useCast } from "./cast";
import { CharacterPortrait } from "./CharacterPortrait";
import { CharacterEditor } from "./editors";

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

const SCROLL_KEY = "unrooted-kin:characters:scroll";

export function CharactersPage() {
  const { canEdit, campaignId, user } = useSession();
  const me = useMyCharacter();
  const cast = useCast();
  const [params, setParams] = useSearchParams();
  const tier = parseTier(params.get("tier"));
  const q = params.get("q") ?? "";
  const [prefs, setPrefs] = usePrefs(characterPrefsKey(campaignId, user?.id ?? null));
  const [creating, setCreating] = useState(false);
  const scroller = useScrollMemory();
  const loc = useLocation();

  // Remember where the list was, so a profile's back link returns to the same tier and search.
  useEffect(() => {
    try {
      sessionStorage.setItem(INDEX_URL_KEY, loc.pathname + loc.search);
    } catch {
      // Storage blocked: back goes to the plain list.
    }
  }, [loc.pathname, loc.search]);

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
      <div className="mx-auto max-w-[1240px] px-[18px] pt-6 pb-14 sm:px-8 sm:pt-10 lg:px-14 lg:pt-14 lg:pb-24">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-serif text-[12px] tracking-[0.28em] text-ink-soft uppercase">Characters</p>
            <h1 className="mt-2.5 font-serif text-[44px] leading-none font-semibold tracking-[-0.01em] sm:text-[72px]">Who we’ve met</h1>
          </div>
          {canEdit && (
            <button type="button" onClick={() => setCreating(true)} className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-[14px] text-forest hover:bg-forest-wash">
              <Plus className="size-4" aria-hidden /> New character
            </button>
          )}
        </div>
        <p className="mt-4 max-w-[640px] font-book text-[19px] leading-snug text-ink-soft italic sm:text-[22px]">{introLine(counts)}</p>

        <div className="mt-8 flex flex-wrap items-center gap-1.5 border-b border-line pb-[18px] font-sans sm:mt-11">
          {PILLS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={tier === k}
              onClick={() => setParam("tier", k)}
              className="ch-pill h-[34px] rounded-[17px] px-3.5 text-[14px] text-ink-soft"
            >
              {label}
              <span className="ch-count ml-[5px] text-[12px] text-ink-faint">{k === "all" ? counts.all : counts[k]}</span>
            </button>
          ))}
          <span className="hidden flex-1 sm:block" />
          <label className="relative order-last w-full sm:order-none sm:w-[240px]">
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
                className="ch-pill grid h-7 w-[30px] place-items-center rounded-[14px] text-ink-soft"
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
                  <Tile entry={e} big me={me?.id === e.character.id} meta={sessionsMeta(e)} />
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

function YouMark() {
  return <span className="ml-2 font-sans text-[12px] font-medium tracking-[0.06em] text-forest">YOU</span>;
}

function Tile({ entry, meta, big, me }: { entry: CastEntry; meta: string; big?: boolean; me: boolean }) {
  const c = entry.character;
  return (
    <Link to={`/characters/${c.id}`} className={cn("ch-tile", big ? "gap-3" : "gap-2.5")}>
      <CharacterPortrait entry={entry} size={big ? "kin" : "tile"} flag />
      <span>
        <span className={cn("ch-name block font-book font-bold", big ? "text-[21px] leading-[1.15]" : "text-[17px] leading-[1.2]")}>
          {c.name}
          {me && <YouMark />}
        </span>
        <span className={cn("block font-sans text-ink-faint", big ? "text-[13px]" : "text-[12.5px]")}>{meta}</span>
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

/** Sort and view, remembered per campaign and person (as the Journal does). */
function usePrefs(key: string) {
  const [prefs, setState] = useState<CharacterPrefs>(() => {
    try {
      return parseCharacterPrefs(localStorage.getItem(key));
    } catch {
      return parseCharacterPrefs(null);
    }
  });
  const setPrefs = useCallback(
    (patch: Partial<CharacterPrefs>) =>
      setState((p) => {
        const next = { ...p, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage full or blocked: settings just won't persist.
        }
        return next;
      }),
    [key],
  );
  return [prefs, setPrefs] as const;
}

/** Keeps the list's scroll position, restoring it on Back or the profile's "Who we've met" link. */
function useScrollMemory() {
  const ref = useRef<HTMLDivElement | null>(null);
  const navType = useNavigationType();
  const loc = useLocation();
  const restore = navType === "POP" || (loc.state as { restoreScroll?: boolean } | null)?.restoreScroll === true;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (restore) {
      const y = Number(sessionStorage.getItem(SCROLL_KEY) ?? 0);
      if (y) el.scrollTop = y;
    }
    const save = () => {
      try {
        sessionStorage.setItem(SCROLL_KEY, String(el.scrollTop));
      } catch {
        // Storage blocked: Back starts at the top.
      }
    };
    // Saved as it scrolls (throttled) and once more on the way out.
    let last = 0;
    const onScroll = () => {
      const now = Date.now();
      if (now - last > 120) {
        last = now;
        save();
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      save();
      el.removeEventListener("scroll", onScroll);
    };
  }, []);
  return ref;
}
