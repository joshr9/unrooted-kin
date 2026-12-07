// Editors post a session's recap to the party's Discord (src/server/discordRecap.ts holds the webhook).
import { Check, Send } from "lucide-react";
import { useState } from "react";
import { useCampaign } from "@/app/data";
import { useSession } from "@/app/session";
import { positionsAsOf, type Session } from "@/domain/journal";
import { pinnedMapJpeg } from "./recapMap";
import { fightLine, fightsForEpisode } from "@/domain/fights";
import { supabase } from "@/persistence/supabase";

const PROBLEM: Record<string, string> = {
  "not-configured": "Discord isn't connected yet (the webhook isn't set on the server).",
  "signed-out": "Your sign-in expired. Reload the page and try again.",
  "not-an-editor": "Only owners and editors can post to Discord.",
  "bad-request": "This session couldn't be posted.",
  "discord-failed": "Discord didn't accept the post. Try again in a moment.",
};

/** Posts the recap; `placeId` is where the party ended up, pinned on the map picture. */
export function PostToDiscordButton({ s, placeId, place }: { s: Session; placeId: string | undefined; place: string | undefined }) {
  const data = useCampaign();
  const { mode, canEdit, campaignId } = useSession();
  const [state, setState] = useState<"idle" | "posting" | "posted">("idle");
  if (mode !== "supabase" || !canEdit || !campaignId || !supabase) return null;

  const post = async () => {
    if (!confirm(`Post the recap of Session ${s.n}, “${s.episode.title}”, to the party's Discord?`)) return;
    setState("posting");
    // Where the place stood as of this session (Skyrend moved, for one).
    const at = placeId ? positionsAsOf(data, s.episode.order)(placeId) : null;
    const map = at && place ? await pinnedMapJpeg(at, place) : null;
    const name = (id: string) => data.characters.find((c) => c.id === id)?.name.split(" ")[0] ?? "Someone";
    const fought = fightsForEpisode(s.episode, data.notes)
      .map((n) => (n.fight ? fightLine(n.fight, name) : n.body))
      .join("\n")
      .slice(0, 1000);
    const token = (await supabase!.auth.getSession()).data.session?.access_token;
    const res = await fetch("/api/discord-recap", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        campaignId,
        episodeId: s.id,
        label: `Session ${s.n}`,
        title: s.episode.title,
        summary: s.episode.summary.slice(0, 3000),
        place,
        ...(fought ? { fought } : {}),
        ...(map ? { map } : {}),
      }),
    }).catch(() => null);
    if (res?.ok) {
      setState("posted");
      setTimeout(() => setState("idle"), 3000);
      return;
    }
    setState("idle");
    const error = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined;
    alert(PROBLEM[error ?? ""] ?? "Couldn't reach the server. Check your connection and try again.");
  };

  return (
    <button type="button" className="j-btn" onClick={post} disabled={state !== "idle"} title="Post this session's recap to the party's Discord">
      {state === "posted" ? <Check className="size-3.5" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
      <span className="j-hide-mobile">{state === "posting" ? "Posting…" : state === "posted" ? "Posted" : "Discord"}</span>
    </button>
  );
}
