import { db } from "@/lib/db";

/**
 * Set by `connectOAuth` (account settings) to the account that asked to
 * connect a provider and the provider it asked for (`connectIntent`), read
 * by the `signIn` callback (BARY-313). An OAuth login that finds a session
 * but no matching intent is refused: Auth.js would otherwise attach the
 * provider to that session — an invitation's login, say, after another tab
 * signed in meanwhile. Single use: the callback drops it on every OAuth
 * login, and an ordinary sign-in (`signInWithOAuth`) drops a leftover one
 * from an abandoned connect before it starts.
 * 15 minutes, as long as Auth.js accepts its own OAuth check cookies.
 */
export const OAUTH_CONNECT_COOKIE = "barynt_oauth_connect";
export const OAUTH_CONNECT_MAX_AGE = 15 * 60;

/** The connect cookie's value: this account, this provider. */
export function connectIntent(userId: string, provider: string): string {
  return `${userId}:${provider}`;
}

export type OAuthSessionDecision = "anonymous" | "connect" | "refuse";

/**
 * What an OAuth login means given the browser's session: none (or one whose
 * account is gone, which Auth.js treats as none) → an ordinary sign-in; an
 * active one → connecting the provider to it, which Auth.js does itself —
 * but only if that very account asked for this provider (`intent`), and never for
 * a deactivated one.
 */
export function oauthSessionDecision(
  sessionUser: { id: string; deactivatedAt: Date | null } | null,
  provider: string,
  intent: string | undefined,
): OAuthSessionDecision {
  if (!sessionUser) return "anonymous";
  if (sessionUser.deactivatedAt) return "refuse";
  return intent === connectIntent(sessionUser.id, provider)
    ? "connect"
    : "refuse";
}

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

function claim(profile: unknown, key: string): unknown {
  if (!profile || typeof profile !== "object" || !(key in profile))
    return undefined;
  return (profile as Record<string, unknown>)[key];
}

const isTrue = (value: unknown) => value === true || value === "true";

/** The profile's `email` claim is this address (case and spaces aside). */
function claimsEmail(profile: unknown, email: string): boolean {
  const claimed = claim(profile, "email");
  return (
    typeof claimed === "string" &&
    claimed.trim().toLowerCase() === email.trim().toLowerCase()
  );
}

/**
 * Positive proof from the provider that the address belongs to this login:
 * the OIDC `email_verified` claim, or — for Discord only, where it means
 * exactly that — `verified`. An explicit `email_verified: false` wins over
 * anything else. A provider that says nothing (GitHub & co.) proves nothing:
 * linking an existing account on its word alone would hand that account to
 * whoever typed the address there.
 */
export function providerVerifiedEmail(
  profile: unknown,
  provider: string,
): boolean {
  if (providerDeniesEmail(profile)) return false;
  if (isTrue(claim(profile, "email_verified"))) return true;
  return provider === "discord" && isTrue(claim(profile, "verified"));
}

/**
 * Whether a brand-new account's address, taken from this provider login,
 * counts as proven (BARY-329): the provider confirmed it, and it is the
 * address the account got. For the company OIDC also when the operator
 * vouches for the IdP (`AUTH_OIDC_ALLOW_EMAIL_LINKING`) and it doesn't say
 * otherwise — Entra ID and others send no `email_verified` at all. Without
 * that, the account gets no domain auto-join and its address stays
 * unconfirmed until a magic link proves it.
 */
export function trustNewOAuthEmail(
  profile: unknown,
  provider: string,
  email: string,
  oidcVouched: boolean,
): boolean {
  if (!claimsEmail(profile, email)) return false;
  if (providerVerifiedEmail(profile, provider)) return true;
  return provider === "oidc" && oidcVouched && !providerDeniesEmail(profile);
}

/**
 * The provider says outright that the address is *not* verified — only an
 * explicit claim counts, its absence doesn't. For the OIDC email-linking
 * switch, whose operator vouches for the IdP in general.
 */
export function providerDeniesEmail(profile: unknown): boolean {
  const value = claim(profile, "email_verified");
  return value !== undefined && value !== null && !isTrue(value);
}

/**
 * Decides what an anonymous OAuth/OIDC login is, before Auth.js acts on it
 * (BARY-313).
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
 * untouched shadow account with an open invitation — as long as the provider
 * proves the address. Its provider login is linked here, so
 * `handleLoginOrRegister` (which runs after the `signIn` callback) finds it
 * and signs in normally.
 *
 * Not for a signed-in person connecting another provider: Auth.js attaches
 * that to their session itself.
 */
export async function resolveOAuthSignIn(
  email: string | null | undefined,
  account: OAuthAccountInput,
  profile: unknown,
  now: Date = new Date(),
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
    select: { id: true },
  });
  if (!byEmail) {
    return { knownUserId: null, linkedUserId: null, isNewAccount: true };
  }
  // An existing account: unless it's a shadow account linked below, OIDC
  // email linking (if on) or Auth.js's `OAuthAccountNotLinked` takes it from
  // here — never a new account.
  const existing: OAuthSignInState = {
    knownUserId: null,
    linkedUserId: null,
    isNewAccount: false,
  };
  // The provider has to vouch for this very address, not just for some
  // address of the login (BARY-330, as `trustNewOAuthEmail` since BARY-329):
  // GitHub & co. may hand Auth.js another address than the verified claim.
  if (
    !providerVerifiedEmail(profile, account.provider) ||
    !claimsEmail(profile, email)
  )
    return existing;

  const linked = await db.$transaction(
    async (tx) => {
      // One link per account: two logins with different providers at once
      // must not both see it untouched.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`oauth-link:${byEmail.id}`}))`;
      const user = await tx.user.findUnique({
        where: { id: byEmail.id },
        select: {
          ...EMAIL_TRUST_SELECT,
          deactivatedAt: true,
          accounts: { select: { id: true }, take: 1 },
          authenticators: { select: { credentialID: true }, take: 1 },
          // Only an account an invitation made and that still waits for it —
          // not any account that happens to have no credentials (migrated
          // password accounts, seeded admins).
          invitations: {
            where: {
              acceptedAt: null,
              expires: { gt: now },
              workspace: { suspended: false },
            },
            select: { token: true },
            take: 1,
          },
        },
      });
      const untouchedShadow =
        !!user &&
        !user.emailVerified &&
        !user.deactivatedAt &&
        !hasUnprovenEmail(user) &&
        user.accounts.length === 0 &&
        user.authenticators.length === 0 &&
        user.invitations.length > 0;
      if (!untouchedShadow) return false;

      await tx.account.create({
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
      // The provider just proved this very address (checked above), so it
      // counts as confirmed — a magic link later treats it like any other
      // confirmed address (BARY-330).
      await tx.user.update({
        where: { id: byEmail.id },
        data: { emailVerified: now },
      });
      return true;
      // The waiting transaction must see the first one's insert once it has
      // the lock — a stricter database default would hide it.
    },
    { isolationLevel: "ReadCommitted" },
  );

  return linked ? { ...existing, linkedUserId: byEmail.id } : existing;
}
