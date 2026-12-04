import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { describe, inverse, mergeChanges, type Activity, type Change } from "@/domain/activity";
import { CampaignData, keyOf, type CollectionKey } from "@/domain/schema";
import { planSeed } from "@/domain/seedMerge";
import { applyRemovals, applyUpserts } from "@/persistence/demoRepository";
import { useSession } from "./session";

export const campaignKey = (campaignId: string | null) => ["campaign", campaignId] as const;

export function useCampaignQuery() {
  const { repo, campaignId } = useSession();
  return useQuery({
    queryKey: campaignKey(campaignId),
    queryFn: () => repo.load(campaignId!),
    enabled: !!campaignId,
    staleTime: 30_000,
  });
}

/** Data is guaranteed by <CampaignGate>; screens can read it synchronously. */
export function useCampaign(): CampaignData {
  const q = useCampaignQuery();
  if (!q.data) throw new Error("useCampaign called before data loaded");
  return q.data;
}

// ── Save feedback, undo and history ─────────────────────────────────────────
type SaveStatus = { state: "idle" | "saving" | "saved" | "error"; message?: string };
type SaveCtxValue = {
  status: SaveStatus;
  set: (s: SaveStatus) => void;
  /** The most recent change, for the undo toast. */
  last: Activity | null;
  setLast: (a: Activity | null) => void;
  /** While a group is open, saves collect here and become one history entry. */
  group: React.MutableRefObject<Change[] | null>;
};
const SaveCtx = createContext<SaveCtxValue | null>(null);

export function SaveStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SaveStatus>({ state: "idle" });
  const [last, setLast] = useState<Activity | null>(null);
  const group = useRef<Change[] | null>(null);
  const value = useMemo(() => ({ status, set: setStatus, last, setLast, group }), [status, last]);
  return <SaveCtx.Provider value={value}>{children}</SaveCtx.Provider>;
}
export function useSaveStatus() {
  return useContext(SaveCtx)!.status;
}
export function useLastActivity() {
  const c = useContext(SaveCtx)!;
  return { last: c.last, dismiss: () => c.setLast(null) };
}

export const historyKey = (campaignId: string | null) => ["history", campaignId] as const;
export function useHistory() {
  const { repo, campaignId } = useSession();
  return useQuery({ queryKey: historyKey(campaignId), queryFn: () => repo.listActivity(campaignId!), enabled: !!campaignId });
}

