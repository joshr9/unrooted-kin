import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useCampaignQuery } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { supabase } from "@/persistence/supabase";

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ivory p-4">
      <div className="w-full max-w-[420px] rounded-2xl border border-line bg-panel p-7 shadow-float">
        <div className="mb-5 flex items-center gap-2.5">
          <img src="/compass.svg" alt="" className="size-8" />
          <span className="font-wordmark text-[24px] font-bold">Unrooted Kin</span>
        </div>
        {children}
      </div>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <Frame>
      {sent ? (
        <p className="text-sm text-ink-soft">
          Check <strong>{email}</strong> for a sign-in link. You can close this tab once you've used it.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-ink-soft">Sign in to open your party's shared campaign atlas.</p>
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus autoComplete="email" />
          </Field>
          {error && <p className="text-sm text-rust">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            <Mail /> Email me a sign-in link
          </Button>
        </form>
      )}
    </Frame>
  );
}

function CampaignPicker() {
  const { supabaseRepo, setCampaign, signOut, user } = useSession();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["campaigns", user?.id], queryFn: () => supabaseRepo!.listCampaigns() });
  const [name, setName] = useState("Unrooted Kin");
  const [world, setWorld] = useState("Dirge");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const id = await supabaseRepo!.createCampaign(name, world);
      await qc.invalidateQueries({ queryKey: ["campaigns"] });
      setCampaign({ id, name, worldName: world, role: "owner" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame>
      <h1 className="mb-3 font-serif text-2xl font-semibold">Your campaigns</h1>
      {list.isLoading && <LoadingBlock />}
      {list.error && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
      <ul className="mb-5 space-y-2">
        {list.data?.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => setCampaign(c)}
              className="flex w-full items-center justify-between rounded-xl border border-line bg-card px-4 py-3 text-left hover:border-forest"
            >
              <span>
                <span className="block font-book text-lg font-semibold">{c.name}</span>
                <span className="text-xs text-ink-faint">{c.worldName}</span>
              </span>
              <span className="rounded-full bg-forest-wash px-2 py-0.5 text-xs text-forest-deep capitalize">{c.role}</span>
            </button>
          </li>
        ))}
        {list.data?.length === 0 && (
          <li className="text-sm text-ink-soft">
            You're not in any campaign yet. Ask your campaign owner to add <strong>{user?.email}</strong>, or start one.
          </li>
        )}
      </ul>
      <form onSubmit={create} className="space-y-3 border-t border-line pt-4">
        <p className="eyebrow">Start a campaign</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="World"><Input value={world} onChange={(e) => setWorld(e.target.value)} /></Field>
        </div>
        {error && <p className="text-sm text-rust">{error}</p>}
        <div className="flex items-center justify-between">
          <button type="button" className="text-[13px] text-ink-faint hover:text-ink" onClick={signOut}>Sign out</button>
          <Button type="submit" variant="primary" disabled={busy}><Plus /> Create</Button>
        </div>
        <p className="text-xs text-ink-faint">After creating it, open Settings → Source notes to import Episodes 1–54.</p>
      </form>
    </Frame>
  );
}

/** Renders children only once the user is signed in (Supabase), has a campaign, and data loaded. */
export function CampaignGate({ children }: { children: ReactNode }) {
  const { mode, user, campaignId, setCampaign } = useSession();
  const q = useCampaignQuery();
  if (mode === "supabase" && !user) return <SignIn />;
  if (mode === "supabase" && !campaignId) return <CampaignPicker />;
  if (q.isLoading) return <div className="flex h-dvh items-center justify-center"><LoadingBlock label="Opening the atlas…" /></div>;
  if (q.error)
    return (
      <Frame>
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
        {mode === "supabase" && (
          <Button variant="ghost" onClick={() => setCampaign(null)}>Choose another campaign</Button>
        )}
      </Frame>
    );
  return <>{children}</>;
}
