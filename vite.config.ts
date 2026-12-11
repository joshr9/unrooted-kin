import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** /api/ddb/:id under `npm run dev`, answered by the same handler Vercel runs (api/ddb/[id].ts). */
function ddbApi(): Plugin {
  return {
    name: "ddb-api",
    configureServer(server) {
      server.middlewares.use("/api/ddb/", async (req, res) => {
        const { handleDdbRequest } = (await server.ssrLoadModule("/src/server/ddbProxy.ts")) as typeof import("./src/server/ddbProxy");
        const [path = "", query = ""] = (req.url ?? "").split("?");
        const id = decodeURIComponent(path.replace(/^\//, ""));
        const out = await handleDdbRequest(id, fetch, { details: new URLSearchParams(query).get("details") === "1", live: new URLSearchParams(query).get("live") === "1" });
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await out.text());
      });
    },
  };
}

/** /api/discord-recap under `npm run dev`; DISCORD_WEBHOOK_URL may be set in .env.local (never VITE_). */
function discordRecapApi(mode: string): Plugin {
  return {
    name: "discord-recap-api",
    configureServer(server) {
      server.middlewares.use("/api/discord-recap", async (req, res) => {
        const { handleRecapRequest } = (await server.ssrLoadModule("/src/server/discordRecap.ts")) as typeof import("./src/server/discordRecap");
        const env = loadEnv(mode, process.cwd(), "");
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request(`http://${req.headers.host}/api/discord-recap`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
        });
        const out = await handleRecapRequest(request, {
          DISCORD_WEBHOOK_URL: env.DISCORD_WEBHOOK_URL,
          SUPABASE_URL: env.VITE_SUPABASE_URL,
          SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
        });
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await out.text());
      });
    },
  };
}

/** /api/recap-draft under `npm run dev`; ANTHROPIC_API_KEY may be set in .env.local (never VITE_). */
function recapDraftApi(mode: string): Plugin {
  return {
    name: "recap-draft-api",
    configureServer(server) {
      server.middlewares.use("/api/recap-draft", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          return res.end();
        }
        const { handleDraftRequest } = (await server.ssrLoadModule("/src/server/recapDraft.ts")) as typeof import("./src/server/recapDraft");
        const env = loadEnv(mode, process.cwd(), "");
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request(`http://${req.headers.host}/api/recap-draft`, {
          method: "POST",
          headers: req.headers as Record<string, string>,
          body: Buffer.concat(chunks),
        });
        const out = await handleDraftRequest(request, {
          ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
          SUPABASE_URL: env.VITE_SUPABASE_URL,
          SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
        });
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await out.text());
      });
    },
  };
}

/** Under `npm run dev`, link-preview crawlers get what middleware.ts serves on Vercel. */
function linkPreviews(): Plugin {
  return {
    name: "link-previews",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? "/").split("?")[0];
        if (req.method !== "GET" || /^\/(api|assets|maps|icons|@|src|node_modules)\b|\.[a-z0-9]+$/i.test(path)) return next();
        const lp = (await server.ssrLoadModule("/src/server/linkPreview.ts")) as {
          isLinkBot(ua: string | undefined): boolean;
          linkPreview(url: URL): unknown;
          previewHtml(preview: unknown): string;
        }; // typed by hand: the seed it imports uses the app's "@" alias, unknown to this tsconfig
        if (!lp.isLinkBot(req.headers["user-agent"])) return next();
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(lp.previewHtml(lp.linkPreview(new URL(req.url ?? "/", `http://${req.headers.host}`))));
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ddbApi(), discordRecapApi(mode), recapDraftApi(mode), linkPreviews()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // The map engine changes far less often than the app: its own file stays cached across deploys.
        codeSplitting: { groups: [{ name: "maplibre", test: /node_modules[\\/]maplibre-gl/ }] },
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
}));
