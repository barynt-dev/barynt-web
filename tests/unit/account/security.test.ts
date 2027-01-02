import { beforeEach, describe, expect, it, mock } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockUserFindUnique = mock();
const mockUserUpdate = mock();
const mockUserUpdateMany = mock();
const mockAccountDeleteMany = mock();
const mockAuthenticatorDelete = mock();

mock.module("@/lib/db", () => ({
  db: {
    user: {
      findUnique: mockUserFindUnique,
      update: mockUserUpdate,
      updateMany: mockUserUpdateMany,
    },
    account: { deleteMany: mockAccountDeleteMany },
    authenticator: { delete: mockAuthenticatorDelete },
  },
}));

const mockGetSession = mock();
mock.module("@/lib/session", () => ({ getSession: mockGetSession }));
mock.module("@/auth", () => ({ unstable_update: mock() }));
mock.module("next/cache", () => ({ revalidatePath: mock() }));
const mockIssueCode = mock();
const mockRedeemCode = mock();
const mockMarkConfirmed = mock();
mock.module("@/lib/email-confirmation", () => ({
  CONFIRM_CODE_TTL_MINUTES: 60,
  issueConfirmCode: mockIssueCode,
  redeemConfirmCode: mockRedeemCode,
  markEmailConfirmed: mockMarkConfirmed,
}));
const mockAllow = mock();
mock.module("@/lib/api/rateLimit", () => ({ allowAuthRequest: mockAllow }));
const mockSendMail = mock();
const mockTemplate = mock((_input: Record<string, unknown>) => ({
  subject: "s",
  html: "h",
  text: "t",
}));
mock.module("@/lib/mail", () => ({
  sendMail: mockSendMail,
  emailVerificationEmail: mockTemplate,
}));
const mockMailConfig = mock();
mock.module("@/lib/mail/config", () => ({ mailConfig: mockMailConfig }));
mock.module("@/lib/mail/overrides", () => ({
  getMailTemplateOverride: mock(async () => null),
}));
const mockAudit = mock();
mock.module("@/lib/audit", () => ({ recordAudit: mockAudit }));
mock.module("@/lib/app-url", () => ({
  appBaseUrl: () => "https://barynt.example",
}));

import {
  addEmail,
  confirmEmail,
  disconnectAccount,
  removePasskey,
  sendEmailConfirmation,
} from "@/features/account/actions";

const ME = "u-me";

function reset() {
  for (const m of [
    mockUserFindUnique,
    mockUserUpdate,
    mockUserUpdateMany,
    mockAccountDeleteMany,
    mockAuthenticatorDelete,
    mockGetSession,
    mockIssueCode,
    mockRedeemCode,
    mockMarkConfirmed,
    mockAllow,
    mockSendMail,
    mockTemplate,
    mockMailConfig,
    mockAudit,
  ]) {
    m.mockReset();
  }
  mockGetSession.mockResolvedValue({ userId: ME });
  mockAccountDeleteMany.mockResolvedValue({ count: 1 });
  mockAuthenticatorDelete.mockResolvedValue({ credentialID: "cred-1" });
  mockMailConfig.mockReturnValue({ host: "smtp" });
  mockAllow.mockResolvedValue(true);
  mockIssueCode.mockResolvedValue("ABCD2345");
  mockSendMail.mockResolvedValue(undefined);
  mockTemplate.mockReturnValue({ subject: "s", html: "h", text: "t" });
}

