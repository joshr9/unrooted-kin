import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Role } from "@/domain/schema";
import { DemoRepository } from "@/persistence/demoRepository";
import type { CampaignRepository, CampaignSummary } from "@/persistence/repository";
import { supabase, supabaseConfigured } from "@/persistence/supabase";
import { SupabaseRepository } from "@/persistence/supabaseRepository";

type SessionState = {
  mode: "demo" | "supabase";
  repo: CampaignRepository;
  supabaseRepo: SupabaseRepository | null;
  demoRepo: DemoRepository | null;
  campaignId: string | null;
  role: Role;
  canEdit: boolean;
  user: { id: string; email: string | null } | null;
  setCampaign: (c: CampaignSummary | null) => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<SessionState | null>(null);
const CAMPAIGN_KEY = "unrooted-kin:campaign";

export const DEMO_CAMPAIGN_ID = "dirge";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [campaign, setCampaignState] = useState<CampaignSummary | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(CAMPAIGN_KEY) ?? "null") as CampaignSummary | null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<SessionState>(() => {
    if (!supabase) {
      const demoRepo = new DemoRepository();
      return {
        mode: "demo",
        repo: demoRepo,
        demoRepo,
        supabaseRepo: null,
        campaignId: DEMO_CAMPAIGN_ID,
        role: "owner",
        canEdit: true,
        user: null,
        setCampaign: () => undefined,
        signOut: async () => undefined,
      };
    }
    const supabaseRepo = new SupabaseRepository(supabase);
    const role = campaign?.role ?? "viewer";
    return {
      mode: "supabase",
      repo: supabaseRepo,
      supabaseRepo,
      demoRepo: null,
      campaignId: session ? (campaign?.id ?? null) : null,
      role,
      canEdit: role === "owner" || role === "editor",
      user: session ? { id: session.user.id, email: session.user.email ?? null } : null,
      setCampaign: (c) => {
        setCampaignState(c);
        if (c) localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(c));
        else localStorage.removeItem(CAMPAIGN_KEY);
      },
      signOut: async () => {
        await supabase!.auth.signOut();
        localStorage.removeItem(CAMPAIGN_KEY);
        setCampaignState(null);
      },
    };
    // The demo repository must be stable for the app's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, campaign?.id, campaign?.role]);

  if (!authReady) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
