import { describe, expect, it } from "bun:test";
import { hasUnprovenEmail } from "@/lib/email-trust";

const base = {
  emailSelfAdded: false,
  emailVerified: null,
  emailLegacyUnproven: false,
};

describe("hasUnprovenEmail (BARY-248, BARY-351)", () => {
  it("is true for a self-added address that was never confirmed", () => {
    expect(hasUnprovenEmail({ ...base, emailSelfAdded: true })).toBe(true);
  });

  it("is true for a legacy provider address nothing confirmed", () => {
    expect(hasUnprovenEmail({ ...base, emailLegacyUnproven: true })).toBe(true);
  });

  it("trusts a confirmed address, self-added or legacy", () => {
    const emailVerified = new Date();
    expect(
      hasUnprovenEmail({ ...base, emailSelfAdded: true, emailVerified }),
    ).toBe(false);
    expect(
      hasUnprovenEmail({ ...base, emailLegacyUnproven: true, emailVerified }),
    ).toBe(false);
  });

  it("trusts an address the account came with (OAuth, invitation)", () => {
    expect(hasUnprovenEmail(base)).toBe(false);
  });
});