describe("disconnectAccount()", () => {
  beforeEach(reset);

  it("rejects when nobody is logged in", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await disconnectAccount("github")).toEqual({
      error: "You must be logged in.",
    });
    expect(mockAccountDeleteMany).not.toHaveBeenCalled();
  });

  it("rejects something that isn't connected at all", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [{ provider: "google" }],
      authenticators: [{ credentialID: "cred-1" }],
    });
    expect(await disconnectAccount("github")).toEqual({
      error: "This account is not connected.",
    });
    expect(mockAccountDeleteMany).not.toHaveBeenCalled();
  });

  // The UI hides the button — but a server function is still an address
  // like any other.
  it("doesn't allow disconnecting the last way in", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [{ provider: "github" }],
      authenticators: [],
    });
    expect(await disconnectAccount("github")).toHaveProperty("error");
    expect(mockAccountDeleteMany).not.toHaveBeenCalled();
  });

  it("disconnects as long as a passkey remains", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [{ provider: "github" }],
      authenticators: [{ credentialID: "cred-1" }],
    });
    expect(await disconnectAccount("github")).toEqual({ ok: true });
    expect(mockAccountDeleteMany).toHaveBeenCalledWith({
      where: { userId: ME, provider: "github" },
    });
  });

  it("disconnects as long as another provider remains", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [{ provider: "github" }, { provider: "google" }],
      authenticators: [],
    });
    expect(await disconnectAccount("github")).toEqual({ ok: true });
    expect(mockAccountDeleteMany).toHaveBeenCalled();
  });
});

describe("removePasskey()", () => {
  beforeEach(reset);

  it("rejects when nobody is logged in", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await removePasskey("cred-1")).toEqual({
      error: "You must be logged in.",
    });
    expect(mockAuthenticatorDelete).not.toHaveBeenCalled();
  });

  it("rejects a passkey belonging to someone else", async () => {
    mockUserFindUnique.mockResolvedValue({
      emailLegacyUnproven: false,
      authenticators: [{ credentialID: "cred-2" }],
    });
    expect(await removePasskey("cred-1")).toEqual({
      error: "This passkey is not on your account.",
    });
    expect(mockAuthenticatorDelete).not.toHaveBeenCalled();
  });

  // No connected provider, only this one passkey — without it no one
  // could get in anymore.
  it("doesn't allow removing the last way in", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [],
      authenticators: [{ credentialID: "cred-1" }],
    });
    expect(await removePasskey("cred-1")).toHaveProperty("error");
    expect(mockAuthenticatorDelete).not.toHaveBeenCalled();
  });

  it("removes it as long as another passkey remains", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [],
      authenticators: [{ credentialID: "cred-1" }, { credentialID: "cred-2" }],
    });
    expect(await removePasskey("cred-1")).toEqual({ ok: true });
    expect(mockAuthenticatorDelete).toHaveBeenCalledWith({
      where: { credentialID: "cred-1" },
    });
  });

  it("removes it as long as a connected provider remains", async () => {
    mockUserFindUnique.mockResolvedValue({
      accounts: [{ provider: "github" }],
      authenticators: [{ credentialID: "cred-1" }],
    });
    expect(await removePasskey("cred-1")).toEqual({ ok: true });
    expect(mockAuthenticatorDelete).toHaveBeenCalled();
  });
});

describe("addEmail() (BARY-248)", () => {
  beforeEach(reset);

  it("marks the address as added by the person, not yet proven", async () => {
    mockUserFindUnique
      .mockResolvedValueOnce({ email: null }) // own account
      .mockResolvedValueOnce(null); // address not taken
    mockUserUpdateMany.mockResolvedValue({ count: 1 });

    expect(await addEmail(" Ada@Example.com ")).toEqual({ ok: true });
    expect(mockUserUpdateMany).toHaveBeenCalledWith({
      where: { id: ME, email: null },
      data: {
        email: "ada@example.com",
        emailVerified: null,
        emailSelfAdded: true,
      },
    });
  });

  // Two adds at once: the second must not replace the first (BARY-330).
  it("refuses when an address landed in the meantime", async () => {
    mockUserFindUnique
      .mockResolvedValueOnce({ email: null })
      .mockResolvedValueOnce(null);
    mockUserUpdateMany.mockResolvedValue({ count: 0 });

    expect(await addEmail("ada@example.com")).toHaveProperty("error");
  });
});

const UNPROVEN = {
  email: "me@example.com",
  firstName: "Me",
  emailSelfAdded: true,
  emailVerified: null,
  emailLegacyUnproven: false,
};

