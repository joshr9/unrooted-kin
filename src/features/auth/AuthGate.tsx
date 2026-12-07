import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Plus } from "lucide-react";
import { useNavigate, useLocation } from "react-router";
import { CharacterAvatar } from "@/components/campaign";
import { joinCodeFromInput, joinCodeFromPath, kinChoices, PENDING_JOIN_KEY, signInReturnUrl } from "@/domain/join";
import { cn } from "@/lib/utils";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useCampaignQuery } from "@/app/data";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { friendlyAuthError, friendlyMemberError } from "@/domain/authErrors";
import type { CampaignSummary } from "@/persistence/repository";
import { supabase } from "@/persistence/supabase";

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(var(--dvh)*100)] items-center justify-center bg-ivory p-4">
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

const EMAIL_KEY = "unrooted-kin:last-email";

function SignIn({ joining }: { joining: string | null }) {
  const { authError } = useSession();
  const [email, setEmail] = useState(() => localStorage.getItem(EMAIL_KEY) ?? "");
  const [sent, setSent] = useState(false);
  // A failed link (expired, already used) explains itself instead of silently showing the form.
  const [error, setError] = useState<string | null>(() => (authError ? friendlyAuthError(authError) : null));
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await supabase!.auth.signInWithOtp({
        email: email.trim(),
        // Back to wherever this page is served from (unrootedkin.com, localhost, a preview URL).
        // Supabase only honours it if it's listed under Authentication → URL Configuration.
        options: { emailRedirectTo: signInReturnUrl(window.location.origin, joining) },
      });
      if (error) setError(friendlyAuthError({ code: error.code, message: error.message, status: error.status }));
      else {
        localStorage.setItem(EMAIL_KEY, email.trim());
        setSent(true);
      }
    } catch (err) {
      setError(friendlyAuthError({ message: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame>
      {sent ? (
        <div className="space-y-3 text-sm text-ink-soft">
          <p>
            Check <strong>{email}</strong> for a sign-in link from Unrooted Kin. Open it on this device or any other; it works once,
            within an hour.
          </p>
          <p className="text-[12.5px] text-ink-faint">Nothing after a couple of minutes? Look in spam, or send another.</p>
          <button type="button" className="text-[13px] font-medium text-forest hover:underline" onClick={() => setSent(false)}>
            Use a different email or send again
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-ink-soft">
            {joining
              ? "You've been invited to join the Kin. Sign in with your email, then claim your character. We'll email you a link: no password."
              : "Sign in to open your party's shared campaign atlas. We'll email you a link: no password."}
          </p>
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus autoComplete="email" />
          </Field>
          {error && <p role="alert" className="rounded-lg bg-rust-wash px-3 py-2 text-sm text-rust">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            <Mail /> Email me a sign-in link
          </Button>
        </form>
      )}
      {import.meta.env.DEV && <DevPasswordSignIn />}
    </Frame>
  );
}

/**
 * Local development only (stripped from production builds): sign in a test account by password,
 * so you can see the atlas as a player without waiting for an email. Create the account in
 * Supabase → Authentication → Users → Add user → Create new user (tick Auto Confirm User).
 */
function DevPasswordSignIn() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button type="button" className="mt-4 text-[12px] text-ink-faint hover:text-ink" onClick={() => setOpen(true)}>
        Local testing: sign in a test account with a password
      </button>
    );
  return (
    <form
      className="mt-4 space-y-2 border-t border-dashed border-line pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
        setBusy(false);
        if (error) setError(friendlyAuthError({ code: error.code, message: error.message, status: error.status }));
      }}
    >
      <p className="text-[12px] text-ink-faint">Only on localhost. For test accounts created in the Supabase dashboard.</p>
      <Input type="email" placeholder="Test account email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
      <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="off" />
      {error && <p role="alert" className="text-[12.5px] text-rust">{error}</p>}
      <Button type="submit" size="sm" disabled={busy}>Sign in test account</Button>
    </form>
  );
}

