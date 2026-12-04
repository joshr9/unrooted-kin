// Versioned JSON export/import. Binary images are NOT embedded: the bundle lists the
// image paths it references so the reader knows exactly what is missing.
import { z } from "zod";
import { checkIntegrity, type IntegrityIssue } from "./integrity";
import { CampaignData, COLLECTIONS, keyOf, type CollectionKey } from "./schema";

export const EXPORT_FORMAT = "unrooted-kin-campaign";
export const EXPORT_VERSION = 1;

export const ExportBundle = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  includesImages: z.literal(false),
  imageReferences: z.array(z.string()),
  data: CampaignData,
});
export type ExportBundle = z.infer<typeof ExportBundle>;

export function imageReferences(data: CampaignData): string[] {
  const refs = [
    ...data.maps.map((m) => m.imagePath),
    ...data.locations.map((l) => l.imagePath),
    ...data.characters.map((c) => c.portraitPath),
  ].filter((p): p is string => !!p);
  return [...new Set(refs)];
}

export function makeExport(data: CampaignData, now = new Date()): ExportBundle {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    includesImages: false,
    imageReferences: imageReferences(data),
    data,
  };
}

export type CollectionDiff = { added: number; changed: number; removed: number; unchanged: number };
export type ImportPreview =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      bundle: ExportBundle;
      diff: Record<CollectionKey, CollectionDiff>;
      integrity: IntegrityIssue[];
      campaignChanged: boolean;
    };

/** Parse + validate an import file and compare it with the current data. Applies nothing. */
export function previewImport(raw: string, current: CampaignData): ImportPreview {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  const head = z.object({ format: z.string(), version: z.number() }).safeParse(json);
  if (!head.success || head.data.format !== EXPORT_FORMAT) {
    return { ok: false, errors: ["This file is not an Unrooted Kin campaign export."] };
  }
  if (head.data.version !== EXPORT_VERSION) {
    return { ok: false, errors: [`Unsupported export version ${head.data.version} (expected ${EXPORT_VERSION}).`] };
  }
  const parsed = ExportBundle.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues
        .slice(0, 12)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }
  const bundle = parsed.data;
  const integrity = checkIntegrity(bundle.data);
  const diff = {} as Record<CollectionKey, CollectionDiff>;
  for (const key of COLLECTIONS) {
    const before = new Map(
      (current[key] as Record<string, unknown>[]).map((r) => [keyOf(key, r), JSON.stringify(r)]),
    );
    const after = (bundle.data[key] as Record<string, unknown>[]).map((r) => [keyOf(key, r), JSON.stringify(r)] as const);
    const d: CollectionDiff = { added: 0, changed: 0, removed: 0, unchanged: 0 };
    const seen = new Set<string>();
    for (const [k, v] of after) {
      seen.add(k);
      const prev = before.get(k);
      if (prev === undefined) d.added++;
      else if (prev === v) d.unchanged++;
      else d.changed++;
    }
    for (const k of before.keys()) if (!seen.has(k)) d.removed++;
    diff[key] = d;
  }
  return {
    ok: true,
    bundle,
    diff,
    integrity,
    campaignChanged: JSON.stringify(bundle.data.campaign) !== JSON.stringify(current.campaign),
  };
}
