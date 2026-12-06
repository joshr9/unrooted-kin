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

export default defineConfig({
  plugins: [react(), tailwindcss(), ddbApi()],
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