function CampaignPicker() {
  const { supabaseRepo, setCampaign, signOut, user } = useSession();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["campaigns", user?.id], queryFn: () => supabaseRepo!.listCampaigns() });
  // Starting a campaign is the DM's one-time step, so it stays behind a link: players never need it.
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("Unrooted Kin");
  const [world, setWorld] = useState("Dirge");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const id = await supabaseRepo!.createCampaign(name.trim(), world.trim());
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
      <h1 className="font-serif text-2xl font-semibold">Your campaigns</h1>
      <p className="mb-3 text-[12.5px] text-ink-faint">Signed in as {user?.email}</p>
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
          <li className="rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink-soft">
            <strong className="text-ink">Playing in a campaign?</strong> Paste the join link your DM shared, then claim your character.
            <PasteJoinLink />
            <p className="mt-3 text-[12.5px] text-ink-faint">
              No link? Ask the DM to add <strong className="text-ink-soft">{user?.email}</strong> under Settings → Party members, then{" "}
              <button type="button" className="font-medium text-forest hover:underline" onClick={() => list.refetch()}>check again</button>.
            </p>
          </li>
        )}
      </ul>
      {!starting ? (
        <div className="flex items-center justify-between border-t border-line pt-3 text-[13px]">
          <button type="button" className="text-ink-faint hover:text-ink" onClick={signOut}>Sign out</button>
          <button type="button" className="text-ink-faint hover:text-forest" onClick={() => setStarting(true)}>Start a new campaign</button>
        </div>
      ) : (
      <form onSubmit={create} className="space-y-3 border-t border-line pt-4">
        <p className="eyebrow">Start a campaign</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="World"><Input value={world} onChange={(e) => setWorld(e.target.value)} /></Field>
        </div>
        {error && <p className="text-sm text-rust">{error}</p>}
        <div className="flex items-center justify-between">
          <button type="button" className="text-[13px] text-ink-faint hover:text-ink" onClick={() => setStarting(false)}>Cancel</button>
          <Button type="submit" variant="primary" disabled={busy}><Plus /> Create</Button>
        </div>
        <p className="text-xs text-ink-faint">You become its DM. Episodes 1–54 and the atlas load on their own.</p>
      </form>
      )}
    </Frame>
  );
}

/** For a player who signed in without the join link: paste it here instead of hunting for it again. */
function PasteJoinLink() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    const code = joinCodeFromInput(text);
    if (!code) return setError("That doesn't look like a join link. It ends in /join/ and a long code.");
    navigate(`/join/${code}`);
  }
  return (
    <form onSubmit={submit} className="mt-3">
      <div className="flex gap-2">
        <Input
          aria-label="Join link"
          placeholder="https://unrootedkin.com/join/…"
          value={text}
          onChange={(e) => { setText(e.target.value); setError(null); }}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="primary" disabled={!text.trim()}>Join</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-[12.5px] text-rust">{error}</p>}
    </form>
  );
}

/** A join link (/join/<code>) is remembered until the player has claimed a character, so it
 * survives the trip out to their inbox and back even if the magic link lands on the home page. */
function usePendingJoin() {
  const loc = useLocation();
  const fromPath = joinCodeFromPath(loc.pathname);
  const [code, setCode] = useState<string | null>(() => fromPath ?? localStorage.getItem(PENDING_JOIN_KEY));
  useEffect(() => {
    if (fromPath) {
      localStorage.setItem(PENDING_JOIN_KEY, fromPath);
      setCode(fromPath);
    }
  }, [fromPath]);
  const clear = () => {
    localStorage.removeItem(PENDING_JOIN_KEY);
    setCode(null);
  };
  return { code, clear };
}

