"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { appBaseUrl } from "@/lib/app-url";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { openInvitation } from "@/lib/invitations";
import { loginCallback } from "@/lib/login-callback";
import { mailConfig } from "@/lib/mail/config";
import { mailReachable } from "@/lib/mail/send";
import {
  connectIntent,
  OAUTH_CONNECT_COOKIE,
  OAUTH_CONNECT_MAX_AGE,
} from "@/lib/oauth-sign-in";
import { enrollInWorkspaceProjects } from "@/lib/project-membership";
import { getSession } from "@/lib/session";

type AuthResult = { redirectTo: string } | { error: string };

const SEND_FAILED = "Could not send the magic link. Please try again.";

/**
 * Sends the magic sign-in link. Also works for a pre-created, invited
 * account (`pending: true`, no passkey yet) — unlike passkey/OAuth,
 * next-auth's mail provider has no `AccountNotLinked` block for an address
 * that already exists: clicking the link *is* the proof that it belongs to
 * the person. `redirect: false` returns the result instead of throwing —
 * `sendVerificationRequest` (`auth.ts`) has already handed the mail off to
 * `sendMail()` by this point.
 *
 * `auth.ts`'s `signIn` callback runs here too, not just on the eventual
 * click-through (@auth/core calls it before `sendVerificationRequest`,
 * specifically so a blocked attempt never sends mail at all) — so an
 * unknown address with AUTH_REGISTRATION_ENABLED=false throws `AccessDenied`
 * right here. That must not turn into a *different* response than a real
 * address gets: telling the caller "no account for that address" is exactly
 * the account-enumeration leak invite-only mode is supposed to close, not
 * just at the login form but for this trickle-down case too. Reported to
 * the caller the same way either way — `{ ok: true }` — and only a genuine,
 * unrelated failure (SMTP down, provider misconfigured) still surfaces as
 * an error. While SMTP is down a real address gets that error, so a denied
 * one checks the SMTP server and fails the same way (BARY-327).
 *
 * Without SMTP the mail provider isn't registered at all (`auth.ts`), and
 * Auth.js answers a sign-in with an unknown provider by a redirect that
 * `redirect: false` hands back like a success — so that case is caught
 * before it gets there.
 */
