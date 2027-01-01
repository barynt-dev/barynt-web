import { beforeEach, describe, expect, it, mock } from "bun:test";

const findUnique = mock();
const updateMany = mock();

mock.module("@/lib/db", () => ({
  db: { user: { findUnique, updateMany } },
}));

const { resolveMagicLinkClaim } = await import("@/lib/magic-link-claim");

const EMAIL = "victim@example.com";

function holder(overrides: Record<string, unknown> = {}) {
  return {
    id: "attacker",
    emailSelfAdded: true,
    emailVerified: null,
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
