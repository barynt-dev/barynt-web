import { escapeHtml } from "@/lib/mail/templates/html";
import { renderLayout } from "@/lib/mail/templates/layout";
import type { MailContent } from "@/lib/mail/templates/types";

export interface SignInNoAccountEmailInput {
  to: string;
  /** The installation's address, to say where someone tried to sign in. */
  appUrl: string;
}

/**
 * What an address with no account gets instead of a magic link while
 * registration is closed (BARY-339).
 *
 * Not a courtesy: it makes the sign-in form's answer the same for every
 * address. A registered one gets a real send, so an unknown one gets a real
 * send too — to the same recipient, through the same SMTP server. Whether
 * that server refuses it (down, quota, sender policy, this mailbox), the form
 * says so for both alike, and "is there an account?" can't be read off it.
 *
 * Picked by `signInMailFor` (`lib/sign-in-mail.ts`) inside Auth.js's
 * `sendVerificationRequest`, so both take the very same path up to the send.
 * Like the magic link, no `TemplateOverride`: sent from the sign-in flow,
 * not `lib/mail/index.ts`, and the wording is part of that guarantee.
 */
export function signInNoAccountEmail(
  input: SignInNoAccountEmailInput,
): MailContent {
  const host = hostOf(input.appUrl);
  const heading = "No Barynt account for this address";
  const introText = `Someone asked for a sign-in link to Barynt at ${host} with this email address. There is no account for it, and this installation only lets invited people in.`;
  const nextText =
    "If that was you, ask an administrator there for an invitation.";

  const html = renderLayout({
    preheader: introText,
    heading,
    bodyHtml: `
    <p style="margin: 0;">${escapeHtml(introText)}</p>
    <p style="margin: 12px 0 0;">${escapeHtml(nextText)}</p>`,
    footnoteHtml:
      "Didn't ask for this? Then ignore this email — nothing was created and nothing changes.",
    recipientEmail: input.to,
  });

  const text = [heading, "", introText, "", nextText].join("\n");

  return { subject: "No Barynt account for this address", html, text };
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
