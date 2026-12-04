import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readAuthError, withoutAuthParams, type AuthUrlError } from "@/domain/authErrors";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase is used only when both public settings are present; otherwise the app runs in demo mode. */
export const supabaseConfigured = Boolean(url && anonKey);

/**
 * A failed magic link lands with error params in the URL. Read them before the client starts
 * (it consumes the URL), then tidy the address bar so a reload doesn't show the error again.
 */
export const initialAuthError: AuthUrlError | null =
  typeof window === "undefined" ? null : readAuthError(window.location);
if (initialAuthError) window.history.replaceState(null, "", withoutAuthParams(window.location));

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // Implicit flow: the link works even when opened in a different browser or device from
        // the one that asked for it (PKCE would require the same browser).
        flowType: "implicit",
      },
    })
  : null;

export const ASSET_BUCKET = "campaign-assets";
