import { appUrl } from "@/lib/app-url";
import { buildSecurityTxt } from "@/lib/security-txt";

// RFC 9116 — served at `/.well-known/security.txt` through the rewrite in
// `next.config.ts` (the App Router doesn't register dot-prefixed folders).
// Public on purpose: no session, no permission.
export function GET(): Response {
  const body = buildSecurityTxt({
    now: new Date(),
    canonicalUrl: appUrl("/.well-known/security.txt"),
    operatorContact: process.env.SECURITY_CONTACT,
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
