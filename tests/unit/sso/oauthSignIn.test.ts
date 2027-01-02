import { beforeEach, describe, expect, it, mock } from "bun:test";

const accountFindUnique = mock();
const accountCreate = mock();
const userFindUnique = mock();
const txUserFindUnique = mock();
const txUserUpdate = mock();
const executeRaw = mock();

const tx = {
  $executeRaw: executeRaw,
  user: { findUnique: txUserFindUnique, update: txUserUpdate },
  account: { create: accountCreate },
};

mock.module("@/lib/db", () => ({
  db: {
    account: { findUnique: accountFindUnique },
    user: { findUnique: userFindUnique },
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  },
}));

const {
  resolveOAuthSignIn,
  providerVerifiedEmail,
  providerDeniesEmail,
  oauthSessionDecision,
  connectIntent,
  trustNewOAuthEmail,
} = await import("@/lib/oauth-sign-in");

const account = {
  type: "oidc" as const,
  provider: "oidc",
  providerAccountId: "sub-123",
  access_token: "at",
};
const verified = {
  sub: "sub-123",
  email: "anna@example.com",
  email_verified: true,
};

function shadow(overrides: Record<string, unknown> = {}) {
  return {
    emailVerified: null,
    emailSelfAdded: false,
    deactivatedAt: null,
    accounts: [],
    authenticators: [],
    invitations: [{ token: "t1" }],
    ...overrides,
  };
}

beforeEach(() => {
  for (const m of [
    accountFindUnique,
    accountCreate,
    userFindUnique,
    txUserFindUnique,
    txUserUpdate,
    executeRaw,
  ])
    m.mockReset();
  accountCreate.mockResolvedValue({});
  executeRaw.mockResolvedValue(1);
  accountFindUnique.mockResolvedValue(null);
  userFindUnique.mockResolvedValue({ id: "shadow-1" });
  txUserFindUnique.mockResolvedValue(shadow());
});

