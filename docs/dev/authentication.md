# Authentication

How a person (or a script) proves who they are. What they may then *do* is a
separate question, answered in [Permissions](permissions.md).

## Three kinds of credentials

| Credential | For | Looks like | Where it is checked |
| --- | --- | --- | --- |
| **Session** (Auth.js JWT in a cookie) | People in the browser | cookie `authjs.session-token` (`__Secure-` prefixed over HTTPS) | `proxy.ts`, `getSession()` / `currentUserId()` |
| **API key** | Scripts, CI, integrations; also usable for MCP | `bry_…` | `resolveApiUser()` in [`lib/api-auth.ts`](../../lib/api-auth.ts) |
| **OAuth access token** | AI assistants connected through MCP | `bryat_…` | `verifyOAuthAccessToken()` in `lib/oauth/verify.ts`, used by `lib/mcp/auth.ts` |

There are no passwords anywhere. The login page offers passkeys, any number of
OAuth/OIDC providers, and, if mail is configured, a magic link.

## Sign-in methods

Auth.js is configured in two files so that the middleware can stay light:

- [`auth.config.ts`](../../auth.config.ts): the **edge-safe** base config. No
  Prisma adapter, no Node-only modules. Used by `auth.edge.ts` for `proxy.ts`,
  which only needs to decode the JWT. Also resolves the OAuth providers from the
  environment and holds the `jwt`/`session` callbacks.
- [`auth.ts`](../../auth.ts): the full Node configuration with the Prisma
  adapter, the WebAuthn provider, the Nodemailer (magic link) provider and the
  `signIn` callback.

| Method | Provider | Enabled by |
| --- | --- | --- |
| Passkey | Auth.js `WebAuthn` (`@simplewebauthn`) | On by default. `AUTH_PASSKEY_LOGIN_ENABLED=false` turns passkeys off entirely, `AUTH_PASSKEY_REGISTRATION_ENABLED=false` only blocks *new accounts* from registering one. |
| OAuth / OIDC | Every provider Auth.js ships, plus a generic OIDC one | `AUTH_<ID>_ID` and `AUTH_<ID>_SECRET` (plus `AUTH_<ID>_ISSUER` where needed) switch a provider on by itself. `AUTH_OIDC_ISSUER`/`_CLIENT_ID`/`_CLIENT_SECRET`/`_NAME` is the generic one. The list is in [`lib/auth-providers/registry.ts`](../../lib/auth-providers/registry.ts). |
| Magic link | Nodemailer | Only when SMTP is configured (`isMailConfigured()`). The link and an 8-character code (alphabet without `O/0/I/1`) share one token, valid 15 minutes. |
| Sign-in link | Credentials `login-link` | Always on, but only a shell on the server can make one (see below). |

`AUTH_REGISTRATION_ENABLED=false` makes the instance invite-only: a genuinely new
account can no longer be created by any of the three methods. Anyone with an open
invitation still gets in, because their account row already exists from the
moment they were invited. Only the installer or server CLI can create the first account, even with registration open.

### Sign-in links (`barynt login-link`)

Passkeys need a secure context (HTTPS or `localhost`), and magic links need SMTP.
A LAN install at `http://nas:3000` without email has neither, and a public install
used to let whoever came first claim the first (admin) account. Both are solved by a
link that only the server can make (BARY-270):

- `barynt login-link <email>` runs `bun -e` **inside** the app container and POSTs
  to [`app/api/internal/login-link`](../../app/api/internal/login-link/route.ts).
  The request carries `x-barynt-cli-key`, an HMAC of `AUTH_SECRET`
  (`cliKey()` in [`lib/login-link.ts`](../../lib/login-link.ts)), and
  `x-barynt-cli-proof: <name>.<secret>`: just before, the CLI wrote the secret
  into `<tmp>/barynt-cli/<name>` inside the container (`BARYNT_CLI_PROOF_DIR`
  moves it). `consumeCliProof` reads that file, deletes it and compares — one
  proof, one request, void after a minute, and only from a directory that
  belongs to the server's user and nobody else can write to. Nobody outside
  the container can create such a file, so neither a faked header nor a
  leaked `AUTH_SECRET` alone gets a link (BARY-275). Anything without both
  gets a 404, and so does every request while `AUTH_SECRET` is shorter than
  32 characters or the public one from `example.env` (`isUsableCliSecret`). A
  non-loopback address in `x-forwarded-for` is refused too, but that's only a
  fence: Next fills the header with the peer address only when the request has
  none, so a client on a published app port can fake it. Addresses on
  `@no-email.invalid`, the placeholder of accounts without an email, are
  refused.
