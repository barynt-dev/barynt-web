import { beforeEach, describe, expect, it, mock } from "bun:test";

const accountFindUnique = mock();
const accountCreate = mock();
const userFindUnique = mock();

mock.module("@/lib/db", () => ({
  db: {
    account: { findUnique: accountFindUnique, create: accountCreate },
    user: { findUnique: userFindUnique },
  },
}));

const { resolveOAuthSignIn, providerVerifiedEmail } = await import(
  "@/lib/oauth-sign-in"
);

const account = {
  type: "oidc" as const,
  provider: "oidc",
  providerAccountId: "sub-123",
  access_token: "at",
};

function shadow(overrides: Record<string, unknown> = {}) {
  return {
    id: "shadow-1",
    emailVerified: null,
    emailSelfAdded: false,
    deactivatedAt: null,
    accounts: [],
    authenticators: [],
    ...overrides,
  };
}

beforeEach(() => {
  accountFindUnique.mockReset();
  accountCreate.mockReset();
  userFindUnique.mockReset();
  accountCreate.mockResolvedValue({});
});

describe("resolveOAuthSignIn (BARY-313)", () => {
  it("links an invited, untouched shadow account", async () => {
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(shadow());

    const state = await resolveOAuthSignIn("anna@example.com", account, {
      sub: "sub-123",
      email_verified: true,
    });

    expect(state).toEqual({
      knownUserId: null,
      linkedUserId: "shadow-1",
      isNewAccount: false,
    });
    expect(accountCreate).toHaveBeenCalledTimes(1);
    expect(accountCreate.mock.calls[0][0].data).toMatchObject({
      userId: "shadow-1",
      type: "oidc",
      provider: "oidc",
      providerAccountId: "sub-123",
      access_token: "at",
    });
  });

  it("does not link when the IdP says the address is unverified", async () => {
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(shadow());

    const state = await resolveOAuthSignIn("anna@example.com", account, {
      email_verified: false,
    });

    expect(state.linkedUserId).toBeNull();
    expect(state.isNewAccount).toBe(false);
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it.each([
    ["a confirmed address", { emailVerified: new Date() }],
    ["a provider login", { accounts: [{ id: "a1" }] }],
    ["a passkey", { authenticators: [{ credentialID: "c1" }] }],
    ["a deactivated account", { deactivatedAt: new Date() }],
  ])("never links an account with %s", async (_label, overrides) => {
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(shadow(overrides));

    const state = await resolveOAuthSignIn("anna@example.com", account, {
      email_verified: true,
    });

    expect(state).toEqual({
      knownUserId: null,
      linkedUserId: null,
      isNewAccount: false,
    });
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it("reports a brand-new account for an unknown address", async () => {
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(null);

    const state = await resolveOAuthSignIn("new@example.com", account, {});

    expect(state.isNewAccount).toBe(true);
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it("recognises a provider login that is already linked", async () => {
    accountFindUnique.mockResolvedValue({ userId: "u-1" });

    const state = await resolveOAuthSignIn("anna@example.com", account, {});

    expect(state).toEqual({
      knownUserId: "u-1",
      linkedUserId: null,
      isNewAccount: false,
    });
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  it("treats a parallel link of the same login as linked", async () => {
    accountFindUnique.mockResolvedValue(null);
    userFindUnique.mockResolvedValue(shadow());
    accountCreate.mockRejectedValue(
      Object.assign(new Error("unique"), { code: "P2002" }),
    );

    const state = await resolveOAuthSignIn("anna@example.com", account, {
      email_verified: true,
    });

    expect(state.linkedUserId).toBe("shadow-1");
  });
});

describe("providerVerifiedEmail", () => {
  it("trusts a provider without the claim (GitHub)", () => {
    expect(providerVerifiedEmail({ login: "anna" })).toBe(true);
    expect(providerVerifiedEmail(undefined)).toBe(true);
  });

  it("follows the claim when it is there", () => {
    expect(providerVerifiedEmail({ email_verified: true })).toBe(true);
    expect(providerVerifiedEmail({ email_verified: "true" })).toBe(true);
    expect(providerVerifiedEmail({ email_verified: false })).toBe(false);
    expect(providerVerifiedEmail({ email_verified: "false" })).toBe(false);
  });
});
