// Editors post a session's recap to the party's Discord (src/server/discordRecap.ts holds the webhook).
import { Check, Send } from "lucide-react";
import { useState } from "react";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { positionsAsOf, type Session } from "@/domain/journal";
import { pinnedMapJpeg } from "./recapMap";
import { fightLine, fightsForEpisode } from "@/domain/fights";
import { supabase } from "@/persistence/supabase";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const PROBLEM: Record<string, string> = {
  "not-configured": "Discord isn't connected yet (the webhook isn't set on the server).",
  "signed-out": "Your sign-in expired. Reload the page and try again.",
  "not-an-editor": "Only owners and editors can post to Discord.",
  "bad-request": "This session couldn't be posted.",
  "discord-failed": "Discord didn't accept the post. Try again in a moment.",
};

type Draft = { label: string; title: string; summary: string; place?: string; fought?: string; map?: string };

/**
 * Posts the recap; `placeId` is where the party ended up, pinned on the map picture.
 * Clicking opens a preview laid out like the Discord post; nothing is sent until "Post to Discord".
 */
export function PostToDiscordButton({ s, placeId, place }: { s: Session; placeId: string | undefined; place: string | undefined }) {
  const data = useCampaign();
  const { mode, canEdit, campaignId } = useSession();
  const [state, setState] = useState<"idle" | "preparing" | "posting" | "posted">("idle");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (mode !== "supabase" || !canEdit || !campaignId || !supabase) return null;

  const prepare = async () => {
    setState("preparing");
    setProblem(null);
    // Where the place stood as of this session (Skyrend moved, for one).
    const at = placeId ? positionsAsOf(data, s.episode.order)(placeId) : null;
    const map = at && place ? await pinnedMapJpeg(at, place) : null;
    const name = (id: string) => data.characters.find((c) => c.id === id)?.name.split(" ")[0] ?? "Someone";
    const fought = fightsForEpisode(s.episode, data.notes)
      .map((n) => (n.fight ? fightLine(n.fight, name) : n.body))
      .join("\n")
      .slice(0, 1000);
    setDraft({
      label: `Session ${s.n}`,
      title: s.episode.title,
      summary: s.episode.summary.slice(0, 3000),
      ...(place ? { place } : {}),
      ...(fought ? { fought } : {}),
      ...(map ? { map } : {}),
    });
    setState("idle");
  };

  const post = async () => {
    if (!draft) return;
    setState("posting");
    setProblem(null);
    const token = (await supabase!.auth.getSession()).data.session?.access_token;
    const res = await fetch("/api/discord-recap", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ campaignId, episodeId: s.id, ...draft }),
    }).catch(() => null);
    if (res?.ok) {
      setDraft(null);
      setState("posted");
      setTimeout(() => setState("idle"), 3000);
      return;
    }
    setState("idle");
    const error = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined;
    setProblem(PROBLEM[error ?? ""] ?? "Couldn't reach the server. Check your connection and try again.");
  };

  return (
    <>
      <button type="button" className="j-btn" onClick={prepare} disabled={state !== "idle"} title="Preview this session's recap, then post it to the party's Discord">
        {state === "posted" ? <Check className="size-3.5" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
        <span className="j-hide-mobile">{state === "preparing" ? "Preparing…" : state === "posted" ? "Posted" : "Discord"}</span>
      </button>
      <Dialog open={!!draft} onOpenChange={(open) => !open && state !== "posting" && setDraft(null)}>
        {draft && (
          <DialogContent title="Post to Discord?" description="This is what the party will see. To change the recap, cancel and use Edit.">
            <DiscordPreview draft={draft} />
            {problem && <p role="alert" className="mt-3 text-sm text-rust">{problem}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDraft(null)} disabled={state === "posting"}>Cancel</Button>
              <Button variant="primary" onClick={post} disabled={state === "posting"}>
                <Send /> {state === "posting" ? "Posting…" : "Post to Discord"}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/** Mirrors the embed built in src/server/discordRecap.ts: author, title, recap, fields, map, footer. */
function DiscordPreview({ draft }: { draft: Draft }) {
  return (
    <div className="max-h-[60vh] overflow-y-auto rounded-md bg-[#2b2d31] p-3 font-sans text-[#dbdee1]">
      <div className="text-sm font-semibold text-white">Unrooted Kin <span className="ml-1 rounded bg-[#5865f2] px-1 py-px text-xs font-medium">APP</span></div>
      <div className="mt-1.5 rounded border-l-4 border-[#3e5a47] bg-[#232428] p-3">
        <div className="text-xs font-semibold text-white">Previously on Unrooted Kin · {draft.label}</div>
        <div className="mt-1 text-base font-semibold text-[#00a8fc]">{draft.title}</div>
        {draft.summary && <p className="mt-1.5 text-sm leading-snug whitespace-pre-line">{draft.summary}</p>}
        {draft.place && (
          <div className="mt-2.5">
            <div className="text-xs font-semibold text-white">Where we are</div>
            <div className="text-sm">{draft.place}</div>
          </div>
        )}
        {draft.fought && (
          <div className="mt-2">
            <div className="text-xs font-semibold text-white">Fought</div>
            <div className="text-sm whitespace-pre-line">{draft.fought}</div>
          </div>
        )}
        <img
          src={draft.map ? `data:image/jpeg;base64,${draft.map}` : "/maps/dirge-atlas.jpg"}
          alt={draft.place ? `Map pinned at ${draft.place}` : "The Dirge atlas"}
          className="mt-3 w-full rounded"
        />
        <div className="mt-2 text-xs text-[#b5bac1]">Read the full session in the atlas</div>
      </div>
    </div>
  );
}
