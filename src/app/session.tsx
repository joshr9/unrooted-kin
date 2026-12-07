import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Viewer } from "@/domain/access";
import type { AuthUrlError } from "@/domain/authErrors";
import type { Role } from "@/domain/schema";
import { DemoRepository } from "@/persistence/demoRepository";
import type { CampaignRepository, CampaignSummary } from "@/persistence/repository";
import { initialAuthError, supabase, supabaseConfigured } from "@/persistence/supabase";
import { SupabaseRepository } from "@/persistence/supabaseRepository";

type SessionState = {
  mode: "demo" | "supabase";
  repo: CampaignRepository;
  supabaseRepo: SupabaseRepository | null;
  demoRepo: DemoRepository | null;
  campaignId: string | null;
  campaignName: string | null;
  role: Role;
  canEdit: boolean;
  user: { id: string; email: string | null } | null;
  /** Everything the access rules need about the person at the keyboard. */
  viewer: Viewer;
  /** The character I play in this campaign (null: not chosen). */
  characterId: string | null;
  setMyCharacter: (characterId: string | null) => Promise<void>;
  /** A failed magic link (expired, reused) that brought the user here. Shown once on the sign-in screen. */
  authError: AuthUrlError | null;
  setCampaign: (c: CampaignSummary | null) => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<SessionState | null>(null);
const CAMPAIGN_KEY = "unrooted-kin:campaign";
const DEMO_CHARACTER_KEY = "unrooted-kin:demo-character";

export const DEMO_CAMPAIGN_ID = "dirge";

type StoredCampaign = CampaignSummary & { userId?: string };

const demoRepo = supabaseConfigured ? null : new DemoRepository();
const supabaseRepo = supabase ? new SupabaseRepository(supabase) : null;

export const membershipKey = (campaignId: string | null, userId: string | null) => ["membership", campaignId, userId] as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [stored, setStored] = useState<StoredCampaign | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(CAMPAIGN_KEY) ?? "null") as StoredCampaign | null;
    } catch {
      return null;
    }
  });
  const [demoCharacter, setDemoCharacter] = useState<string | null>(() => localStorage.getItem(DEMO_CHARACTER_KEY));

  useEffect(() => {
    if (!supabase) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .catch(() => setSession(null))
      .finally(() => setAuthReady(true));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  // A campaign remembered on this device belongs to whoever chose it.
  const campaign = stored && (!stored.userId || stored.userId === userId) ? stored : null;
  const campaignId = supabase ? (userId ? (campaign?.id ?? null) : null) : DEMO_CAMPAIGN_ID;

  const setCampaign = useCallback(
    (c: CampaignSummary | null) => {
      const next = c ? { ...c, userId: userId ?? undefined } : null;
      setStored(next);
      if (next) localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(next));
      else localStorage.removeItem(CAMPAIGN_KEY);
    },
    [userId],
  );

  // Role and character come from the database each time, so a change by the owner shows up
  // without signing out (and a removed member is sent back to the campaign list).
  const membership = useQuery({
    queryKey: membershipKey(campaignId, userId),
    queryFn: () => supabaseRepo!.myMembership(campaignId!, userId!),
    enabled: !!supabaseRepo && !!campaignId && !!userId,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (!campaign || membership.data === undefined) return;
    if (membership.data === null) setCampaign(null);
    else if (membership.data.role !== campaign.role) setCampaign({ ...campaign, role: membership.data.role });
  }, [membership.data, campaign, setCampaign]);

  const setMyCharacter = useCallback(
    async (characterId: string | null) => {
      if (!supabaseRepo) {
        if (characterId) localStorage.setItem(DEMO_CHARACTER_KEY, characterId);
        else localStorage.removeItem(DEMO_CHARACTER_KEY);
        setDemoCharacter(characterId);
        return;
      }
      await supabaseRepo.setMemberCharacter(campaignId!, userId!, characterId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["membership"] }),
        qc.invalidateQueries({ queryKey: ["members", campaignId] }),
        // Earlier memories pick up the character in the database; reload them.
        qc.invalidateQueries({ queryKey: ["campaign", campaignId] }),
      ]);
    },
    [campaignId, userId, qc],
  );

  const signOut = useCallback(async () => {
    try {
      await supabase?.auth.signOut();
    } catch {
      // Already expired on the server: the local session is cleared anyway.
    }
    localStorage.removeItem(CAMPAIGN_KEY);
    setStored(null);
    setSession(null);
    qc.clear();
    await supabaseRepo?.clearOfflineCopies().catch(() => undefined);
  }, [qc]);

  const value = useMemo<SessionState>(() => {
    if (!supabaseRepo) {
      return {
        mode: "demo",
        repo: demoRepo!,
        demoRepo,
        supabaseRepo: null,
        campaignId: DEMO_CAMPAIGN_ID,
        campaignName: null,
        role: "owner",
        canEdit: true,
        user: null,
        viewer: { mode: "demo", userId: null, role: "owner", characterId: demoCharacter },
        characterId: demoCharacter,
        setMyCharacter,
        authError: null,
        setCampaign: () => undefined,
        signOut: async () => undefined,
      };
    }
    const role = membership.data?.role ?? campaign?.role ?? "viewer";
    return {
      mode: "supabase",
      repo: supabaseRepo,
      supabaseRepo,
      demoRepo: null,
      campaignId,
      campaignName: campaign?.name ?? null,
      role,
      canEdit: role === "owner" || role === "editor",
      user: session ? { id: session.user.id, email: session.user.email ?? null } : null,
      viewer: { mode: "supabase", userId, role, characterId: membership.data?.characterId ?? null },
      characterId: membership.data?.characterId ?? null,
      setMyCharacter,
      authError: initialAuthError,
      setCampaign,
      signOut,
    };
  }, [session, userId, campaign, campaignId, membership.data, demoCharacter, setMyCharacter, setCampaign, signOut]);

  // Restoring a saved session (or reading a magic link) takes a moment; never show a blank page.
  if (!authReady)
    return (
      <div className="flex h-[calc(var(--dvh)*100)] items-center justify-center bg-ivory text-[14px] text-ink-soft" role="status">
        Signing you in…
      </div>
    );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
