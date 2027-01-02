import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { AuthError } from "next-auth";

const mockSignIn = mock();

mock.module("@/lib/db", () => ({ db: {} }));
mock.module("@/auth", () => ({ signIn: mockSignIn, signOut: mock() }));

import { sendMagicLink } from "@/features/auth/actions";

function authErrorOfType(type: string): AuthError {
  const err = new AuthError("test");
  // biome-ignore lint/suspicious/noExplicitAny: `.type` is set by subclass constructors (AccessDenied.type etc.), not assignable on the base class from userland.
  (err as any).type = type;
  return err;
}

describe("sendMagicLink()", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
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

  // What still ends in AccessDenied (the rate limit, or it failing) sends
  // nothing and answers alike for every address (BARY-339). Which mail an
  // address gets is `signInMailFor`'s, see signInMail.test.ts.
  it("answers a denied request like a sent one, without checking SMTP", async () => {
    mockSignIn.mockRejectedValue(authErrorOfType("AccessDenied"));
    expect(await sendMagicLink("person@example.com")).toEqual({ ok: true });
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
