import { db } from "@/lib/db";
import { EMAIL_TRUST_SELECT, type EmailTrustFields } from "@/lib/email-trust";

/**
 * What a clicked magic link does with an address that isn't proven to
 * belong to the account holding it (BARY-330).
 *
 * Auth.js signs a magic link in to whichever account has the address and
 * marks it confirmed (`handleLoginOrRegister`). For an address the account
 * only claimed, that hands the mailbox owner's sign-in to the claimant, who
 * keeps their own way in and sees everything done there (pre-account
 * takeover). Two kinds of claim:
 *
 * - **self-added** (`emailSelfAdded`): typed in with `addEmail`, or taken
 *   from a provider login that didn't verify it (since BARY-329).
 * - **provider, legacy** (`emailLegacyUnproven`): before BARY-329 every
 *   provider login created its account with the provider's address as is,
 *   verified or not, and `emailSelfAdded: false`. The BARY-330 migration
 *   marks those nothing ever confirmed — a flag of its own, because the
 *   provider logins themselves can be disconnected. Later provider logins
 *   set `emailSelfAdded` (unverified) or `emailVerified` (verified).
 *
 * The answer:
 *
 * - `confirm`: the browser is signed in to the holding account, so the
 *   person clicking is its owner. Auth.js sets `emailVerified`.
 * - `released` (self-added, anyone else): the click proves the mailbox, the
 *   claim proves nothing, so the address comes off the holding account.
 *   Auth.js then sees an unknown address: a new account if registration
 *   allows it, a refusal otherwise — never the claimant's account.
 * - `refused` (provider, legacy, anyone else): most of these are real
 *   owners whose provider did verify the address; taking it away would
 *   strand them. The sign-in is refused instead: no shared account, and the
 *   owner signs in with their provider (or confirms from a signed-in
 *   browser) as before.
 * - `none`: unknown or proven; an ordinary magic link.
 */
export type MagicLinkClaim =
  | { kind: "none" }
  | { kind: "confirm"; userId: string }
  | { kind: "released"; userId: string }
  | { kind: "refused"; userId: string };

export type UnprovenKind = "self-added" | "provider" | null;

/** The fields `unprovenKind` needs, for a Prisma `select`. */
export const MAGIC_LINK_TRUST_SELECT = EMAIL_TRUST_SELECT;

/** Which kind of unproven address (`hasUnprovenEmail` says whether). */
export function unprovenKind(user: EmailTrustFields): UnprovenKind {
  if (user.emailSelfAdded && user.emailVerified === null) return "self-added";
  if (user.emailLegacyUnproven && user.emailVerified === null)
    return "provider";
  return null;
}

export async function resolveMagicLinkClaim(
  email: string,
  sessionUserId: string | null | undefined,
): Promise<MagicLinkClaim> {
  const holder = await db.user.findUnique({
    where: { email },
    select: { id: true, ...MAGIC_LINK_TRUST_SELECT },
  });
  const kind = holder ? unprovenKind(holder) : null;
  if (!holder || !kind) return { kind: "none" };
  if (sessionUserId && sessionUserId === holder.id)
    return { kind: "confirm", userId: holder.id };
  if (kind === "provider") return { kind: "refused", userId: holder.id };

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

/**
 * The last word, in the adapter's `updateUser` (BARY-330): Auth.js confirms
 * a magic link's address with an update of `emailVerified` alone, on the
 * account it looked up *after* the `signIn` callback. Whatever claimed the
 * address in between (another `addEmail` right after a release) is caught
 * here — only the signed-in owner confirms an unproven address.
 */
export async function mayConfirmEmail(
  userId: string,
  sessionUserId: string | null | undefined,
): Promise<boolean> {
  if (sessionUserId && sessionUserId === userId) return true;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: MAGIC_LINK_TRUST_SELECT,
  });
  return !user || unprovenKind(user) === null;
}

/**
 * Addresses whose magic code was just redeemed (BARY-351): Auth.js redeems
 * the code, looks up the account and then confirms it by id alone. The
 * adapter's `updateUser` only confirms an address found here, once — the
 * confirmation stays bound to the address the code was for. Same request,
 * same process; an entry nobody takes expires after two minutes.
 */
const redeemed = new Map<string, number>();
const REDEEMED_TTL_MS = 2 * 60_000;

export function rememberRedeemedAddress(email: string, now = Date.now()) {
  for (const [key, at] of redeemed)
    if (now - at > REDEEMED_TTL_MS) redeemed.delete(key);
  redeemed.set(email.trim().toLowerCase(), now);
}

export function takeRedeemedAddress(email: string, now = Date.now()): boolean {
  const key = email.trim().toLowerCase();
  const at = redeemed.get(key);
  redeemed.delete(key);
  return at !== undefined && now - at <= REDEEMED_TTL_MS;
}
