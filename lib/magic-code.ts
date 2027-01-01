import "server-only";
import type { VerificationToken } from "next-auth/adapters";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";

// Serialize sends and attempts for the address, including the first send
// where there is no row to lock yet. CLI links have separate identifiers.
function withAddressLock<T>(
  identifier: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${identifier}))`;
      return fn(tx);
    },
    { isolationLevel: "ReadCommitted" },
  );
}

export function replaceMagicCode(data: VerificationToken) {
  return withAddressLock(data.identifier, async (tx) => {
    await tx.verificationToken.deleteMany({
      where: { identifier: data.identifier },
    });
    // Expired codes of any address go too: nothing redeems them, and an
    // address that never came back would otherwise stay forever (BARY-339).
    await tx.verificationToken.deleteMany({
      where: { expires: { lt: new Date() } },
    });
    return tx.verificationToken.create({ data });
  });
}

export function consumeMagicCode(identifier: string, token: string) {
  return withAddressLock(identifier, async (tx) => {
    const row = await tx.verificationToken.findUnique({
      where: { identifier_token: { identifier, token } },
    });
    if (row) {
      await tx.verificationToken.deleteMany({ where: { identifier } });
      return row.expires.getTime() > Date.now() ? row : null;
    }
    await tx.verificationToken.updateMany({
      where: { identifier },
      data: { attempts: { increment: 1 } },
    });
    await tx.verificationToken.deleteMany({
      where: {
        identifier,
        OR: [{ attempts: { gte: 5 } }, { expires: { lte: new Date() } }],
      },
    });
    return null;
  });
}