describe("resolveOAuthSignIn (BARY-313)", () => {
  it("links an invited, untouched shadow account under a lock", async () => {
    const state = await resolveOAuthSignIn(
      "anna@example.com",
      account,
      verified,
    );

    expect(state).toEqual({
      knownUserId: null,
      linkedUserId: "shadow-1",
      isNewAccount: false,
    });
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(accountCreate).toHaveBeenCalledTimes(1);
    expect(accountCreate.mock.calls[0][0].data).toMatchObject({
      userId: "shadow-1",
      type: "oidc",
      provider: "oidc",
      providerAccountId: "sub-123",
      access_token: "at",
    });
    // The provider proved the address: confirmed from now on (BARY-330).
    expect(txUserUpdate.mock.calls[0][0]).toMatchObject({
      where: { id: "shadow-1" },
      data: { emailVerified: expect.any(Date) },
    });
  });

  it("only counts an open invitation", async () => {
    const now = new Date("2026-12-24T12:00:00Z");
    await resolveOAuthSignIn("anna@example.com", account, verified, now);

    const where = txUserFindUnique.mock.calls[0][0].select.invitations.where;
    expect(where).toEqual({
      acceptedAt: null,
      expires: { gt: now },
      workspace: { suspended: false },
    });
  });

  it.each([
    ["claims nothing (GitHub)", "oidc", { login: "anna" }],
    ["says email_verified: false", "oidc", { email_verified: false }],
    ["contradicts itself", "oidc", { email_verified: false, verified: true }],
    ["uses Discord's claim without being Discord", "oidc", { verified: true }],
    ["is Discord and says verified: false", "discord", { verified: false }],
  ])(
    "does not link when the provider %s",
    async (_label, provider, profile) => {
      const state = await resolveOAuthSignIn(
        "anna@example.com",
        { ...account, type: "oauth", provider },
        profile,
      );

      expect(state.linkedUserId).toBeNull();
      expect(state.isNewAccount).toBe(false);
      expect(accountCreate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no open invitation (migrated or seeded account)", { invitations: [] }],
    ["a confirmed address", { emailVerified: new Date() }],
    ["a provider login", { accounts: [{ id: "a1" }] }],
    ["a passkey", { authenticators: [{ credentialID: "c1" }] }],
    ["a deactivated account", { deactivatedAt: new Date() }],
  ])("never links an account with %s", async (_label, overrides) => {
    txUserFindUnique.mockResolvedValue(shadow(overrides));

    const state = await resolveOAuthSignIn(
      "anna@example.com",
      account,
      verified,
    );

    expect(state).toEqual({
      knownUserId: null,
      linkedUserId: null,
      isNewAccount: false,
    });
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it("does not link when the verified claim is another address (BARY-330)", async () => {
    const state = await resolveOAuthSignIn("anna@example.com", account, {
      ...verified,
      email: "someone-else@example.com",
    });

    expect(state.linkedUserId).toBeNull();
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it("links on Discord's own verified claim", async () => {
    const state = await resolveOAuthSignIn(
      "anna@example.com",
      { ...account, type: "oauth", provider: "discord" },
      { email: "anna@example.com", verified: true },
    );

    expect(state.linkedUserId).toBe("shadow-1");
  });

  it("re-checks under the lock: a parallel login linked it first", async () => {
    txUserFindUnique.mockResolvedValue(shadow({ accounts: [{ id: "a1" }] }));

    const state = await resolveOAuthSignIn(
      "anna@example.com",
      account,
      verified,
    );

    expect(state.linkedUserId).toBeNull();
    expect(accountCreate).not.toHaveBeenCalled();
  });

  it("reports a brand-new account for an unknown address", async () => {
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
});

describe("provider email claims", () => {
  it("needs positive proof to link", () => {
    expect(providerVerifiedEmail({ email_verified: true }, "oidc")).toBe(true);
    expect(providerVerifiedEmail({ email_verified: "true" }, "google")).toBe(
      true,
    );
    expect(providerVerifiedEmail({ verified: true }, "discord")).toBe(true);
    expect(providerVerifiedEmail({ verified: true }, "oidc")).toBe(false);
    expect(providerVerifiedEmail({ login: "anna" }, "github")).toBe(false);
    expect(providerVerifiedEmail(undefined, "oidc")).toBe(false);
    expect(
      providerVerifiedEmail(
        { email_verified: false, verified: true },
        "discord",
      ),
    ).toBe(false);
  });

  it("only an explicit claim denies", () => {
    expect(providerDeniesEmail({ email_verified: false })).toBe(true);
    expect(providerDeniesEmail({ email_verified: "false" })).toBe(true);
    expect(providerDeniesEmail({ email_verified: true })).toBe(false);
    expect(providerDeniesEmail({ login: "anna" })).toBe(false);
    expect(providerDeniesEmail(undefined)).toBe(false);
  });
});

describe("oauthSessionDecision", () => {
  const active = { id: "u-1", deactivatedAt: null };
  const intent = connectIntent("u-1", "github");

  it("is an ordinary sign-in without a session (or a dangling one)", () => {
    expect(oauthSessionDecision(null, "github", undefined)).toBe("anonymous");
    expect(oauthSessionDecision(null, "github", intent)).toBe("anonymous");
  });

  it("connects only when this very account asked for this provider", () => {
    expect(oauthSessionDecision(active, "github", intent)).toBe("connect");
  });

  it("refuses a login that finds a session without the intent", () => {
    // An invitation's SSO after another tab signed in, for one.
    expect(oauthSessionDecision(active, "github", undefined)).toBe("refuse");
    expect(
      oauthSessionDecision(active, "github", connectIntent("u-2", "github")),
    ).toBe("refuse");
  });

  it("refuses an intent left over for another provider", () => {
    expect(oauthSessionDecision(active, "google", intent)).toBe("refuse");
  });

  it("refuses a deactivated account's session", () => {
    expect(
      oauthSessionDecision(
        { id: "u-1", deactivatedAt: new Date() },
        "github",
        intent,
      ),
    ).toBe("refuse");
  });
});

describe("trustNewOAuthEmail (BARY-329)", () => {
  const email = "ada@example.com";

  it("trusts an address the provider confirmed", () => {
    expect(
      trustNewOAuthEmail(
        { email: "Ada@Example.com", email_verified: true },
        "google",
        email,
        false,
      ),
    ).toBe(true);
  });

  it("doesn't trust an address without a confirmation", () => {
    expect(trustNewOAuthEmail({ email }, "github", email, false)).toBe(false);
    expect(
      trustNewOAuthEmail(
        { email, email_verified: false },
        "google",
        email,
        false,
      ),
    ).toBe(false);
  });

  it("doesn't trust a confirmation of another address", () => {
    expect(
      trustNewOAuthEmail(
        { email: "eve@example.com", email_verified: true },
        "google",
        email,
        false,
      ),
    ).toBe(false);
  });

  it("trusts the company OIDC when the operator vouches for it, unless it denies", () => {
    expect(trustNewOAuthEmail({ email }, "oidc", email, true)).toBe(true);
    expect(trustNewOAuthEmail({ email }, "oidc", email, false)).toBe(false);
    expect(
      trustNewOAuthEmail({ email, email_verified: false }, "oidc", email, true),
    ).toBe(false);
    // Only the company OIDC, not any provider.
    expect(trustNewOAuthEmail({ email }, "github", email, true)).toBe(false);
  });
});