describe("sendEmailConfirmation() (BARY-351)", () => {
  beforeEach(reset);

  it("mails a code and a link that fills it in on the security page", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);

    const result = await sendEmailConfirmation("/ws/account/security");

    expect(result).toEqual({ ok: true });
    expect(mockIssueCode).toHaveBeenCalledWith(ME, "me@example.com");
    expect(mockTemplate.mock.calls[0][0]).toMatchObject({
      to: "me@example.com",
      code: "ABCD2345",
      verifyUrl: "https://barynt.example/ws/account/security?confirm=ABCD2345",
    });
    expect(mockSendMail.mock.calls[0][1]).toEqual({ strict: true });
  });

  it("refuses an address that is already proven", async () => {
    mockUserFindUnique.mockResolvedValue({
      ...UNPROVEN,
      emailVerified: new Date(),
    });
    expect(await sendEmailConfirmation("/ws/account/security")).toHaveProperty(
      "error",
    );
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("only links back to a local security page", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    for (const path of [
      "https://evil.example/ws/account/security",
      "//evil.example/account/security",
      "/ws/account/connections",
    ])
      expect(await sendEmailConfirmation(path)).toHaveProperty("error");
    expect(mockSendMail).not.toHaveBeenCalled();
    expect(await sendEmailConfirmation("/de/ws/account/security")).toEqual({
      ok: true,
    });
  });

  it("says so without SMTP instead of pretending", async () => {
    mockMailConfig.mockReturnValue(null);
    const result = await sendEmailConfirmation("/ws/account/security");
    expect(result).toHaveProperty("error");
    expect(mockIssueCode).not.toHaveBeenCalled();
  });

  it("reports the rate limit to the signed-in owner", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    mockAllow.mockResolvedValue(false);
    const result = await sendEmailConfirmation("/ws/account/security");
    expect(result).toEqual({
      error: "Too many requests. Please wait a minute and try again.",
    });
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("reports a failed send (and logs it)", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    mockSendMail.mockRejectedValue(new Error("SMTP down"));
    const error = console.error;
    console.error = mock();
    try {
      expect(
        await sendEmailConfirmation("/ws/account/security"),
      ).toHaveProperty("error");
      expect(console.error).toHaveBeenCalled();
    } finally {
      console.error = error;
    }
  });

  it("rejects when nobody is logged in", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await sendEmailConfirmation("/x")).toHaveProperty("error");
  });
});

describe("confirmEmail() (BARY-351)", () => {
  beforeEach(reset);

  it("confirms the account's current address with its code", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    mockRedeemCode.mockResolvedValue(true);
    mockMarkConfirmed.mockResolvedValue(true);

    expect(await confirmEmail("abcd2345")).toEqual({ ok: true });
    expect(mockRedeemCode).toHaveBeenCalledWith(
      ME,
      "me@example.com",
      "abcd2345",
    );
    expect(mockMarkConfirmed).toHaveBeenCalledWith(ME, "me@example.com");
    expect(mockAudit.mock.calls[0][0]).toMatchObject({
      action: "auth.email.confirmed",
      actorId: ME,
    });
  });

  it("confirms a legacy provider address too", async () => {
    mockUserFindUnique.mockResolvedValue({
      ...UNPROVEN,
      emailSelfAdded: false,
      emailLegacyUnproven: true,
    });
    mockRedeemCode.mockResolvedValue(true);
    mockMarkConfirmed.mockResolvedValue(true);
    expect(await confirmEmail("ABCD2345")).toEqual({ ok: true });
  });

  it("refuses a wrong or expired code", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    mockRedeemCode.mockResolvedValue(false);
    expect(await confirmEmail("WRONG")).toHaveProperty("error");
    expect(mockMarkConfirmed).not.toHaveBeenCalled();
  });

  it("refuses when the address changed in between", async () => {
    mockUserFindUnique.mockResolvedValue(UNPROVEN);
    mockRedeemCode.mockResolvedValue(true);
    mockMarkConfirmed.mockResolvedValue(false);
    expect(await confirmEmail("ABCD2345")).toHaveProperty("error");
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("rejects when nobody is logged in", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await confirmEmail("ABCD2345")).toHaveProperty("error");
    expect(mockRedeemCode).not.toHaveBeenCalled();
  });
});
