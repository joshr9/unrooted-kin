import { describe, expect, it } from "vitest";
import { friendlyAuthError, friendlyMemberError, readAuthError, withoutAuthParams } from "./authErrors";

describe("magic link errors", () => {
  it("reads an expired or reused link from the URL hash (implicit flow)", () => {
    const e = readAuthError({
      hash: "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      search: "",
    });
    expect(e).toEqual({ code: "otp_expired", description: "Email link is invalid or has expired" });
    expect(friendlyAuthError(e!)).toMatch(/expired or was already used/);
  });

  it("reads errors from the query string too, and ignores a successful sign-in", () => {
    expect(readAuthError({ hash: "", search: "?error=server_error&error_description=Oops" })?.code).toBe("server_error");
    expect(readAuthError({ hash: "#access_token=abc&type=magiclink", search: "" })).toBeNull();
    expect(readAuthError({ hash: "", search: "?journey=1" })).toBeNull();
  });

  it("cleans the address bar but keeps the app's own params", () => {
    expect(withoutAuthParams({ pathname: "/", search: "?journey=1&error=x", hash: "#error=a&error_code=otp_expired" })).toBe("/?journey=1");
  });

  it("explains rate limits and the default-SMTP restriction", () => {
    expect(friendlyAuthError({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" })).toMatch(/Too many sign-in emails/);
    expect(friendlyAuthError({ message: "For security purposes, you can only request this after 42 seconds.", status: 429 })).toMatch(/wait a minute/);
    expect(friendlyAuthError({ message: "Email address not authorized" })).toMatch(/email setup/);
    expect(friendlyAuthError({ message: "Something new" })).toBe("Something new");
  });

  it("tells an owner when a player hasn't signed in yet", () => {
    expect(friendlyMemberError("Adding member: No account for kim@example.com. Ask them to sign in once, then add them again.", "kim@example.com")).toMatch(
      /kim@example.com hasn't signed in yet/,
    );
    expect(friendlyMemberError("Linking character: Someone else already plays that character", "")).toBe("Someone else already plays that character.");
  });
});
