// The free SRD 5.2 monsters, bundled from Open5e by scripts/import-srd.mjs (npm run import:srd).
// Loaded on demand, so only the DM's pages pay for the file.
import type { StatBlock } from "@/domain/statblock";

/** The credit the CC-BY 4.0 licence asks for, shown with the cards and on the Settings page. */
export const SRD_ATTRIBUTION =
  "This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.";
export const SRD_URL = "https://www.dndbeyond.com/srd";
export const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/";

/** Bundled monsters' keys carry this prefix; the DM's own will carry another. */
export const SRD_PREFIX = "srd:";

let cache: Promise<StatBlock[]> | null = null;

export function loadSrd(): Promise<StatBlock[]> {
  cache ??= import("./monsters.json").then((m) =>
    (m.default as unknown as StatBlock[]).map((b) => ({ ...b, key: SRD_PREFIX + b.key })),
  );
  return cache;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Names starting with the query first, then names containing it; alphabetical within each. */
export function searchStatBlocks(list: readonly StatBlock[], query: string, limit = 8): StatBlock[] {
  const q = norm(query);
  if (!q) return [];
  const starts: StatBlock[] = [];
  const contains: StatBlock[] = [];
  for (const b of list) {
    const n = norm(b.name);
    if (n.startsWith(q) || n.split(" ").some((w) => w.startsWith(q) && q.length > 2)) starts.push(b);
    else if (n.includes(q)) contains.push(b);
  }
  return [...starts, ...contains].slice(0, limit);
}
