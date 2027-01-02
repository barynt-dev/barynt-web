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

/**
 * Stores a new magic code for the address, replacing any earlier one.
 *
 * With registration closed, an address no account has gets no row (BARY-339):
 * its mail is the no-account notice (`lib/sign-in-mail.ts`), nothing could
 * redeem the code, and the table shouldn't collect such addresses. Decided
 * under the address lock, so a sign-in racing an account's creation can't
 * lose a real code. Auth.js only needs the token back, stored or not.
 */
export async function replaceMagicCode(
  data: VerificationToken,
  { registrationOpen }: { registrationOpen: boolean },
) {
  const stored = await withAddressLock(data.identifier, async (tx) => {
    await tx.verificationToken.deleteMany({
      where: { identifier: data.identifier },
    });
    if (!registrationOpen) {
      const holder = await tx.user.findUnique({
        where: { email: data.identifier },
        select: { id: true },
      });
      if (!holder) return data;
    }
    return tx.verificationToken.create({ data });
  });
  // Expired codes of any address go too, or an address that never came back
  // would stay forever. Outside the lock and not awaited: no lock order to
  // deadlock on, no delay, and a failure here changes nothing for this send.
  // A failure is logged (BARY-353): sign-ins go on, but a sweep that keeps
  // failing lets the table grow, and the operator should hear of it.
  db.verificationToken
    .deleteMany({ where: { expires: { lt: new Date() } } })
    .catch((error: unknown) => {
      console.warn(
        "[auth] sweeping expired magic codes failed:",
        error instanceof Error ? error.message : error,
      );
    });
  return stored;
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
