// ─── security.txt (RFC 9116) ────────────────────────────────────────────────
//
// What `/.well-known/security.txt` answers on every Barynt installation
// (BARY-262): where to report a vulnerability. Pure, so it tests without a
// server; `app/api/security-txt/route.ts` serves it, and a rewrite in
// `next.config.ts` puts it at the path the RFC requires.
//
// Two contacts can appear, in this order:
// - the operator's, from `SECURITY_CONTACT`, for problems with this one
//   installation (its server, its configuration),
// - Barynt's own private GitHub report form, for problems in the software.

import { GITHUB_URL } from "@/lib/app-info";

/** The project's private vulnerability report form (see SECURITY.md). */
export const BARYNT_SECURITY_CONTACT = `${GITHUB_URL}/security/advisories/new`;
export const BARYNT_SECURITY_POLICY = `${GITHUB_URL}/blob/main/SECURITY.md`;

/** The RFC asks for `Expires` less than a year ahead; the file is rebuilt on
 *  every request, so it never goes stale while the installation runs. */
const EXPIRES_IN_DAYS = 180;

/**
 * Turns `SECURITY_CONTACT` into a `Contact:` value. The RFC wants a URI: a
 * bare address becomes `mailto:`, `https:`/`mailto:`/`tel:` stay as they
 * are, anything else (an `http:` page, a typo) is dropped rather than
 * published.
 */
export function normalizeSecurityContact(
  raw: string | undefined,
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (/^(https:\/\/|mailto:|tel:)\S+$/i.test(value)) return value;
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(value)) return `mailto:${value}`;
  return null;
}

export interface SecurityTxtInput {
  now: Date;
  /** Absolute URL this file is served at, for `Canonical:`. */
  canonicalUrl: string;
  /** Raw `SECURITY_CONTACT` value, if any. */
  operatorContact?: string;
}

export function buildSecurityTxt({
  now,
  canonicalUrl,
  operatorContact,
}: SecurityTxtInput): string {
  const expires = new Date(now.getTime() + EXPIRES_IN_DAYS * 86_400_000);
  // Whole days, so the body (and any cache in front of it) changes once a
  // day rather than on every request.
  expires.setUTCHours(0, 0, 0, 0);

  const operator = normalizeSecurityContact(operatorContact);
  const lines = [
    ...(operator ? [`Contact: ${operator}`] : []),
    `Contact: ${BARYNT_SECURITY_CONTACT}`,
    `Expires: ${expires.toISOString().replace(".000Z", "Z")}`,
    `Policy: ${BARYNT_SECURITY_POLICY}`,
    `Preferred-Languages: en, de`,
    `Canonical: ${canonicalUrl}`,
  ];
  return `${lines.join("\n")}\n`;
}
