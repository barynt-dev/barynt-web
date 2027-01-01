import { beforeEach, describe, expect, it, mock } from "bun:test";

const findUnique = mock();
mock.module("@/lib/db", () => ({ db: { user: { findUnique } } }));

const { signInMailFor } = await import("@/lib/sign-in-mail");

const input = {
  to: "person@example.com",
  url: "https://barynt.example/api/auth/callback/nodemailer?token=ABCD2345",
  code: "ABCD2345",
  expiresInMinutes: 15,
};

beforeEach(() => findUnique.mockReset());

describe("signInMailFor (BARY-339)", () => {
  it("sends the magic link while registration is open, without a lookup", async () => {
    const mail = await signInMailFor(input, true);
    expect(mail.subject).toBe("Your sign-in link for Barynt");
    expect(mail.text).toContain(input.url);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("sends the magic link to an existing account with registration closed", async () => {
    findUnique.mockResolvedValue({ id: "u1" });
    const mail = await signInMailFor(input, false);
    expect(mail.subject).toBe("Your sign-in link for Barynt");
    expect(findUnique).toHaveBeenCalledWith({
      where: { email: "person@example.com" },
      select: { id: true },
    });
  });

  it("sends an unknown address a notice without any link or code", async () => {
    findUnique.mockResolvedValue(null);
    const mail = await signInMailFor(input, false);
    expect(mail.subject).toBe("No Barynt account for this address");
    expect(mail.html).not.toContain(input.code);
    expect(mail.text).not.toContain(input.code);
    expect(mail.html).not.toContain("token=");
  });
});
