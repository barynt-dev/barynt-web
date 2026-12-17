import { NextResponse } from "next/server";
import { createAdapter } from "@/auth";
import { appBaseUrl } from "@/lib/app-url";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import {
  fromLoopback,
  issueLoginLink,
  isValidCliKey,
  loginLinkMinutes,
} from "@/lib/login-link";
import { systemRoleId } from "@/lib/rbac";

// `barynt login-link <email>` (BARY-270) — called by the CLI from *inside*
// the app container (`docker compose exec app bun -e …`), never by a browser.
//
// Two locks:
// - `x-barynt-cli-key` must be the HMAC of `AUTH_SECRET` (`cliKey()`), which
//   only the server's `.env` and the container hold.
// - It must come from inside the container: every address in
//   `x-forwarded-for` (which Next's own server fills with the peer address)
//   has to be loopback. Through Caddy the browser's address is in there, from
//   the host through the published port the Docker gateway's — refused, even
//   with the key.
// Anything wrong answers 404, the same as a route that doesn't exist.

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  let body: { email?: unknown; minutes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) {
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
    const adapter = createAdapter();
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
