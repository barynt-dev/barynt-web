/**
 * Whether an account's address is proven to belong to it (BARY-248).
 *
 * Every account's address is proven except one that the person typed in
 * themselves later (`addEmail`, `emailSelfAdded`) and never confirmed by
 * clicking a magic link (`emailVerified`). Anyone with a passkey account can
 * type any address there — so such an address must not decide who gets what:
 * an invitation to it would hand the role to whoever claimed it, and an OIDC
 * login with it must not land in that account.
 *
 * Not `emailVerified` alone: Auth.js leaves it empty for OAuth/OIDC accounts
 * and for an invitation's shadow account too, whose addresses are fine.
 */
export interface EmailTrustFields {
  emailVerified: Date | null;
  emailSelfAdded: boolean;
}

export function hasUnprovenEmail(user: EmailTrustFields): boolean {
  return user.emailSelfAdded && user.emailVerified === null;
}

/** What an invitation to such an address answers. */
export const UNPROVEN_EMAIL_INVITE_ERROR =
  "This address belongs to an account that hasn't confirmed it yet. Ask the person to sign in once with a magic link to confirm it, or send them an invite link.";

/** The fields `hasUnprovenEmail` needs, for a Prisma `select`. */
export const EMAIL_TRUST_SELECT = {
  emailVerified: true,
  emailSelfAdded: true,
} as const;
