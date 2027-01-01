import { db } from "@/lib/db";
import { EMAIL_TRUST_SELECT, hasUnprovenEmail } from "@/lib/email-trust";

/**
 * What a clicked magic link does with an address that isn't proven to
 * belong to the account holding it (BARY-330).
 *
 * Auth.js signs a magic link in to whichever account has the address and
 * marks it confirmed (`handleLoginOrRegister`). For an address someone typed
 * into their own account (`addEmail`) or got from a provider that didn't
 * verify it, that hands the mailbox owner's sign-in to whoever claimed the
 * address first — and everything they do there stays visible to the
 * claimant, who keeps their own way in (pre-account takeover).
 *
 * - `confirm`: the browser is signed in to the holding account, so the
 *   person confirming is its owner. The sign-in goes on and Auth.js sets
 *   `emailVerified`.
 * - `released`: anyone else. The click proves the mailbox, the claim proves
 *   nothing, so the address is taken off the holding account. Auth.js then
 *   sees an unknown address: a new account if registration allows it, a
 *   refusal otherwise — never the claimant's account.
 * - `none`: the address is unknown or proven; nothing to decide.
 */
export type MagicLinkClaim =
  | { kind: "none" }
  | { kind: "confirm"; userId: string }
  | { kind: "released"; userId: string };

export async function resolveMagicLinkClaim(
  email: string,
  sessionUserId: string | null | undefined,
): Promise<MagicLinkClaim> {
  const holder = await db.user.findUnique({
    where: { email },
    select: { id: true, ...EMAIL_TRUST_SELECT },
  });
  if (!holder || !hasUnprovenEmail(holder)) return { kind: "none" };
  if (sessionUserId && sessionUserId === holder.id)
    return { kind: "confirm", userId: holder.id };

  // Only while the claim is still unproven: a confirmation that landed in
  // the meantime wins, and then this is an ordinary sign-in again.
  const { count } = await db.user.updateMany({
    where: {
      id: holder.id,
      email,
      emailSelfAdded: true,
      emailVerified: null,
    },
    data: { email: null, emailSelfAdded: false },
  });
  return count > 0 ? { kind: "released", userId: holder.id } : { kind: "none" };
}