const newId = () => `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Optimistic writes: the cache updates immediately, the repository persists, and on failure
 * the cache is rolled back and the error surfaced in the save indicator.
 */
export function useCampaignMutations() {
  const { repo, campaignId, canEdit, mode, user } = useSession();
  const qc = useQueryClient();
  const save = useContext(SaveCtx)!;
  const key = campaignKey(campaignId);
  const actor = () => user?.email ?? (localStorage.getItem("unrooted-kin:author") || "You");

  const record = useCallback(
    async (a: Activity) => {
      save.setLast(a);
      try {
        await repo.recordActivity(campaignId!, a);
        await qc.invalidateQueries({ queryKey: historyKey(campaignId) });
      } catch (e) {
        console.warn("Could not record history", e);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [repo, campaignId, qc, save.setLast],
  );

  const run = useCallback(
    async (
      optimistic: (d: CampaignData) => CampaignData,
      persist: () => Promise<void>,
      label: string,
      changesOf?: (prev: CampaignData) => Change[],
      opts: { privateOnly?: boolean } = {},
    ) => {
      if (!canEdit && !opts.privateOnly) throw new Error("You have view-only access to this campaign.");
      const prev = qc.getQueryData<CampaignData>(key);
      const changes = prev && changesOf ? changesOf(prev) : [];
      if (prev) qc.setQueryData(key, optimistic(prev));
      save.set({ state: "saving", message: label });
      try {
        await persist();
        save.set({
          state: "saved",
          message: mode === "demo" ? "Saved in this browser" : "Saved",
        });
      } catch (e) {
        if (prev) qc.setQueryData(key, prev);
        save.set({ state: "error", message: e instanceof Error ? e.message : String(e) });
        throw e;
      }
      if (!changes.length) return;
      if (save.group.current) save.group.current.push(...changes);
      else await record({ id: newId(), at: new Date().toISOString(), actor: actor(), label: describe(changes), changes });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, campaignId, canEdit, mode, save.set, record],
  );

  const before = (prev: CampaignData, k: CollectionKey, id: string) =>
    ((prev[k] as Record<string, unknown>[]).find((r) => keyOf(k, r) === id) ?? null) as Record<string, unknown> | null;

  return useMemo(
    () => ({
      upsert: <K extends CollectionKey>(k: K, records: CampaignData[K], label = "Saving…") => {
        const stamp = new Date().toISOString();
        const stamped = (records as Record<string, unknown>[]).map((r) => ({ ...r, updatedAt: stamp }));
        const onlyPrivateNotes = k === "notes" && stamped.every((r) => (r as Record<string, unknown>).private === true);
        return run(
          (d) => applyUpserts(d, { [k]: stamped }),
          () => repo.upsert(campaignId!, k, stamped as CampaignData[K]),
          label,
          (prev) => stamped.map((r) => ({ collection: k, key: keyOf(k, r), before: before(prev, k, keyOf(k, r)), after: r })),
          { privateOnly: onlyPrivateNotes },
        );
      },
      remove: (k: CollectionKey, ids: string[], label = "Deleting…") => {
        const drop = new Set(ids);
        if (!ids.length) return Promise.resolve();
        return run(
          (d) => ({ ...d, [k]: (d[k] as Record<string, unknown>[]).filter((r) => !drop.has(keyOf(k, r))) }) as CampaignData,
          () => repo.remove(campaignId!, k, ids),
          label,
          (prev) => ids.map((id) => ({ collection: k, key: id, before: before(prev, k, id), after: null })).filter((c) => c.before),
          {
            privateOnly:
              k === "notes" &&
              ids.every((id) => (qc.getQueryData<CampaignData>(key)?.notes.find((n) => n.id === id) as { private?: boolean } | undefined)?.private === true),
          },
        );
      },
      /** Several saves that should undo together (e.g. an episode with its route and events). */
      group: async <T,>(label: string, fn: () => Promise<T>): Promise<T> => {
        const outer = save.group.current;
        if (outer) return fn(); // already inside a group: join it
        save.group.current = [];
        try {
          return await fn();
        } finally {
          const changes = mergeChanges(save.group.current ?? []);
          save.group.current = null;
          if (changes.length) await record({ id: newId(), at: new Date().toISOString(), actor: actor(), label, changes });
        }
      },
      /** Put records back the way they were before `a` (an undo or a restore from history). */
      undo: async (a: Activity) => {
        const { upserts, removals } = inverse(a);
        const prev = qc.getQueryData<CampaignData>(key);
        const changes: Change[] = [];
        if (prev) {
          for (const [k, recs] of Object.entries(upserts) as [CollectionKey, Record<string, unknown>[]][])
            for (const r of recs) changes.push({ collection: k, key: keyOf(k, r), before: before(prev, k, keyOf(k, r)), after: r });
          for (const [k, ids] of Object.entries(removals) as [CollectionKey, string[]][])
            for (const id of ids) {
              const b = before(prev, k, id);
              if (b) changes.push({ collection: k, key: id, before: b, after: null });
            }
        }
        const order: CollectionKey[] = ["episodes", "episodeTexts", "maps", "locations", "locationChanges", "visits", "events", "characters", "lore", "notes", "importQuestions"];
        const ups = (Object.entries(upserts) as [CollectionKey, Record<string, unknown>[]][]).sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]));
        const rms = (Object.entries(removals) as [CollectionKey, string[]][]).sort((x, y) => order.indexOf(y[0]) - order.indexOf(x[0]));
        save.group.current = null;
        await run(
          (d) => applyRemovals(applyUpserts(d, upserts), removals),
          async () => {
            for (const [k, ids] of rms) if (ids.length) await repo.remove(campaignId!, k, ids);
            for (const [k, recs] of ups) if (recs.length) await repo.upsert(campaignId!, k, recs as never);
          },
          "Undoing…",
        );
        if (changes.length) await record({ id: newId(), at: new Date().toISOString(), actor: actor(), label: `Undid: ${a.label}`, changes, undoes: a.id });
      },
      replaceAll: (data: CampaignData) =>
        run(
          () => CampaignData.parse({ ...data, campaign: { ...data.campaign, id: campaignId! } }),
          () => repo.replaceAll(campaignId!, data),
          "Replacing campaign data…",
        ),
      /** Idempotent import of the source notes. Returns the plan that was applied. */
      importSourceNotes: async () => {
        const current = qc.getQueryData<CampaignData>(key) ?? null;
        const { buildSeed } = await import("@/data/seed");
        const plan = planSeed(buildSeed(), current, await repo.tombstones(campaignId!));
        const entries = Object.entries(plan.upserts) as [CollectionKey, Record<string, unknown>[]][];
        // Episodes first (other tables reference them), then locations, then the rest.
        const order: CollectionKey[] = ["episodes", "episodeTexts", "maps", "locations", "locationChanges", "visits", "events", "characters", "lore", "notes", "importQuestions"];
        entries.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
        await run(
          (d) => applyRemovals(applyUpserts(d, plan.upserts), plan.removals),
          async () => {
            for (const [k, recs] of entries) await repo.upsert(campaignId!, k, recs as never);
            for (const [k, ids] of Object.entries(plan.removals) as [CollectionKey, string[]][]) await repo.remove(campaignId!, k, ids);
          },
          "Importing source notes…",
        );
        return plan;
      },
      refresh: () => qc.invalidateQueries({ queryKey: key }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, repo, campaignId, qc],
  );
}

/**
 * A shared (Supabase) campaign starts empty. The first editor to open it loads the source notes,
 * the same seed demo mode starts from, so the shared atlas matches the local one.
 */
export function useAutoSeed() {
  const { mode, canEdit, campaignId: id } = useSession();
  const data = useCampaign();
  const m = useCampaignMutations();
  const tried = useRef<string | null>(null);
  const empty = data.episodes.length === 0;
  useEffect(() => {
    if (mode !== "supabase" || !canEdit || !empty || !id || tried.current === id) return;
    tried.current = id;
    m.importSourceNotes().catch((e) => console.error("Loading source notes failed", e));
  }, [mode, canEdit, empty, id, m]);
}

export function useImageUrl(path: string | null | undefined) {
  const { repo } = useSession();
  return useQuery({
    queryKey: ["image", path],
    queryFn: () => repo.imageUrl(path!),
    enabled: !!path,
    staleTime: 50 * 60_000,
  });
}

export function useUpload() {
  const { repo, campaignId } = useSession();
  return useMutation({
    mutationFn: ({ kind, file }: { kind: "maps" | "portraits" | "locations"; file: File }) =>
      repo.uploadImage(campaignId!, kind, file),
  });
}
