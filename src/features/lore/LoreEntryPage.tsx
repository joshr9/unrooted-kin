// `/lore/:loreId`: one entry as a full page (like Characters, no drawer). Its own strip on the
// shared axis, the beats in order, where it comes up, people, places and connected lore.
import { ChevronLeft, MapPin } from "lucide-react";
import { ShareButton } from "@/app/share";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { useSession } from "@/app/session";
import { RETURN_STATE, returnUrl } from "@/app/useReturnPosition";
import { AxisTrack, BeatDot } from "@/components/CampaignAxis";
import { SourceLink } from "@/components/campaign";
import { EmptyState } from "@/components/ui/states";
import {
  CERTAINTY_LABEL,
  KIND_EYEBROW,
  axisDomain,
  beatLabel,
  mentionTip,
  entryMeta,
  lorePrefsKey,
  parseLorePrefs,
  parseTrail,
  pushTrail,
  type AxisSession,
} from "@/domain/lore";
import { Lore as LoreSchema, type Fact } from "@/domain/schema";
import { cn } from "@/lib/utils";
import { useCast } from "../characters/cast";
import { CharacterPortrait } from "../characters/CharacterPortrait";
import { FactDialog } from "../characters/editors";
import { MemoryCard, MemoryDialog } from "../memories/memories";
import { LoreEditor } from "./editors";
import { useLoreModel, type LoreModel } from "./model";
import "./lore.css";

const textAction = "font-sans text-[14px] text-forest underline-offset-4 hover:underline";