- The endpoint creates the account if it's new, through `createAdapter().createUser`
  like every other way in. On an empty instance that makes it `platform_admin`. It
  also ignores `AUTH_REGISTRATION_ENABLED`, because shell access is the operator's
  own word, and marks the address as confirmed. Then it stores the SHA-256 of a
  32-byte token in `VerificationToken` (identifier `login-link:<userId>`, newest link
  only — deleted and inserted under a per-account advisory lock, so two requests at
  once can't leave two valid links —, 1 minute to 24 hours, default 60) and writes `auth.loginLink.created` to
  the audit log.
- `/login/link?token=…` only *peeks* at the token (`peekLoginLink`). The button
  calls `signIn("login-link")`, whose `authorize` redeems it (`redeemLoginLink`:
  the delete is the claim, so it is single-use). The `signIn` callback still turns
  away deactivated accounts; the `signIn` event writes `auth.login`.
- The installer calls the same endpoint right after the first start, so the admin
  account exists before anyone else can open the page.

On an insecure origin `LoginForm` hides the passkey buttons
(`window.isSecureContext`) and points to the command instead.

All provider variables are listed and explained in `example.env`; the operator's
view is in the user guide's [Single sign-on](../guide/en/administration/sso.md).

## What happens at sign-in

The `signIn` callback in `auth.ts` runs for **every** method, so one place guards
them all:

- A **deactivated** account is refused, and the refusal is written to the audit
  log (`reason: "deactivated"`).
- **Sending a magic link** is the exception: the callback only rate-limits it
  and lets every address through, known or not, active or not (BARY-339).
  `signInMailFor` (`lib/sign-in-mail.ts`) then picks the mail, a magic link or,
  with registration closed and no account, a notice without a link. Any refusal
  at sending would answer those addresses differently (no mail, no cookie, no
  SMTP error); registration and deactivation are checked on the click instead.
  No token is stored for an address without an account (`replaceMagicCode`,
  under the address lock), so `VerificationToken` doesn't collect them. A mail
  server that filters by content could still tell the two mails apart.
- A **shadow account**: an invitation creates an account with a fixed address
  but no credentials. Auth.js would normally refuse to link an OAuth login to an
  existing address (`OAuthAccountNotLinked`). For an *untouched* shadow account
  with an open invitation (never verified, no passkey, no provider, not
  deactivated, invitation neither accepted nor expired) nothing can be hijacked,
  so the callback links it — but only when the provider proves the address
  (`email_verified: true`, or Discord's `verified: true`, and never against an
  explicit `email_verified: false`; GitHub & co. say nothing and get no link,
  the magic link still works). The link and its
  re-check run under a per-account advisory lock. A signed-in person connecting
  another provider skips all of this; Auth.js attaches it to the session — but
  only with the intent cookie `barynt_oauth_connect` that `connectOAuth`
  (account settings) sets to that account and provider (`connectIntent`) for
  15 minutes. It is single use: the `signIn` callback drops it on every OAuth
  login, and an ordinary sign-in (`signInWithOAuth`) drops one left over from an
  abandoned connect, so a later login in that browser can't turn into a
  connect. Auth.js's own `POST /api/auth/signin/<provider>` is closed
  (`app/api/auth/[...nextauth]/route.ts`): every sign-in starts in a server
  action that calls Auth.js in-process, so none can skip that clearing. An OAuth login
  that finds a session without it (an invitation's SSO after another tab signed
  in, say) is refused, and so is one from a deactivated account
  (`oauthSessionDecision`). The invitation page also offers only "sign out and
  continue" (`logoutTo`) to a browser signed in with another account. The decision lives in
  `resolveOAuthSignIn` (`lib/oauth-sign-in.ts`), which asks the database by
  `provider` + `providerAccountId` and then by address: `user.id` can't tell,
  because @auth/core hands every OAuth profile a random UUID before the callback
  (BARY-313). The same lookup decides whether an OAuth login is a new account.
- Single sign-on returns to where the person was headed: `signInWithOAuth`
  takes the login page's `callbackUrl` (checked by `loginCallback`), and the
  invitation form passes `/invite/<token>`, whose second visit joins the
  workspace.
- **Magic link to an unproven address** (BARY-330). Auth.js signs a magic
  link in to whichever account holds the address and marks it confirmed. For an
  address the account only claimed, that would hand the mailbox owner's sign-in
  to the claimant. `resolveMagicLinkClaim` (`lib/magic-link-claim.ts`) runs
  first in the `signIn` callback, for the clicked link only (not the send).
  `unprovenKind` knows two claims: **self-added** (`hasUnprovenEmail`: typed in
  with `addEmail`, or from a provider that didn't verify it) and **provider**
  (`User.emailLegacyUnproven`: every provider account from before BARY-329,
  verified or not, that nothing confirmed, also those whose provider login was
  since disconnected beside a passkey; set by the BARY-330 migration, a flag of
  its own because provider logins can be disconnected). A browser signed in to the holding account
  confirms either (`confirm`, the account page's **Confirm** button,
  `sendEmailConfirmation`). From any other browser a self-added address comes
  off that account (`released`, audit `auth.email.released` with the account
  as target), and the lookups after it see an unknown address: a new account if
  registration allows, a refusal otherwise. A provider claim is refused instead
  (`auth.login.failed`, `reason: "unproven_email"`, login page
  `?error=UnconfirmedEmail` pointing to Account → Security): most are real
  owners, and taking the address would strand them. The adapter's `updateUser` has the last
  word (`mayConfirmEmail`): Auth.js confirms with an update of `emailVerified`
  alone on the account it looks up *after* the callback, so a claim made in
  between can't be confirmed by anyone but its signed-in owner, and `addEmail`
  only writes while the account has no address (two adds at once can't swap
  the address under a confirmation). To keep the
  provider claim to old rows, a provider-proven address now also sets
  `emailVerified` (`events.signIn`, and the shadow-account link below). Linking
  an invitation's shadow account also needs the provider's `email` claim to be
  the account's address (`claimsEmail`, as in `trustNewOAuthEmail`).
- **IdP switch.** With `AUTH_OIDC_ALLOW_EMAIL_LINKING=true`, an unknown OIDC
  login is linked to the existing account with the same email. Off by default, and
  only safe if the IdP verifies addresses. An address the account typed in itself
  and never confirmed (`hasUnprovenEmail`, `lib/email-trust.ts`) is never linked:
  the login is refused (`reason: "unproven_email"`), and so is one the IdP marks
  `email_verified: false` (`reason: "unverified_email"`).
- A genuinely **new account** gets its `handle` and colour in the adapter's
  `createUser`, then `provisionNewUser()` runs (`lib/user-provisioning.ts`): if the
  address's domain is claimed by a workspace, the person joins it immediately.
  Only for a proven address (BARY-329): a magic link (`emailVerified` set) is
  proof; a provider login isn't by itself. `createUser` creates such an account
  with `emailSelfAdded: true` and no auto-join, and `events.signIn`
  (`isNewUser`, with the provider's profile) lifts both when
  `trustNewOAuthEmail` holds: the provider confirmed this very address, or it
  is the company OIDC with `AUTH_OIDC_ALLOW_EMAIL_LINKING` on and no
  `email_verified: false`.
  Only the internal login-link route can bootstrap an empty installation after
  consuming a single-use CLI proof. `newAccountRole` checks for existing users
  under the same advisory lock and transaction as the insert. Later accounts
  start as members, including accounts created through the CLI.
- `auth.login` and `touchLastSeen()` run in the `signIn` **event**, after the
  login went through — the callback runs before Auth.js can still refuse it.
  "Last seen" is coarse, for the admin's list of accounts (`lib/presence.ts`, one
  write per hour at most).

A passkey registration needs *some* email for the WebAuthn ceremony. The login
form sends a placeholder under `@no-email.invalid`, which the adapter discards;
the account ends up with no email.

## The session

Sessions are **JWTs**, not database rows. The token carries only display data:
user id, name, colour. **The role is deliberately not in the token.** A JWT lives
until the next sign-in, so a role in it would make a role change take effect late.
Permissions are resolved fresh from the database on every check.

`getSession()` (`lib/session.ts`) is a thin wrapper that returns `{ userId }`.
Server code never reads the JWT directly. After a person changes their name or
colour, the settings action calls Auth.js's `unstable_update`; the `jwt` callback
copies only those three fields, because anything else in that payload is input
from the browser.

## Public paths

`proxy.ts` lists the pages reachable without a session: `/login`, `/register`,
`/invite`, `/join`, `/share`. Each is public for a reason (the token in the path
*is* the authorization, or the page decides between "signed in" and "sign in
first" itself). Everything under `/api` is outside the middleware and checks on
its own.

## Invitations, links and shares

Three token-based entry points, all in `lib/`:

| What | File | Behaviour |
| --- | --- | --- |
| Invitation | `lib/invitations.ts` | One token creates one pre-made account (the shadow account) for an email address. |
| Invite link | `lib/invite-links.ts` | Generic, unlimited redemptions until revoked or expired; one per scope, a new one replaces the old. The person registers or joins with an existing session; the same code covers both. |
| Public issue link | `lib/issue-share.ts` | `Issue.shareToken`, one per issue, switchable and regenerable, with a fixed validity. Every change is audited. |

## API keys

Created in the account settings (`features/account/actions.ts`): 32 random bytes,
shown **once**, stored only as a SHA-256 digest (`ApiKey.tokenHash`, the lookup
key) plus a short plain prefix for display. A key resolves to `{ userId, keyId,
scopes }` if it exists, is not revoked, has not expired and its owner is not
deactivated. `lastUsedAt` is updated at most every five minutes, so a polling
integration does not turn into a write storm.

**Scopes** (`lib/api/scopes.ts`) are a ceiling: they decide which routes a key may
call, never which data the person may see. Every route still runs the normal
permission check for the key's owner. Adding a scope means adding it to
`API_SCOPES`; the settings grid renders them in that order.

The per-key rate limit is described in [Backend services](backend-services.md#redis).

## OAuth for MCP

Barynt is its own OAuth 2.1 authorization server for the MCP endpoint, so an AI
assistant can connect with just the server URL. The pieces:

| Piece | Where |
| --- | --- |
| Discovery | `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`. Rewritten in `next.config.ts` to real routes under `app/api/oauth/well-known/`, because the App Router does not register a route under a dot-prefixed folder. `/.well-known/security.txt` (RFC 9116, `lib/security-txt.ts`) is rewritten the same way to `app/api/security-txt/`. |
| Dynamic client registration | `POST /api/oauth/register` (RFC 7591). Public clients only, no secret. |
| Consent screen | `app/[locale]/(auth)/oauth/authorize`, protected by the normal session; the original query string survives the login round-trip (see `proxy.ts`). |
| Code exchange and refresh | `POST /api/oauth/token`, in `lib/oauth/exchange.ts`. PKCE with `S256` is mandatory. |
| Token format | `bryoc_` (code, 10 minutes), `bryat_` (access, 1 hour), `bryrt_` (refresh, 30 days), stored hashed. |

Refresh tokens **rotate**: each use retires the presented token and issues a new
pair. Presenting an already-retired refresh token is treated as theft and revokes
the whole grant. The granted scopes are the requested ones that exist; if none was
requested or recognised, the grant covers all scopes (the same ceiling an API key
has). Access tokens are only accepted at `/api/mcp`; the REST API accepts API
keys only.

Tests for the whole flow are in `tests/unit/oauth/`. They mock `@/lib/app-url`, which
is why that folder runs in its own process, see [Testing](testing.md).

For Helm deployments run the CLI request inside the selected app pod. The app and CLI need the same writable temporary directory (`BARYNT_CLI_PROOF_DIR`, mode 0700, owned by the app user).
