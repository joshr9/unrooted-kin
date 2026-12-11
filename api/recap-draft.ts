// POST /api/recap-draft → Claude drafts an episode from session notes (see src/server/recapDraft.ts).
// Node runtime, not edge: a draft can take longer than edge's 25 seconds to start answering.
// The time limit is set in vercel.json.
import { handleDraftRequest } from "../src/server/recapDraft";

declare const process: { env: Record<string, string | undefined> };

export function POST(request: Request): Promise<Response> {
  return handleDraftRequest(request, {
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
  });
}
