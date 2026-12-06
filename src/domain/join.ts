// Join links: https://unrootedkin.com/join/<code>. Pure helpers, tested in join.test.ts.

export const PENDING_JOIN_KEY = "unrooted-kin:pending-join";

/** The code in a /join/<code> path, or null. Codes are letters and digits only. */
export function joinCodeFromPath(pathname: string): string | null {
  const m = /^\/join\/([A-Za-z0-9]{16,64})\/?$/.exec(pathname);
  return m ? m[1]! : null;
}

/** A join code from whatever a player pastes: the whole link, a link without https, or the bare code. */
export function joinCodeFromInput(text: string): string | null {
  const t = text.trim();
  if (/^[A-Za-z0-9]{16,64}$/.test(t)) return t;
  const m = /\/join\/([A-Za-z0-9]{16,64})\/?(?:[?#].*)?$/.exec(t);
  return m ? m[1]! : null;
}

export const joinUrl = (origin: string, code: string) => `${origin.replace(/\/$/, "")}/join/${code}`;

/** Where the magic link should bring someone back: to the join page if they're joining. */
export const signInReturnUrl = (origin: string, pendingCode: string | null) => (pendingCode ? joinUrl(origin, pendingCode) : origin);

/** The Kin in the order a player scans for their own name; taken ones last. */
export function kinChoices<C extends { name: string; claimed: boolean }>(characters: C[]) {
  return [...characters].sort((a, b) => Number(a.claimed) - Number(b.claimed) || a.name.localeCompare(b.name));
}
