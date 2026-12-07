// GET /api/ddb/:id → { stats } for a public D&D Beyond character; ?details=1 → { details }, the
// descriptions behind it (see src/server/ddbProxy.ts).
// Edge runtime: bundled at deploy, so it shares the app's TypeScript as-is.
import { handleDdbRequest } from "../../src/server/ddbProxy";

export const config = { runtime: "edge" };

export default function handler(request: Request): Promise<Response> | Response {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  const url = new URL(request.url);
  const id = url.pathname.split("/").filter(Boolean).pop() ?? "";
  return handleDdbRequest(decodeURIComponent(id), fetch, { details: url.searchParams.get("details") === "1", live: url.searchParams.get("live") === "1" });
}