export function LoreEntryPage() {
  const { loreId } = useParams();
  const [params] = useSearchParams();
  const focusBeat = params.get("beat");
  const loc = useLocation();
  const trail = parseTrail(loc.state);
  const data = useCampaign();
  const { canEdit, campaignId, user } = useSession();
  const m = useCampaignMutations();
  const { axis, byId } = useLoreModel();
  const cast = useCast().byId;
  const [editing, setEditing] = useState(false);
  const [beatOpen, setBeatOpen] = useState(false);
  const [memory, setMemory] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  const domain = useMemo(() => axisDomain(axis), [axis]);
  const lane = loreId ? byId.get(loreId) : undefined;

  // A new entry starts at the top, or at the beat it was opened from.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const beat = focusBeat && document.getElementById(`beat-${focusBeat}`);
    if (beat) beat.scrollIntoView({ block: "center" });
    else el.scrollTop = 0;
  }, [loreId, focusBeat]);

  // Remember it as the last opened, so the board highlights it on the way back.
  useEffect(() => {
    if (!loreId) return;
    try {
      const key = lorePrefsKey(campaignId, user?.id ?? null);
      localStorage.setItem(key, JSON.stringify({ ...parseLorePrefs(localStorage.getItem(key)), last: loreId }));
    } catch {
      // Storage blocked: the board just won't highlight it.
    }
  }, [loreId, campaignId, user?.id]);

  if (!lane) {
    return (
      <div className="h-full overflow-y-auto p-8">
        <BackNav trail={[]} byId={byId} />
        <EmptyState title="Lore entry not found" className="mt-6" />
      </div>
    );
  }

  const { entry: l, timeline: t, members } = lane;
  const isMystery = l.kind === "mystery";
  const places = (() => {
    const ids = new Set([...l.locationIds, ...l.facts.map((f) => f.locationId).filter((x): x is string => !!x)]);
    return data.locations.filter((x) => ids.has(x.id));
  })();
  const related = data.lore.filter((x) => x.id !== l.id && (l.relatedLoreIds.includes(x.id) || x.relatedLoreIds.includes(l.id)));
  const notes = data.notes.filter((n) => n.loreId === l.id);
  const placeName = (id: string | null) => (id ? data.locations.find((x) => x.id === id) : undefined);

  return (
    <div ref={scroller} className="lore h-full overflow-x-hidden overflow-y-auto">
      <article className="mx-auto max-w-[1180px] px-[18px] pt-4 pb-24 sm:px-14 sm:pt-6">
        <BackNav trail={trail} byId={byId} />

        <div className="mt-7 flex flex-wrap items-center gap-x-[18px] gap-y-1">
          <p className="font-serif text-[12px] tracking-[0.28em] text-ink-soft uppercase">{KIND_EYEBROW[l.kind]}</p>
          <span className="flex-1" />
          {canEdit && <button type="button" className={textAction} onClick={() => setEditing(true)}>Edit</button>}
          {canEdit && <button type="button" className={textAction} onClick={() => setBeatOpen(true)}>Add a beat</button>}
          <ShareButton path={`/lore/${l.id}`} title={l.title} className={textAction} variant="text" />
        </div>
        <h1 className={cn("mt-2 font-book text-[30px] leading-[1.05] font-bold tracking-[-0.01em] sm:text-[44px]", isMystery && "italic")}>{l.title}</h1>
        {l.aliases.length > 0 && <p className="mt-2 font-book text-[18px] text-ink-faint italic">also {l.aliases.join(", ")}</p>}
        {l.summary && <p className="mt-[18px] max-w-[660px] font-book text-[20px] leading-[1.45] sm:text-[23px]">{l.summary}</p>}
        <p className="mt-3.5 font-sans text-[14.5px] text-ink-soft">{entryMeta(l.kind, t, members.length)}</p>
        {l.identityFlag && (
          <p className="mt-2.5 font-sans text-[14px] text-gold-ink">
            <strong className="font-bold">Open question.</strong> {l.identityFlag}
          </p>
        )}

        {/* The entry's own strip on the shared axis. */}
        <div className="mt-[30px]">
          <AxisTrack axis={axis} domain={domain} span={t} mentionsOnly={t.beats.length === 0} height={30} className="lore-strip">
            {t.beats.map((b) => (
              <BeatDot
                key={b.fact.id}
                n={b.session.n}
                domain={domain}
                kind={b.fact.certainty}
                size={11}
                label={beatLabel(b)}
                tip={{ head: `Session ${b.session.n} · ${CERTAINTY_LABEL[b.fact.certainty]}`, text: b.fact.text, foot: b.session.title }}
                focused={b.fact.id === focusBeat}
                onOpen={() => document.getElementById(`beat-${b.fact.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
              />
            ))}
            {t.mentions.map((s) => (
              <BeatDot
                key={s.id}
                n={s.n}
                domain={domain}
                kind="mention"
                size={9}
                label={`Session ${s.n}: mentioned`}
                tip={{ head: `Session ${s.n} · Mentioned`, text: mentionTip(s), foot: s.title }}
                onOpen={() => document.getElementById(`sess-${s.id}`)?.focus()}
              />
            ))}
          </AxisTrack>
          <div className="mt-1 flex justify-between font-sans text-[11.5px] text-ink-faint">
            <span>Session 1</span>
            <span>{axis.n}</span>
          </div>
        </div>

        <div className="mt-9 grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-[72px]">
          <div>
            {t.beats.length + t.undated.length > 0 ? (
              <>
                <h2 className="mb-1 font-serif text-[26px] font-semibold">What we know, over time</h2>
                <ol>
                  {t.beats.map((b) => (
                    <BeatRow key={b.fact.id} fact={b.fact} session={b.session} focused={b.fact.id === focusBeat} place={placeName(b.fact.locationId)} />
                  ))}
                  {t.undated.map((f) => (
                    <BeatRow key={f.id} fact={f} session={undefined} focused={f.id === focusBeat} place={placeName(f.locationId)} />
                  ))}
                </ol>
                {t.mentions.length > 0 && (
                  <>
                    <h3 className="mt-9 mb-1 font-serif text-[12px] font-medium tracking-[0.24em] text-ink-soft uppercase">Also comes up in</h3>
                    <SessionLinks sessions={t.mentions} />
                  </>
                )}
              </>
            ) : (
              <>
                <h2 className="mb-2.5 font-serif text-[26px] font-semibold">Where it comes up</h2>
                {t.mentions.length > 0 ? (
                  <>
                    <p className="font-book text-[17px] text-ink-faint italic">No dated beats yet. These sessions mention it:</p>
                    <SessionLinks sessions={t.mentions} />
                  </>
                ) : (
                  <p className="font-book text-[17px] text-ink-faint italic">No session mentions it yet, and it has no dated beats.</p>
                )}
              </>
            )}
            {notes.length > 0 && (
              <section className="mt-12">
                <h2 className="mb-3 font-serif text-[26px] font-semibold">Memories</h2>
                <ul className="space-y-2">
                  {notes.map((n) => (
                    <MemoryCard key={n.id} note={n} />
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="flex flex-col gap-[30px]">
            {members.length > 0 && (
              <section>
                <h3 className="mb-3 font-serif text-[12px] font-medium tracking-[0.24em] text-ink-soft uppercase">{l.kind === "faction" ? "Members" : "People"}</h3>
                <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3.5">
                  {members.map((c) => {
                    const e = cast.get(c.id);
                    return (
                      <li key={c.id}>
                        <Link to={`/characters/${c.id}`} className="lore-person flex flex-col gap-1.5">
                          {e && <CharacterPortrait entry={e} size="tile" />}
                          <span className="lore-name font-book text-[14px] leading-[1.2] font-bold">{c.name}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {places.length > 0 && (
              <section>
                <h3 className="mb-2 font-serif text-[12px] font-medium tracking-[0.24em] text-ink-soft uppercase">Places</h3>
                <p className="font-book text-[17px] leading-[1.7]">
                  {places.map((p, i) => (
                    <Fragment key={p.id}>
                      {i > 0 && " · "}
                      <Link to={`/?loc=${p.id}`} className="hover:text-forest hover:underline">{p.name}</Link>
                    </Fragment>
                  ))}
                </p>
              </section>
            )}
            {related.length > 0 && (
              <section>
                <h3 className="mb-2 font-serif text-[12px] font-medium tracking-[0.24em] text-ink-soft uppercase">Connected lore</h3>
                <ul>
                  {related.map((r) => (
                    <li key={r.id}>
                      <Link
                        to={`/lore/${r.id}`}
                        state={{ trail: pushTrail(trail, l.id, r.id) }}
                        className="lore-related block border-b border-line py-[7px] font-book text-[17px] font-bold"
                      >
                        {r.title}
                        <span className="ml-1.5 font-sans text-[12px] font-normal tracking-[0.06em] text-ink-faint uppercase">{KIND_EYEBROW[r.kind]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <button type="button" onClick={() => setMemory(true)} className="self-start text-left font-hand text-[24px] text-ink-faint hover:text-forest">
              {isMystery ? "Got a theory? Add it as a memory." : "Something to add? Write a memory."}
            </button>
          </aside>
        </div>
      </article>
      {editing && <LoreEditor open onOpenChange={setEditing} entry={l} />}
      {memory && <MemoryDialog open onOpenChange={setMemory} target={{ loreId: l.id, label: l.title }} />}
      {beatOpen && (
        <FactDialog
          open
          onOpenChange={setBeatOpen}
          onSave={(f) => m.upsert("lore", [LoreSchema.parse({ ...l, facts: [...l.facts, f], editedByUser: l.origin === "source" || l.editedByUser })], "Adding beat…")}
        />
      )}
    </div>
  );
}

/** "← Lore", or "← Previous entry" + "All lore" after following connected lore. */
function BackNav({ trail, byId }: { trail: string[]; byId: LoreModel["byId"] }) {
  const board = returnUrl("lore", "/lore");
  const prevId = trail[trail.length - 1];
  const prev = prevId ? byId.get(prevId)?.entry : undefined;
  return (
    <nav aria-label="Back" className="flex flex-wrap items-center gap-x-[18px] gap-y-1 font-sans">
      {prev ? (
        <>
          <Link to={`/lore/${prev.id}`} state={{ trail: trail.slice(0, -1) }} className="inline-flex items-center gap-2 text-[15px] text-ink-soft hover:text-forest">
            <ChevronLeft className="size-4" aria-hidden /> {prev.title}
          </Link>
          <Link to={board} state={RETURN_STATE} className="text-[14px] text-ink-faint hover:text-forest">All lore</Link>
        </>
      ) : (
        <Link to={board} state={RETURN_STATE} className="inline-flex items-center gap-2 text-[15px] text-ink-soft hover:text-forest">
          <ChevronLeft className="size-4" aria-hidden /> Lore
        </Link>
      )}
    </nav>
  );
}

function BeatRow({ fact: f, session, focused, place }: { fact: Fact; session: AxisSession | undefined; focused: boolean; place: { id: string; name: string } | undefined }) {
  return (
    <li
      id={`beat-${f.id}`}
      data-focus={focused || undefined}
      className="lore-beat -mx-2.5 grid scroll-mt-24 grid-cols-[88px_minmax(0,1fr)] gap-3 rounded-md border-b border-line px-2.5 py-4 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-4"
    >
      {session ? (
        <Link to={`/journal/${session.id}`} title={session.title} className="self-start pt-[3px] font-sans text-[12.5px] font-medium tracking-[0.06em] text-forest hover:underline">
          SESSION {session.n}
        </Link>
      ) : (
        <span className="self-start pt-[3px] font-sans text-[12.5px] tracking-[0.06em] text-ink-faint">UNDATED</span>
      )}
      <span>
        <span className={cn("block font-book text-[18px] leading-[1.5] sm:text-[19px]", f.certainty === "vision" && "italic")}>{f.text}</span>
        <span className="mt-[3px] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-sans text-[12px] text-ink-faint">
          <span className="lore-cert inline-flex items-center gap-[5px] tracking-[0.06em] uppercase" data-c={f.certainty}>
            <span className="lore-key size-[7px] rounded-full" data-c={f.certainty} aria-hidden />
            {CERTAINTY_LABEL[f.certainty]}
          </span>
          {place && (
            <Link to={`/?loc=${place.id}`} className="inline-flex items-center gap-1 hover:text-forest">
              <MapPin className="size-3" aria-hidden />
              {place.name}
            </Link>
          )}
          <SourceLink source={f.sourceRefs[0]} />
        </span>
      </span>
    </li>
  );
}

function SessionLinks({ sessions }: { sessions: AxisSession[] }) {
  return (
    <p className="mt-3 font-book text-[17px] leading-[1.9]">
      {[...sessions].reverse().map((s) => (
        <Link
          key={s.id}
          id={`sess-${s.id}`}
          to={`/journal/${s.id}`}
          className="mr-4 inline-block underline decoration-line-strong underline-offset-[5px] hover:text-forest"
        >
          <span className="font-bold text-forest">{s.n}</span> {s.title}
        </Link>
      ))}
    </p>
  );
}
