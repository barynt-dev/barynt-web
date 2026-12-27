import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { AuthError } from "next-auth";

const mockSignIn = mock();

mock.module("@/lib/db", () => ({ db: {} }));
mock.module("@/auth", () => ({ signIn: mockSignIn, signOut: mock() }));
// The SMTP server's answer to `verify()`; `send.test.ts`, which tests the
// real transport, runs in its own process.
const mockVerify = mock();
mock.module("@/lib/mail/transport", () => ({
  getTransport: () => ({ verify: mockVerify }),
}));

import { sendMagicLink } from "@/features/auth/actions";
import { resetMailReachable } from "@/lib/mail/send";

function authErrorOfType(type: string): AuthError {
  const err = new AuthError("test");
  // biome-ignore lint/suspicious/noExplicitAny: `.type` is set by subclass constructors (AccessDenied.type etc.), not assignable on the base class from userland.
  (err as any).type = type;
  return err;
}

describe("sendMagicLink()", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockVerify.mockReset();
    mockVerify.mockResolvedValue(true);
    // `verify()`'s answer is kept for a minute; each test asks afresh.
    resetMailReachable();
    process.env.SMTP_HOST = "smtp.example.com";
  });

  afterEach(() => {
    delete process.env.SMTP_HOST;
  });

  it("rejects an empty address without ever calling next-auth", async () => {
    const result = await sendMagicLink("   ");
    expect(result).toEqual({ error: "Please enter your email address." });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("rejects an address that isn't one, without calling next-auth (BARY-333)", async () => {
    for (const bad of ["alice", "a@@b", "@example.com", "alice@"]) {
      expect(await sendMagicLink(bad)).toEqual({
        error: "Please enter a valid email address.",
      });
    }
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("reports success for an allowed request", async () => {
    mockSignIn.mockResolvedValue(undefined);
    const result = await sendMagicLink("person@example.com");
    expect(result).toEqual({ ok: true });
  });

  // The `signIn` callback (auth.ts) throws AccessDenied for an unknown
  // address once AUTH_REGISTRATION_ENABLED=false — reported back the exact
  // same way as success, so a caller can't tell "no account for this
  // address" apart from "check your inbox". That distinction is precisely
  // the account-enumeration leak invite-only mode exists to close.
  it("reports success even when next-auth denies it — no account-enumeration leak", async () => {
    mockSignIn.mockRejectedValue(authErrorOfType("AccessDenied"));
    const result = await sendMagicLink("unknown@example.com");
    expect(result).toEqual({ ok: true });
  });

  // A real address gets the send error while SMTP is down; a denied one
  // must get the same answer then, or the outage tells them apart.
  it("fails a denied request like a real one while SMTP is down", async () => {
    mockSignIn.mockRejectedValue(authErrorOfType("AccessDenied"));
    mockVerify.mockRejectedValue(new Error("ECONNREFUSED"));
    const result = await sendMagicLink("unknown@example.com");
    expect(result).toEqual({
      error: "Could not send the magic link. Please try again.",
    });
  });

  // Without SMTP there is no mail provider; Auth.js's redirect for an
  // unknown provider would otherwise read as success.
  it("fails without SMTP instead of reporting a link that never goes out", async () => {
    delete process.env.SMTP_HOST;
    const result = await sendMagicLink("person@example.com");
    expect(result).toEqual({
      error: "Could not send the magic link. Please try again.",
    });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("still surfaces a genuine, unrelated failure", async () => {
    mockSignIn.mockRejectedValue(authErrorOfType("Configuration"));
    const result = await sendMagicLink("person@example.com");
    expect(result).toEqual({
      error: "Could not send the magic link. Please try again.",
    });
  });

  it("re-throws a non-auth error instead of swallowing it", async () => {
    mockSignIn.mockRejectedValue(new Error("boom"));
    await expect(sendMagicLink("person@example.com")).rejects.toThrow("boom");
  });
});
