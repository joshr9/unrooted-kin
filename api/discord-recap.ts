// POST /api/discord-recap → posts an episode recap to the party's Discord (see src/server/discordRecap.ts).
// Edge runtime: bundled at deploy, so it shares the app's TypeScript as-is.
import { handleRecapRequest } from "../src/server/discordRecap";

export const config = { runtime: "edge" };

// Vercel's edge runtime exposes the project's environment variables here.
declare const process: { env: Record<string, string | undefined> };

export default function handler(request: Request): Promise<Response> | Response {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  return handleRecapRequest(request, {
    DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL,
    SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
  });
}
