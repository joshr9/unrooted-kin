// Turns Supabase Auth errors (from the magic-link redirect URL or from API calls) into
// messages a player can act on. Pure, so it can be tested without a browser.

export type AuthUrlError = { code: string; description: string };

/**
 * A failed magic link comes back as `#error=access_denied&error_code=otp_expired&error_description=…`
 * (implicit flow) or the same in the query string. Returns null when the URL carries no error.
 */
export function readAuthError(url: { hash: string; search: string }): AuthUrlError | null {
  for (const raw of [url.hash.replace(/^#/, ""), url.search.replace(/^\?/, "")]) {
    const p = new URLSearchParams(raw);
    if (p.has("error") || p.has("error_code")) {
      return {
        code: p.get("error_code") || p.get("error") || "unknown",
        description: p.get("error_description") || "",
      };
    }
  }
  return null;
}

/** Strip auth error params from a URL, keeping anything else. */
export function withoutAuthParams(url: { pathname: string; hash: string; search: string }) {
  const clean = (raw: string) => {
    const p = new URLSearchParams(raw);
    for (const k of ["error", "error_code", "error_description", "sb"]) p.delete(k);
    return p.toString();
  };
  const q = clean(url.search.replace(/^\?/, ""));
  const h = clean(url.hash.replace(/^#/, ""));
  return `${url.pathname}${q ? `?${q}` : ""}${h ? `#${h}` : ""}`;
}

export function friendlyAuthError(e: { code?: string; message?: string; description?: string; status?: number }): string {
  const code = (e.code ?? "").toLowerCase();
  const text = `${e.message ?? ""} ${e.description ?? ""}`.toLowerCase();
  if (code === "otp_expired" || text.includes("expired") || text.includes("invalid or has expired"))
    return "That sign-in link has expired or was already used. Links work once and only for an hour. Some email apps open links to scan them, which uses them up. Request a new one below.";
  if (code === "access_denied")
    return "That sign-in link didn't work. Request a new one below.";
  if (code === "over_email_send_rate_limit" || text.includes("email rate limit"))
    return "Too many sign-in emails have gone out in the last hour. Wait a while and try again, or ask the campaign owner to set up an email provider.";
  if (code === "over_request_rate_limit" || text.includes("security purposes") || e.status === 429)
    return "Please wait a minute before asking for another link.";
  if (text.includes("email address not authorized") || code === "email_address_not_authorized")
    return "The atlas can't email this address yet. The campaign owner needs to finish the email setup (custom SMTP in Supabase).";
  if (code === "email_address_invalid" || text.includes("invalid format") || text.includes("is invalid"))
    return "That doesn't look like an email address.";
  if (text.includes("signups not allowed") || code === "signup_disabled")
    return "New accounts are turned off for this atlas. Ask the campaign owner.";
  if (text.includes("failed to fetch") || text.includes("network"))
    return "Couldn't reach the server. Check your connection and try again.";
  return e.description || e.message || "Something went wrong signing in. Try again.";
}

/** Adding a member who hasn't signed in yet raises "No account for …" from the database. */
export function friendlyMemberError(message: string, email: string): string {
  if (/no account for/i.test(message))
    return `${email} hasn't signed in yet. Send them the atlas link; once they've signed in with that address, add them again.`;
  if (/only owners/i.test(message)) return "Only owners can add members.";
  if (/already plays/i.test(message)) return "Someone else already plays that character.";
  if (/at least one owner/i.test(message)) return "A campaign must keep at least one owner.";
  return message.replace(/^[A-Z][a-z ]+: /, "");
}
