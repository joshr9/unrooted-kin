import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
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
        const out = await handleDdbRequest(id, fetch, { details: new URLSearchParams(query).get("details") === "1" });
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

export default defineConfig({
  plugins: [react(), tailwindcss(), ddbApi(), linkPreviews()],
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
});
