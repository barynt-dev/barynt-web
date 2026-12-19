import { NextResponse } from "next/server";
import { createAdapter } from "@/auth";
import { appBaseUrl } from "@/lib/app-url";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import {
  CLI_PROOF_HEADER,
  consumeCliProof,
  fromLoopback,
  issueLoginLink,
  isValidCliKey,
  loginLinkMinutes,
} from "@/lib/login-link";
import { systemRoleId } from "@/lib/rbac";

// `barynt login-link <email>` (BARY-270) — called by the CLI from *inside*
// the app container (`docker compose exec app bun -e …`), never by a browser.
//
// - The lock: `x-barynt-cli-key` must be the HMAC of `AUTH_SECRET`
//   (`cliKey()`), which only the server's `.env` and the container hold. A
//   short `AUTH_SECRET` or the public one from `example.env` turns the
//   endpoint off (`isUsableCliSecret`).
// - The second lock: `x-barynt-cli-proof` names a file the CLI wrote into
//   the container just before (`consumeCliProof`). Nobody outside the
//   container can create one, header or secret or not.
// - A fence: every address in `x-forwarded-for` has to be loopback.
//   Next fills it with the peer address only when the request has none, so
//   a client talking to a published app port can fake it; through Caddy,
//   which replaces the header, nothing gets in.
// Anything wrong answers 404, the same as a route that doesn't exist.

export const dynamic = "force-dynamic";

function isValidEmail(email: string) {
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return false;
  // Require a dot with at least one domain character on each side.
  const dot = email.indexOf(".", email.indexOf("@") + 2);
  return dot !== -1 && dot < email.length - 1;
}

// What auth.ts stores for an account without an email (NO_EMAIL_SENTINEL_DOMAIN):
// never an address one could sign in as — it would make a new account each time.
const RESERVED_DOMAIN = "@no-email.invalid";

function notFound() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(request: Request) {
  if (!fromLoopback(request.headers.get("x-forwarded-for"))) return notFound();
  if (
    !isValidCliKey(
      request.headers.get("x-barynt-cli-key"),
      process.env.AUTH_SECRET,
    )
  ) {
    return notFound();
  }
  if (!(await consumeCliProof(request.headers.get(CLI_PROOF_HEADER)))) {
    return notFound();
  }

  let body: { email?: unknown; minutes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email) || email.endsWith(RESERVED_DOMAIN)) {
    return NextResponse.json(
      { error: "Not an email address" },
      { status: 400 },
    );
  }

  let user = await db.user.findUnique({
    where: { email },
    select: { id: true, deactivatedAt: true },
  });
  let created = false;
  if (!user) {
    // Shell access to the server is the operator's own word: the account is
    // created even with `AUTH_REGISTRATION_ENABLED=false`, and the address
    // counts as confirmed. On an empty instance `createUser` makes it the
    // platform administrator — the installer calls this right after the
    // first start, so nobody else gets to claim that first account.
    const adapter = createAdapter("cli");
    const row = await adapter.createUser?.({
      id: "",
      email,
      emailVerified: new Date(),
    });
    if (!row) {
      return NextResponse.json(
        { error: "Could not create the account" },
        { status: 500 },
      );
    }
    user = { id: row.id, deactivatedAt: null };
    created = true;
  }
  if (user.deactivatedAt) {
    return NextResponse.json(
      { error: "This account is deactivated" },
      { status: 409 },
    );
  }

  const minutes = loginLinkMinutes(body.minutes);
  const { token, expires } = await issueLoginLink(user.id, minutes);
  await recordAudit({
    action: "auth.loginLink.created",
    actorId: user.id,
    meta: { created, minutes },
  });

  const admin = await db.user.findFirst({
    where: {
      id: user.id,
      platformRoleId: systemRoleId("PLATFORM", "platform_admin"),
    },
    select: { id: true },
  });

  return NextResponse.json({
    url: `${appBaseUrl()}/login/link?token=${token}`,
    email,
    created,
    admin: Boolean(admin),
    expiresAt: expires.toISOString(),
  });
}
