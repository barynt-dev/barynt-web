import { describe, expect, it } from "bun:test";
import { hasUnprovenEmail } from "@/lib/email-trust";

describe("hasUnprovenEmail (BARY-248)", () => {
  it("is true only for a self-added address that was never confirmed", () => {
    expect(
      hasUnprovenEmail({ emailSelfAdded: true, emailVerified: null }),
    ).toBe(true);
  });

  it("trusts a confirmed address, even a self-added one", () => {
    expect(
      hasUnprovenEmail({ emailSelfAdded: true, emailVerified: new Date() }),
    ).toBe(false);
  });

  it("trusts an address the account came with (OAuth, invitation)", () => {
    expect(
      hasUnprovenEmail({ emailSelfAdded: false, emailVerified: null }),
    ).toBe(false);
  });
});
