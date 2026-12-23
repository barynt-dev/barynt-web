import { db } from "@/lib/db";
import { EMAIL_TRUST_SELECT, hasUnprovenEmail } from "@/lib/email-trust";

/** The parts of Auth.js's `account` this needs (OAuth/OIDC only). */
export interface OAuthAccountInput {
  type: "oauth" | "oidc";
  provider: string;
  providerAccountId: string;
  refresh_token?: string | null;
  access_token?: string | null;
  expires_at?: number | null;
  token_type?: string | null;
  scope?: string | null;
  id_token?: string | null;
}

export interface OAuthSignInState {
  /** The account already signing in with this provider, if any. */
  knownUserId: string | null;
  /** The invitation's shadow account this login was just linked to. */
  linkedUserId: string | null;
  /** No account has this provider login or this address: `createUser` is next. */
  isNewAccount: boolean;
}

/**
 * Whether the provider vouches for the address. OIDC providers say so in the
 * standard `email_verified` claim; a provider without the claim (GitHub &
 * co.) only hands out addresses it verified itself. A claim that is present
 * but not true is a no.
 */
export function providerVerifiedEmail(profile: unknown): boolean {
  if (!profile || typeof profile !== "object") return true;
  if (!("email_verified" in profile)) return true;
  const claim = (profile as { email_verified: unknown }).email_verified;
  if (claim === undefined || claim === null) return true;
  return claim === true || claim === "true";
}

/**
 * Decides what an OAuth/OIDC login is, before Auth.js acts on it (BARY-313).
 *
 * `user.id` can't tell: @auth/core gives a provider profile a random UUID
 * (`getUserAndAccount`) and only swaps in the real row for a provider login
 * it already knows. So this asks the database — by `provider` +
 * `providerAccountId`, then by address.
 *
 * An invitation creates a shadow account with a fixed address and nothing
 * else: no provider, no passkey, never signed in. Auth.js refuses OAuth for
 * an address that already has an account (`OAuthAccountNotLinked`, "we don't
 * trust user-provided email addresses"). That distrust doesn't apply to an
 * untouched shadow account — there's nothing to hijack — as long as the
 * provider vouches for the address. Its provider login is linked here, so
 * `handleLoginOrRegister` (which runs after the `signIn` callback) finds it
 * and signs in normally.
 */
export async function resolveOAuthSignIn(
  email: string | null | undefined,
  account: OAuthAccountInput,
  profile: unknown,
): Promise<OAuthSignInState> {
  const known = await db.account.findUnique({
    where: {
      provider_providerAccountId: {
        provider: account.provider,
        providerAccountId: account.providerAccountId,
      },
    },
    select: { userId: true },
  });
  if (known) {
    return {
      knownUserId: known.userId,
      linkedUserId: null,
      isNewAccount: false,
    };
  }
  if (!email) {
    return { knownUserId: null, linkedUserId: null, isNewAccount: true };
  }

  const byEmail = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      ...EMAIL_TRUST_SELECT,
      deactivatedAt: true,
      accounts: { select: { id: true }, take: 1 },
      authenticators: { select: { credentialID: true }, take: 1 },
    },
  });
  if (!byEmail) {
    return { knownUserId: null, linkedUserId: null, isNewAccount: true };
  }

  const untouchedShadow =
    !byEmail.emailVerified &&
    !byEmail.deactivatedAt &&
    !hasUnprovenEmail(byEmail) &&
    byEmail.accounts.length === 0 &&
    byEmail.authenticators.length === 0;
  if (!untouchedShadow || !providerVerifiedEmail(profile)) {
    // An existing account: OIDC email linking (if on) or Auth.js's
    // `OAuthAccountNotLinked` takes it from here — never a new account.
    return { knownUserId: null, linkedUserId: null, isNewAccount: false };
  }

  try {
    await db.account.create({
      data: {
        userId: byEmail.id,
        type: account.type,
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        refresh_token: account.refresh_token ?? null,
        access_token: account.access_token ?? null,
        expires_at: account.expires_at ?? null,
        token_type: account.token_type ?? null,
        scope: account.scope ?? null,
        id_token: account.id_token ?? null,
      },
    });
  } catch (error) {
    // A second, parallel callback for the same login linked it first.
    if ((error as { code?: string })?.code !== "P2002") throw error;
  }
  return { knownUserId: null, linkedUserId: byEmail.id, isNewAccount: false };
}
