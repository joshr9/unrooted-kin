// GET /api/ddb/:id → { stats } for a public D&D Beyond character (see src/server/ddbProxy.ts).
// Edge runtime: bundled at deploy, so it shares the app's TypeScript as-is.
import { handleDdbRequest } from "../../src/server/ddbProxy";

export const config = { runtime: "edge" };

export default function handler(request: Request): Promise<Response> | Response {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  const id = new URL(request.url).pathname.split("/").filter(Boolean).pop() ?? "";
  return handleDdbRequest(decodeURIComponent(id));
}