export async function sendMagicLink(
  email: string,
  callbackUrl?: string,
): Promise<{ ok: true } | { error: string }> {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return { error: "Please enter your email address." };
  // One "@" with something on both sides. Auth.js's own normalizer throws a
  // plain error otherwise, which `redirect: false` hands back like a success
  // — the form would wait for a code that never comes (BARY-333).
  if (!/^[^\s@]+@[^\s@]+$/.test(trimmed))
    return { error: "Please enter a valid email address." };
  // `mailConfig()`, not `isMailConfigured()`: a test mocking the `@/lib/mail`
  // barrel replaces that one in the same process.
  if (!mailConfig()) return { error: SEND_FAILED };

  try {
    await signIn("nodemailer", {
      email: trimmed,
      redirect: false,
      redirectTo: loginCallback(callbackUrl) ?? "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "AccessDenied")
        return (await mailReachable()) ? { ok: true } : { error: SEND_FAILED };
      return { error: SEND_FAILED };
    }
    throw error;
  }

  return { ok: true };
}

/**
 * Where to go if `userId` already accepted this invitation, else `null`.
 */
async function acceptedBy(
  token: string,
  userId: string,
): Promise<{ redirectTo: string } | null> {
  const already = await db.invitation.findUnique({
    where: { token },
    select: {
      userId: true,
      workspaceId: true,
      acceptedAt: true,
      workspace: { select: { suspended: true } },
    },
  });
  return already?.acceptedAt &&
    already.userId === userId &&
    !already.workspace.suspended
    ? { redirectTo: `/${already.workspaceId}` }
    : null;
}

/**
 * Finalizes an invitation after the person has signed in (magic link — for a
 * pre-created account the only way, see `sendMagicLink`; afterward they can
 * set up a passkey in their own settings, like anyone else).
 *
 * This action only sets what a session alone doesn't establish:
 *
 *   1. `pending = false` — only this activates the workspace role's
 *      permissions,
 *   2. enrollment in the public projects: new ones may have appeared
 *      between the invitation and its acceptance.
 *
 * A project guest has no workspace membership. Neither applies to them —
 * their access hangs entirely off the project row that already exists.
 *
 * Requires a session matching the invitation — otherwise some other, logged-in
 * person could accept an invitation that isn't theirs at all.
 */
export async function acceptInvitation(token: string): Promise<AuthResult> {
  const session = await getSession();
  if (!session)
    return { error: "You must be signed in to accept this invitation." };

  const invitation = await openInvitation(db, token, new Date());
  if (!invitation) {
    // `openInvitation` excludes an already-accepted invitation — that's not
    // necessarily an error here: if the same (logged-in) person calls this
    // action a second time for their own invitation that was just accepted
    // (double invocation via React's dev strict mode on server components, a
    // repeated page load, the back button), the enrollment is long since
    // done — same success, no second write.
    const done = await acceptedBy(token, session.userId);
    if (done) return done;
    // Unknown, expired, already used by someone else, or workspace
    // suspended — one message for every case, so this endpoint isn't an
    // oracle for valid tokens.
    return { error: "This invitation is no longer valid. Ask for a new one." };
  }
  if (session.userId !== invitation.userId) {
    return {
      error:
        "You're signed in with a different account. Sign out first, then open the invitation link again.",
    };
  }

  let joined = false;

  const claimed = await db.$transaction(async (tx) => {
    // Claim the token first, the same order `revokeInvitation` locks in:
    // a revocation running at the same moment waits for this or wins
    // outright, instead of the two deadlocking (BARY-319).
    const { count } = await tx.invitation.updateMany({
      where: { token: invitation.token, acceptedAt: null },
      data: { acceptedAt: new Date() },
    });
    if (count === 0) return false;

    const membership = await tx.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: invitation.workspaceId,
          userId: invitation.userId,
        },
      },
      select: { pending: true },
    });

    if (membership?.pending) {
      await tx.workspaceMember.update({
        where: {
          workspaceId_userId: {
            workspaceId: invitation.workspaceId,
            userId: invitation.userId,
          },
        },
        data: { pending: false },
      });
      await enrollInWorkspaceProjects(tx, {
        workspaceId: invitation.workspaceId,
        userId: invitation.userId,
      });
      joined = true;
    }
    return true;
  });
  // Accepted in another tab at the same moment — the same success — or
  // revoked since it was read above.
  if (!claimed)
    return (
      (await acceptedBy(token, session.userId)) ?? {
        error: "This invitation is no longer valid. Ask for a new one.",
      }
    );

  if (joined) {
    // Only now does the membership actually exist — the person accepts
    // their own invitation, so they're actor and target at once. Outside
    // the transaction: a stuck audit write shouldn't block the acceptance.
    await recordAudit({
      action: "member.added",
      actorId: invitation.userId,
      target: {
        type: "user",
        id: invitation.userId,
        label: `${invitation.firstName} ${invitation.lastName}`.trim(),
      },
      workspaceId: invitation.workspaceId,
    });
  }

  return { redirectTo: `/${invitation.workspaceId}` };
}

export async function logout(): Promise<void> {
  await signOut({ redirect: true, redirectTo: "/login" });
}

/**
 * Signs out and comes back to `path` (a local path) — for an invitation
 * opened while signed in with another account, which has to be accepted
 * signed out (BARY-313).
 */
export async function logoutTo(path: string): Promise<void> {
  await signOut({
    redirect: true,
    redirectTo: loginCallback(path) ?? "/login",
  });
}

/**
 * OAuth login (GitHub/Google/OIDC). Redirects straight to the provider and,
 * after it, back to where the person was headed — an invitation
 * (`/invite/<token>`, which only joins on that return visit), a deep link,
 * an MCP authorization request. `loginCallback` keeps it a local path.
 */
export async function signInWithOAuth(
  provider: string,
  callbackUrl?: string,
): Promise<void> {
  const redirectTo = loginCallback(callbackUrl) ?? "/";
  // An invitation is accepted signed out; its page offers signing out first.
  if (redirectTo.startsWith("/invite/") && (await getSession()))
    redirect(redirectTo);
  // An ordinary sign-in is never a connect: a leftover intent from an
  // abandoned `connectOAuth` must not turn it into one (BARY-313).
  (await cookies()).delete(OAUTH_CONNECT_COOKIE);
  await signIn(provider, { redirectTo });
}

/**
 * Connects another provider to the signed-in account (account settings).
 * The intent cookie tells the `signIn` callback this login is meant for this
 * account — without it, a login that finds a session is refused (BARY-313).
 */
export async function connectOAuth(
  provider: string,
  returnTo?: string,
): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/login");
  (await cookies()).set(
    OAUTH_CONNECT_COOKIE,
    connectIntent(session.userId, provider),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: appBaseUrl().startsWith("https://"),
      path: "/",
      maxAge: OAUTH_CONNECT_MAX_AGE,
    },
  );
  await signIn(provider, { redirectTo: loginCallback(returnTo) ?? "/" });
}
