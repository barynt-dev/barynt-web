import "server-only";
import { mailConfig } from "@/lib/mail/config";
import type { MailContent } from "@/lib/mail/templates/types";
import { getTransport } from "@/lib/mail/transport";

// ─── Mail sending: the one place that actually talks to SMTP ────────────────
//
// Same pattern as `lib/notify` and `lib/audit`: a narrow function that every
// caller sends through, without knowing anything itself about transport or
// configuration. Errors are swallowed and only logged — a stumbling email
// must never block an invitation, a role change, or a status update.
// Whoever needs to know whether sending even happened checks beforehand
// with `isMailConfigured()` — or, for a mail that has to arrive, passes
// `strict` and gets the error.

export interface MailMessage extends MailContent {
  to: string;
}

export interface SendMailOptions {
  /**
   * Throw instead of swallowing: for a mail the person is waiting for to
   * get in at all — the magic link's code (BARY-327). Without it, the login
   * form moves on to "enter the code" for a mail that never arrives.
   */
  strict?: boolean;
}

export async function sendMail(
  message: MailMessage,
  { strict = false }: SendMailOptions = {},
): Promise<void> {
  const config = mailConfig();
  const transport = getTransport();
  if (!config || !transport) {
    console.warn(
      "[mail] SMTP_HOST ist nicht gesetzt — Mail wird nicht verschickt:",
      message.subject,
    );
    if (strict) throw new Error("SMTP is not configured.");
    return;
  }

  try {
    await transport.sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  } catch (error) {
    console.error("[mail] Versand fehlgeschlagen:", message.subject, error);
    if (strict) throw error;
  }
}

/**
 * Whether the SMTP server answers right now — without sending anything.
 * For a path that sends no mail but must fail the same way as one that
 * does while SMTP is down (BARY-327: the magic link for an unknown address
 * in invite-only mode).
 */
export async function mailReachable(): Promise<boolean> {
  const transport = getTransport();
  if (!transport) return false;
  try {
    await transport.verify();
    return true;
  } catch {
    return false;
  }
}

export { isMailConfigured } from "@/lib/mail/config";
