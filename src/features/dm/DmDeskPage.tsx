import { Lock, NotebookPen, Skull, Target, Users } from "lucide-react";
import { useMemo } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { excerpt, playerRows, unlinkedPlayers, type DeskMember, type PlayerRow } from "@/domain/dmDesk";
import { cn } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { useMembers } from "../me/CharacterPicker";
import { DmNotes } from "../session/DmScreen";
import { Bestiary } from "./Bestiary";

type View = "players" | "notebook" | "bestiary";
const VIEWS: [View, string, typeof Users][] = [
  ["players", "The players", Users],
  ["notebook", "Notebook", NotebookPen],
  ["bestiary", "Bestiary", Skull],
];

/**
 * The DM's desk, in the slot where players have My character: the Kin as their players see them
 * (goals, own words, shared memories), the DM's private notebook with the open threads, and the
 * bestiary for stat cards and the next fight.
 */
export function DmDeskPage() {
  const { role } = useSession();
  const [params, setParams] = useSearchParams();
  const asked = params.get("view");
  const view: View = asked === "notebook" || asked === "bestiary" ? asked : "players";
  if (role !== "owner") return <Navigate to="/" replace />;
  return (
    <PageFrame wide>
      <EditorialHeader title="DM desk" intro="Prep between sessions: what your players care about, your own notes, and the monsters you'll throw at them." />
      <div role="tablist" aria-label="DM desk" className="mt-4 flex w-full max-w-md gap-1 rounded-lg bg-parchment/70 p-0.5">
        {VIEWS.map(([v, label, Icon]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setParams(v === "players" ? {} : { view: v }, { replace: true })}
            className={cn(
              "flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 font-ledger text-base tracking-[0.03em]",
              view === v ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-forest",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <div className="mt-5">{view === "players" ? <Players /> : view === "notebook" ? <Notebook /> : <Bestiary />}</div>
    </PageFrame>
  );
}

function Players() {
  const data = useCampaign();
  const { mode } = useSession();
  const members = useMembers();
  const desk: DeskMember[] = useMemo(
    () => (members.data ?? []).map((m) => ({ userId: m.user_id, email: m.email, displayName: m.display_name, role: m.role, characterId: m.character_id })),
    [members.data],
  );
  const rows = useMemo(() => playerRows(data.characters, data.notes, desk), [data.characters, data.notes, desk]);
  const waiting = unlinkedPlayers(desk);
  if (rows.length === 0) return <p className="text-ui text-ink-soft">The party's characters haven't loaded yet.</p>;
  return (
    <>
      {waiting.length > 0 && (
        <p className="mb-4 rounded-xl border border-line bg-gold-wash px-4 py-2.5 text-ui text-gold-ink">
          Signed in but not linked to a character yet: {waiting.join(", ")}. They can pick one on My character.
        </p>
      )}
      <ul className="grid gap-4 md:grid-cols-2">
        {rows.map((r) => (
          <PlayerCard key={r.character.id} row={r} showPlayer={mode === "supabase"} />
        ))}
      </ul>
    </>
  );
}

function PlayerCard({ row, showPlayer }: { row: PlayerRow; showPlayer: boolean }) {
  const { character: c, playedBy, openGoals, doneGoals, memories } = row;
  const s = c.sheet?.stats ?? null;
  const classLine = s ? [s.species, s.classes.map((k) => `${k.name} ${k.level}`).join(" / ")].filter(Boolean).join(" · ") : null;
  const latest = memories[0];
  return (
    <li className="min-w-0 rounded-2xl border border-line bg-card p-4 shadow-soft">
      <div className="flex items-center gap-3">
        <CharacterAvatar character={c} size={48} />
        <div className="min-w-0 flex-1">
          <Link to={`/characters/${c.id}`} className="font-serif text-xl leading-tight font-semibold hover:text-forest">
            {c.name}
          </Link>
          <p className="truncate text-sm text-ink-soft">
            {[showPlayer ? (playedBy ? `Played by ${playedBy}` : "No player yet") : null, classLine].filter(Boolean).join(" · ") || "No sheet linked"}
          </p>
        </div>
      </div>

      <section className="mt-3">
        <h3 className="eyebrow mb-1 flex items-center gap-1.5">
          <Target className="size-3.5" aria-hidden /> Goals
        </h3>
        {openGoals.length ? (
          <ul className="list-disc space-y-0.5 pl-5 text-ui">
            {openGoals.map((g) => (
              <li key={g.id}>{g.text}</li>
            ))}
          </ul>
        ) : (
          <p className="text-ui text-ink-faint">None written yet.</p>
        )}
        {doneGoals > 0 && <p className="mt-1 text-sm text-ink-faint">{doneGoals} done</p>}
      </section>

      {c.ownWords.trim() && (
        <section className="mt-3">
          <h3 className="eyebrow mb-1">In their own words</h3>
          <p className="font-book text-ui leading-snug text-ink-soft italic">{excerpt(c.ownWords)}</p>
        </section>
      )}

      <section className="mt-3">
        <h3 className="eyebrow mb-1">Memories</h3>
        {latest ? (
          <>
            <p className="font-hand text-xl leading-snug">{excerpt(latest.body, 140)}</p>
            <p className="mt-1 text-sm text-ink-faint">
              {new Date(latest.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
              {memories.length > 1 && ` · ${memories.length} shared in all`}
            </p>
          </>
        ) : (
          <p className="text-ui text-ink-faint">No shared memories yet.</p>
        )}
      </section>
    </li>
  );
}

function Notebook() {
  const data = useCampaign();
  const threads = useMemo(
    () => data.lore.filter((l) => l.kind === "thread" || l.kind === "mystery").sort((a, b) => a.title.localeCompare(b.title)),
    [data.lore],
  );
  return (
    <div className="grid gap-8 lg:grid-cols-[3fr_2fr] lg:items-start">
      <section className="min-w-0">
        <h2 className="eyebrow mb-2 flex items-center gap-1.5">
          <Lock className="size-3.5" aria-hidden /> My notes
        </h2>
        <DmNotes />
      </section>
      <aside className="min-w-0">
        <h2 className="eyebrow mb-2">Open threads &amp; mysteries</h2>
        {threads.length ? (
          <ul className="space-y-2">
            {threads.map((l) => (
              <li key={l.id}>
                <Link to={`/lore/${l.id}`} className="block rounded-xl border border-line bg-card px-3.5 py-2.5 hover:border-forest">
                  <span className="font-medium">{l.title}</span>
                  <span className="ml-2 font-ledger text-xs text-ink-faint">{l.kind}</span>
                  {l.summary && <span className="mt-0.5 block text-sm text-ink-soft">{excerpt(l.summary, 120)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ui text-ink-faint">No threads or mysteries in the lore yet.</p>
        )}
      </aside>
    </div>
  );
}