/** First sign-in from a join link: claim one of the Kin (or join as the note taker). */
function JoinCampaign({ code, onDone }: { code: string; onDone: () => void }) {
  const { supabaseRepo, setCampaign, user, signOut } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const preview = useQuery({ queryKey: ["join", code, user?.id], queryFn: () => supabaseRepo!.joinPreview(code), retry: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const enter = (campaignId: string, role: CampaignSummary["role"]) => {
    const p = preview.data!;
    setCampaign({ id: campaignId, name: p.name, worldName: p.worldName, role });
    qc.invalidateQueries({ queryKey: ["membership"] });
    qc.invalidateQueries({ queryKey: ["members"] });
    onDone();
    navigate("/", { replace: true });
  };

  // Already in with a character (or the DM opening their own link): straight in.
  const p = preview.data;
  const alreadyIn = !!p?.myRole && (!!p.myCharacterId || p.myRole !== "viewer");
  useEffect(() => {
    if (p && alreadyIn) enter(p.campaignId, p.myRole!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, alreadyIn]);

  async function claim(characterId: string | null) {
    setBusy(characterId ?? "none");
    setError(null);
    try {
      const id = await supabaseRepo!.claimCharacter(code, characterId);
      enter(id, p?.myRole ?? "viewer");
    } catch (e) {
      setError(friendlyMemberError((e as Error).message, ""));
      await preview.refetch();
    } finally {
      setBusy(null);
    }
  }

  if (preview.isLoading || alreadyIn) return <Frame><LoadingBlock label="Opening the invitation…" /></Frame>;
  if (preview.error || !p)
    return (
      <Frame>
        <p role="alert" className="rounded-lg bg-rust-wash px-3 py-2 text-sm text-rust">
          {(preview.error as Error | null)?.message.replace(/^[^:]+: /, "") ?? "That join link didn't work."}
        </p>
        <Button variant="ghost" className="mt-3" onClick={onDone}>Go to my campaigns</Button>
      </Frame>
    );

  const kin = kinChoices(p.characters);
  return (
    <Frame>
      <p className="eyebrow">Join {p.name}</p>
      <h1 className="mt-1 font-serif text-2xl font-semibold">Who do you play?</h1>
      <p className="mt-1 mb-4 text-[13px] text-ink-soft">Claim your character. Your memories will carry their name and portrait.</p>
      {kin.length === 0 ? (
        <p className="text-sm text-ink-soft">The DM's atlas is still loading the Kin. Try again in a minute.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {kin.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                disabled={c.claimed || !!busy}
                onClick={() => claim(c.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5 text-left hover:border-forest",
                  c.claimed && "cursor-not-allowed opacity-50 hover:border-line",
                )}
              >
                <CharacterAvatar character={{ id: c.id, name: c.name, portraitPath: null }} size={36} />
                <span className="min-w-0">
                  <span className="block truncate font-book text-[17px] font-semibold">{c.name}</span>
                  <span className="block text-[12px] text-ink-faint">{c.claimed ? "Already claimed" : busy === c.id ? "Claiming…" : "Claim"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-rust">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[13px]">
        <button type="button" className="text-ink-faint hover:text-ink" onClick={signOut}>Not {user?.email}? Sign out</button>
        <button type="button" className="font-medium text-forest hover:underline" disabled={!!busy} onClick={() => claim(null)}>
          I don't play one of the Kin (note taker)
        </button>
      </div>
    </Frame>
  );
}

/** Renders children only once the user is signed in (Supabase), has a campaign, and data loaded. */
export function CampaignGate({ children }: { children: ReactNode }) {
  const { mode, user, campaignId, setCampaign } = useSession();
  const q = useCampaignQuery();
  const join = usePendingJoin();
  if (mode === "supabase" && !user) return <SignIn joining={join.code} />;
  if (mode === "supabase" && join.code) return <JoinCampaign code={join.code} onDone={join.clear} />;
  if (mode === "supabase" && !campaignId) return <CampaignPicker />;
  if (q.isLoading) return <div className="flex h-[calc(var(--dvh)*100)] items-center justify-center"><LoadingBlock label="Opening the atlas…" /></div>;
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
