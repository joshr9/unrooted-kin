// Asks the server (src/server/recapDraft.ts) for Claude's draft of an episode. The Anthropic key
// stays on the server; the browser only sends the caller's own sign-in token.
import type { Draft, DraftRequest } from "@/server/recapDraft";
import { supabase } from "@/persistence/supabase";

const PROBLEM: Record<string, string> = {
  "not-configured": "Drafting isn't set up yet (the Anthropic key isn't set on the server).",
  "signed-out": "Your sign-in expired. Reload the page and try again.",
  "not-an-editor": "Only owners and editors can draft episodes.",
  "bad-request": "These notes couldn't be sent. They may be too long.",
  "draft-failed": "Claude didn't answer. Try again in a moment.",
  refused: "Claude declined to sort these notes. Sort them by hand below.",
};

/** `code` "not-configured" means the server has no Anthropic key: the page then hides Claude. */
export async function requestDraft(body: DraftRequest): Promise<{ draft: Draft } | { error: string; code?: string }> {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  const res = await fetch("/api/recap-draft", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { error: "Couldn't reach the server. Check your connection and try again." };
  const data = (await res.json().catch(() => ({}))) as Partial<Draft> & { error?: string };
  if (!res.ok || !data.recap || !Array.isArray(data.moments)) return { error: PROBLEM[data.error ?? ""] ?? "Couldn't sort these notes. Try again.", code: data.error };
  return { draft: data as Draft };
}
