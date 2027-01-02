import { beforeEach, describe, expect, it, mock } from "bun:test";

const findUnique = mock();
const updateMany = mock();

mock.module("@/lib/db", () => ({
  db: { user: { findUnique, updateMany } },
}));

const {
  resolveMagicLinkClaim,
  mayConfirmEmail,
  unprovenKind,
  rememberRedeemedAddress,
  takeRedeemedAddress,
} = await import("@/lib/magic-link-claim");

const EMAIL = "victim@example.com";

function holder(overrides: Record<string, unknown> = {}) {
  return {
    id: "attacker",
    emailSelfAdded: true,
    emailVerified: null,
    emailLegacyUnproven: false,
    ...overrides,
  };
}

beforeEach(() => {
  findUnique.mockReset();
  updateMany.mockReset();
  updateMany.mockResolvedValue({ count: 1 });
});

describe("resolveMagicLinkClaim (BARY-330)", () => {
  it("leaves an unknown address to Auth.js", async () => {
    findUnique.mockResolvedValue(null);
    expect(await resolveMagicLinkClaim(EMAIL, null)).toEqual({ kind: "none" });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("leaves a proven address alone (ordinary sign-in)", async () => {
    findUnique.mockResolvedValue(holder({ emailVerified: new Date() }));
    expect(await resolveMagicLinkClaim(EMAIL, null)).toEqual({ kind: "none" });
    findUnique.mockResolvedValue(holder({ emailSelfAdded: false }));
    expect(await resolveMagicLinkClaim(EMAIL, null)).toEqual({ kind: "none" });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("takes a self-added address off its account when someone else opens the link", async () => {
    findUnique.mockResolvedValue(holder());
    const claim = await resolveMagicLinkClaim(EMAIL, null);
    expect(claim).toEqual({ kind: "released", userId: "attacker" });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: "attacker",
        email: EMAIL,
        emailSelfAdded: true,
        emailVerified: null,
      },
      data: { email: null, emailSelfAdded: false },
    });
  });

  it("also when the browser is signed in to a different account", async () => {
    findUnique.mockResolvedValue(holder());
    expect(await resolveMagicLinkClaim(EMAIL, "someone-else")).toEqual({
      kind: "released",
      userId: "attacker",
    });
  });

  it("lets the signed-in owner confirm their own address", async () => {
    findUnique.mockResolvedValue(holder({ id: "owner" }));
    expect(await resolveMagicLinkClaim(EMAIL, "owner")).toEqual({
      kind: "confirm",
      userId: "owner",
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("does nothing if the address was confirmed in the meantime", async () => {
    findUnique.mockResolvedValue(holder());
    updateMany.mockResolvedValue({ count: 0 });
    expect(await resolveMagicLinkClaim(EMAIL, null)).toEqual({ kind: "none" });
  });
});

describe("legacy provider accounts (BARY-330)", () => {
  const legacy = () =>
    holder({ id: "oauth", emailSelfAdded: false, emailLegacyUnproven: true });

  it("counts a marked, unconfirmed provider address as unproven", () => {
    expect(unprovenKind(legacy())).toBe("provider");
    expect(unprovenKind({ ...legacy(), emailVerified: new Date() })).toBeNull();
    expect(
      unprovenKind({ ...legacy(), emailLegacyUnproven: false }),
    ).toBeNull();
    expect(unprovenKind(holder())).toBe("self-added");
  });

  it("refuses a magic link from anyone else, without taking the address", async () => {
    findUnique.mockResolvedValue(legacy());
    expect(await resolveMagicLinkClaim(EMAIL, null)).toEqual({
      kind: "refused",
      userId: "oauth",
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("lets its signed-in owner confirm it", async () => {
    findUnique.mockResolvedValue(legacy());
    expect(await resolveMagicLinkClaim(EMAIL, "oauth")).toEqual({
      kind: "confirm",
      userId: "oauth",
    });
  });
});

describe("mayConfirmEmail (BARY-330)", () => {
  it("lets the signed-in owner confirm", async () => {
    expect(await mayConfirmEmail("u1", "u1")).toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("refuses anyone else on an unproven address claimed in the meantime", async () => {
    findUnique.mockResolvedValue(holder({ id: "u2" }));
    expect(await mayConfirmEmail("u2", null)).toBe(false);
    expect(await mayConfirmEmail("u2", "u1")).toBe(false);
  });

  it("allows an ordinary proven address", async () => {
    findUnique.mockResolvedValue(holder({ emailVerified: new Date() }));
    expect(await mayConfirmEmail("u2", null)).toBe(true);
  });
});

describe("redeemed addresses (BARY-351)", () => {
  it("lets the confirmation through once, for the redeemed address only", () => {
    rememberRedeemedAddress("Me@Example.com", 1000);
    expect(takeRedeemedAddress("other@example.com", 1000)).toBe(false);
    expect(takeRedeemedAddress("me@example.com", 1000)).toBe(true);
    expect(takeRedeemedAddress("me@example.com", 1000)).toBe(false);
  });

  it("forgets an address after two minutes", () => {
    rememberRedeemedAddress("late@example.com", 0);
    expect(takeRedeemedAddress("late@example.com", 3 * 60_000)).toBe(false);
  });
});
