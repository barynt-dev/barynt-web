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
const mockSendMagicLink = mock();
mock.module("@/features/auth/actions", () => ({
  sendMagicLink: mockSendMagicLink,
}));

import {
  addEmail,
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
    mockSendMagicLink,
  ]) {
    m.mockReset();
  }
  mockGetSession.mockResolvedValue({ userId: ME });
  mockAccountDeleteMany.mockResolvedValue({ count: 1 });
  mockAuthenticatorDelete.mockResolvedValue({ credentialID: "cred-1" });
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

describe("sendEmailConfirmation() (BARY-330)", () => {
  beforeEach(reset);

  it("sends a magic link back to the security page for an unproven address", async () => {
    mockUserFindUnique.mockResolvedValue({
      email: "me@example.com",
      emailSelfAdded: true,
      emailVerified: null,
      emailLegacyUnproven: false,
    });
    mockSendMagicLink.mockResolvedValue({ ok: true });

    const result = await sendEmailConfirmation("/ws/account/security");

    expect(result).toEqual({ ok: true });
    expect(mockSendMagicLink).toHaveBeenCalledWith(
      "me@example.com",
      "/ws/account/security",
    );
  });

  it("refuses an address that is already proven", async () => {
    mockUserFindUnique.mockResolvedValue({
      email: "me@example.com",
      emailSelfAdded: true,
      emailVerified: new Date(),
      emailLegacyUnproven: false,
    });

    const result = await sendEmailConfirmation("/ws/account/security");

    expect(result).toHaveProperty("error");
    expect(mockSendMagicLink).not.toHaveBeenCalled();
  });

  it("passes on a failed send", async () => {
    mockUserFindUnique.mockResolvedValue({
      email: "me@example.com",
      emailSelfAdded: false,
      emailVerified: null,
      emailLegacyUnproven: true,
    });
    mockSendMagicLink.mockResolvedValue({ error: "Sending failed." });

    expect(await sendEmailConfirmation("/ws/account/security")).toEqual({
      error: "Sending failed.",
    });
  });

  it("rejects when nobody is logged in", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await sendEmailConfirmation("/x")).toHaveProperty("error");
  });
});
