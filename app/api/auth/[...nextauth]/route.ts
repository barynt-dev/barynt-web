import type { NextRequest } from "next/server";
import { handlers } from "@/auth";

export const { GET } = handlers;

/**
 * Auth.js's own `POST /api/auth/signin/<provider>` is closed (BARY-313).
 * Every sign-in Barynt starts goes through a server action
 * (`signInWithOAuth`, `connectOAuth`, `sendMagicLink`), which calls Auth.js
 * in-process, not over this route. Left open, it would start an OAuth login
 * past `signInWithOAuth` — and with it past the clearing of a leftover
 * connect intent, which could then attach the provider to the signed-in
 * account. Callbacks (OAuth, passkey, sign-in link), the CSRF token and
 * sign-out stay as they are.
 */
export async function POST(request: NextRequest) {
  if (/\/api\/auth\/signin(\/|$)/.test(request.nextUrl.pathname))
    return new Response("Not found", { status: 404 });
  return handlers.POST(request);
}
