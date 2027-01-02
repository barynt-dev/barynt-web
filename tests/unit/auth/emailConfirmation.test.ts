import { beforeEach, describe, expect, it, mock } from "bun:test";

const updateMany = mock();
const deleteMany = mock();
const create = mock();
const transaction = mock();

mock.module("@/lib/db", () => ({
  db: {
    user: { updateMany },
    verificationToken: { deleteMany, create },
    $transaction: transaction,
  },
}));

const {
  confirmIdentifier,
  generateConfirmCode,
  hashConfirmCode,
  issueConfirmCode,
  markEmailConfirmed,
  normalizeConfirmCode,
} = await import("@/lib/email-confirmation");

beforeEach(() => {
  for (const m of [updateMany, deleteMany, create, transaction]) m.mockReset();
  transaction.mockResolvedValue([]);
  deleteMany.mockReturnValue("delete");
  create.mockReturnValue("create");
});

describe("confirmation codes (BARY-351)", () => {
  it("are 8 unambiguous characters", () => {
    const code = generateConfirmCode();
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/);
  });

  it("ignore case, spaces and dashes when typed in", () => {
    expect(normalizeConfirmCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(hashConfirmCode("abcd 2345", "me@example.com")).toBe(
      hashConfirmCode("ABCD2345", "ME@example.com "),
    );
  });

  it("are bound to the address they were sent to", () => {
    expect(hashConfirmCode("ABCD2345", "me@example.com")).not.toBe(
      hashConfirmCode("ABCD2345", "other@example.com"),
    );
  });

  it("replace an earlier code of the account, stored hashed", async () => {
    const code = await issueConfirmCode("u1", "me@example.com");
    expect(deleteMany).toHaveBeenCalledWith({
      where: { identifier: confirmIdentifier("u1") },
    });
    const data = create.mock.calls[0][0].data;
    expect(data.identifier).toBe("confirm-email:u1");
    expect(data.token).toBe(hashConfirmCode(code, "me@example.com"));
    expect(data.token).not.toContain(code);
    expect(data.expires.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("markEmailConfirmed (BARY-351)", () => {
  it("only confirms while the account still holds that address unconfirmed", async () => {
    updateMany.mockResolvedValue({ count: 1 });
    expect(await markEmailConfirmed("u1", "me@example.com")).toBe(true);
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: "u1",
      email: "me@example.com",
      emailVerified: null,
    });
  });

  it("reports an address that changed in between", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    expect(await markEmailConfirmed("u1", "me@example.com")).toBe(false);
  });
});
