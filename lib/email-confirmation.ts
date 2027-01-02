import "server-only";
import { createHash, randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { consumeMagicCode } from "@/lib/magic-code";

/**
 * Confirming the account's own, not yet proven address (BARY-351).
 *
 * Until 1.1.7's review this sent an ordinary magic link: opened in the
 * signed-in browser it confirmed the address, opened anywhere else (the
 * installed iOS app's link landing in Safari, a mail app's own browser, a
 * link scanner) it counted as the mailbox owner's claim and took the address
 * off the account (`lib/magic-link-claim.ts`). So the confirmation is a
 * process of its own now, bound to the account, the address and its purpose:
 *
 * - a code, stored under `confirm-email:<userId>` in `VerificationToken`
 *   (the magic codes' table, lock and attempt counter — `consumeMagicCode`),
 *   hashed together with the address, so it only ever confirms the address
 *   it was sent to;
 * - redeemed only by the signed-in account itself (`confirmEmail` in
 *   `features/account/actions.ts`), typed in or carried by the mail's link
 *   into the security page — a GET of that link changes nothing;
 * - the update itself only lands while the account still holds that
 *   address, unconfirmed (`markEmailConfirmed`).
 *
 * Nothing here ever removes an address.
 */

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 8;
export const CONFIRM_CODE_TTL_MINUTES = 60;

export function confirmIdentifier(userId: string): string {
  return `confirm-email:${userId}`;
}

export function generateConfirmCode(): string {
  let code = "";
  for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** What is typed in, as stored: case and spaces don't matter. */
export function normalizeConfirmCode(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

export function hashConfirmCode(code: string, email: string): string {
  return createHash("sha256")
    .update(
      `${normalizeConfirmCode(code)}:${email.trim().toLowerCase()}:${process.env.AUTH_SECRET ?? ""}`,
    )
    .digest("hex");
}

/** A new code for the account's address, replacing any earlier one. */
export async function issueConfirmCode(
  userId: string,
  email: string,
): Promise<string> {
  const code = generateConfirmCode();
  const identifier = confirmIdentifier(userId);
  await db.$transaction([
    db.verificationToken.deleteMany({ where: { identifier } }),
    db.verificationToken.create({
      data: {
        identifier,
        token: hashConfirmCode(code, email),
        expires: new Date(Date.now() + CONFIRM_CODE_TTL_MINUTES * 60_000),
      },
    }),
  ]);
  return code;
}

/**
 * Redeems a code for the account's current address: `true` once, for the
 * right code within its time; wrong codes count towards the same five
 * attempts as a magic code.
 */
export async function redeemConfirmCode(
  userId: string,
  email: string,
  code: string,
): Promise<boolean> {
  if (!normalizeConfirmCode(code)) return false;
  const row = await consumeMagicCode(
    confirmIdentifier(userId),
    hashConfirmCode(code, email),
  );
  return row !== null;
}

/**
 * Marks the address confirmed — only while the account still holds exactly
 * this address and it is still unconfirmed, so a release and a new address
 * in between can't be confirmed by a code meant for the old one.
 */
export async function markEmailConfirmed(
  userId: string,
  email: string,
): Promise<boolean> {
  const { count } = await db.user.updateMany({
    where: { id: userId, email, emailVerified: null },
    data: { emailVerified: new Date() },
  });
  return count > 0;
}
