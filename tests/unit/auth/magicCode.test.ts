import { beforeEach, describe, expect, it, mock } from "bun:test";

// The transaction hands its callback the same fake client: what matters is
// which rows get written, not Postgres' locking.
const txDeleteMany = mock(async () => ({ count: 0 }));
const txCreate = mock(async ({ data }: { data: unknown }) => data);
const txFindUser = mock();
const sweep = mock(async () => ({ count: 0 }));
const tx = {
  $executeRaw: mock(async () => 0),
  verificationToken: { deleteMany: txDeleteMany, create: txCreate },
  user: { findUnique: txFindUser },
};
mock.module("@/lib/db", () => ({
  db: {
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    verificationToken: { deleteMany: sweep },
  },
}));

const { replaceMagicCode } = await import("@/lib/magic-code");

const data = {
  identifier: "person@example.com",
  token: "hashed",
  expires: new Date(Date.now() + 15 * 60_000),
};

beforeEach(() => {
  for (const m of [txDeleteMany, txCreate, txFindUser, sweep]) m.mockClear();
  txFindUser.mockReset();
});

describe("replaceMagicCode (BARY-339)", () => {
  it("replaces the address's code while registration is open", async () => {
    await replaceMagicCode(data, { registrationOpen: true });
    expect(txDeleteMany).toHaveBeenCalledWith({
      where: { identifier: "person@example.com" },
    });
    expect(txCreate).toHaveBeenCalledWith({ data });
    expect(txFindUser).not.toHaveBeenCalled();
  });

  it("stores the code of an existing account with registration closed", async () => {
    txFindUser.mockResolvedValue({ id: "u1" });
    await replaceMagicCode(data, { registrationOpen: false });
    expect(txCreate).toHaveBeenCalledWith({ data });
  });

  it("stores nothing for an address without an account, yet answers the same", async () => {
    txFindUser.mockResolvedValue(null);
    const result = await replaceMagicCode(data, { registrationOpen: false });
    expect(result).toEqual(data);
    expect(txCreate).not.toHaveBeenCalled();
    // An earlier row for that address goes as well.
    expect(txDeleteMany).toHaveBeenCalledWith({
      where: { identifier: "person@example.com" },
    });
  });

  it("sweeps expired codes outside the lock, and a failed sweep changes nothing", async () => {
    sweep.mockImplementationOnce(async () => {
      throw new Error("db down");
    });
    const result = await replaceMagicCode(data, { registrationOpen: true });
    expect(result).toEqual(data);
    expect(sweep).toHaveBeenCalledTimes(1);
    const [arg] = sweep.mock.calls[0] as unknown as [
      { where: { expires: { lt: Date } } },
    ];
    expect(arg.where.expires.lt).toBeInstanceOf(Date);
  });
});
