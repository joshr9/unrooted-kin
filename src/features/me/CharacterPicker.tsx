import { useQuery, useQueryClient } from "@tanstack/react-query";
import { joinUrl } from "@/domain/join";
import { useState } from "react";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { friendlyMemberError } from "@/domain/authErrors";
import { cn } from "@/lib/utils";

/** Everyone in the campaign and the character each plays (shared mode). */
export function useMembers() {
  const { supabaseRepo, campaignId } = useSession();
  return useQuery({
    queryKey: ["members", campaignId],
    queryFn: () => supabaseRepo!.listMembers(campaignId!),
    enabled: !!supabaseRepo && !!campaignId,
    // Players join from their own devices: show newcomers when the DM comes back to the tab.
    refetchOnWindowFocus: true,
  });
}

/** "I play ___": the party's characters as big buttons. Taken ones are marked and disabled. */
export function CharacterChoices({ onPicked }: { onPicked?: () => void }) {
  const data = useCampaign();
  const { characterId, setMyCharacter, user } = useSession();
  const members = useMembers();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const takenBy = new Map((members.data ?? []).filter((m) => m.character_id && m.user_id !== user?.id).map((m) => [m.character_id!, m.email ?? "another player"]));
  const party = data.characters.filter((c) => c.kind === "party").sort((a, b) => a.name.localeCompare(b.name));

  async function pick(id: string | null) {
    setBusy(id ?? "none");
    setError(null);
    try {
      await setMyCharacter(id);
      onPicked?.();
    } catch (e) {
      setError(friendlyMemberError((e as Error).message, ""));
    } finally {
      setBusy(null);
    }
  }

  if (party.length === 0) return <p className="text-sm text-ink-soft">The party's characters haven't loaded yet.</p>;
  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {party.map((c) => {
          const taken = takenBy.get(c.id);
          const mine = c.id === characterId;
          return (
            <li key={c.id}>
              <button
                type="button"
                disabled={!!taken || !!busy}
                onClick={() => pick(c.id)}
                aria-pressed={mine}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left transition-colors",
                  mine ? "border-forest ring-2 ring-forest/30" : "border-line hover:border-forest",
                  taken && "cursor-not-allowed opacity-50 hover:border-line",
                )}
              >
                <CharacterAvatar character={c} size={40} />
                <span className="min-w-0">
                  <span className="block truncate font-book text-[17px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[12px] text-ink-faint">
                    {mine ? "You" : taken ? `Played by ${taken}` : busy === c.id ? "Saving…" : "Available"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {characterId && (
        <button type="button" className="mt-3 text-[12.5px] text-ink-faint hover:text-rust" onClick={() => pick(null)} disabled={!!busy}>
          I don't play a character here
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-rust">{error}</p>}
    </div>
  );
}

const SKIP_KEY = (campaignId: string, userId: string | null) => `unrooted-kin:skip-character:${campaignId}:${userId ?? "demo"}`;

/**
 * First sign-in into a shared campaign: ask which character this player plays. Owners and the
 * note taker can say they don't play one; the question isn't asked again on this device.
 */
export function FirstRunCharacterPrompt() {
  const { mode, characterId, campaignId, user, role } = useSession();
  const members = useMembers();
  const [skipped, setSkipped] = useState(() => !!campaignId && localStorage.getItem(SKIP_KEY(campaignId, user?.id ?? null)) === "1");
  // Decide from the members list (already loaded) so the dialog never flashes for someone linked.
  const linked = characterId ?? members.data?.find((m) => m.user_id === user?.id)?.character_id ?? null;
  // Players only: the DM and the note taker are asked nothing (they can still pick in Settings).
  const open = mode === "supabase" && role === "viewer" && members.isSuccess && !linked && !skipped;
  const skip = () => {
    if (campaignId) localStorage.setItem(SKIP_KEY(campaignId, user?.id ?? null), "1");
    setSkipped(true);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && skip()}>
      <DialogContent title="Who do you play?" description="Your memories will carry your character's name and portrait. You can change this later in Settings or on My character.">
        <div className="mt-4">
          <CharacterChoices onPicked={() => setSkipped(true)} />
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={skip}>I don't play one of the Kin</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** DM only: the party's join link, and a way to replace it (the old one stops working). */
export function useJoinLink() {
  const { supabaseRepo, campaignId, role } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["join-code", campaignId],
    queryFn: () => supabaseRepo!.joinCode(campaignId!),
    enabled: !!supabaseRepo && !!campaignId && role === "owner",
    staleTime: Infinity,
  });
  return {
    url: q.data ? joinUrl(window.location.origin, q.data) : null,
    error: q.error as Error | null,
    reset: async () => {
      const code = await supabaseRepo!.resetJoinCode(campaignId!);
      qc.setQueryData(["join-code", campaignId], code);
    },
  };
}

/** Settings → Party members: the link the DM shares with the players. */
export function JoinLinkPanel() {
  const link = useJoinLink();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (link.error) return <p className="text-[13px] text-rust">{link.error.message}</p>;
  return (
    <div className="mb-4 rounded-xl border border-forest/30 bg-forest-wash/40 p-3.5">
      <p className="text-[13.5px] font-semibold">Invite the Kin</p>
      <p className="text-[12.5px] text-ink-soft">
        Share this link with your players. They sign in with their email, claim their character, and they're in as players. Only people with the link
        can join.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px]">{link.url ?? "…"}</code>
        <Button
          size="sm"
          disabled={!link.url}
          onClick={async () => {
            await navigator.clipboard.writeText(link.url!);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="mt-2 text-[12px]">
        {confirming ? (
          <span className="flex flex-wrap items-center gap-3">
            <span className="text-ink-soft">The current link stops working. Everyone already in stays in.</span>
            <button className="font-medium text-rust" onClick={async () => { await link.reset(); setConfirming(false); }}>Make a new link</button>
            <button className="text-ink-faint" onClick={() => setConfirming(false)}>Keep this one</button>
          </span>
        ) : (
          <button className="text-ink-faint hover:text-ink" onClick={() => setConfirming(true)}>Link shared too widely? Make a new one</button>
        )}
      </div>
    </div>
  );
}
