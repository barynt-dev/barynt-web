import { escapeHtml } from "@/lib/mail/templates/html";
import { ACCENT_SOFT, renderLayout } from "@/lib/mail/templates/layout";
import {
  resolveText,
  type TemplateOverride,
} from "@/lib/mail/templates/override";
import type { MailContent } from "@/lib/mail/templates/types";

export interface EmailVerificationInput {
  to: string;
  firstName: string;
  /** The verification URL, token included — the caller builds it, this
   *  file knows nothing about the token format. */
  verifyUrl: string;
  /** Alternative to clicking the button: typed in on the security page
   *  (`confirmEmail`, BARY-351). */
  code?: string;
  /** For the hint text under the button — without it, the text stays
   *  unspecific, rather than claiming a deadline that doesn't exist (yet). */
  expiresInHours?: number;
}

/**
 * For confirming the account's own address (BARY-351): sent by
 * `sendEmailConfirmation` with the code from `lib/email-confirmation.ts`
 * and a link to the security page that fills it in. This template only
 * accepts the finished URL and code, analogous to `invitationEmail`.
 */
const hours = (n: number) => (n === 1 ? "1 hour" : `${n} hours`);

export function emailVerificationEmail(
  input: EmailVerificationInput,
  override?: TemplateOverride,
): MailContent {
  const placeholders = { firstName: input.firstName };

  const subject = resolveText(
    "Confirm your email address",
    override?.subject,
    placeholders,
  );
  const heading = resolveText(
    "Please confirm your email address",
    override?.heading,
    placeholders,
  );
  const introText = resolveText(
    "Confirm that this address belongs to your Barynt account. Enter the code below under Account → Security, or open the button's link — it fills the code in there for you.",
    override?.bodyText,
    placeholders,
  );

  const codeHtml = input.code
    ? `
    <p style="margin: 16px 0 8px; color: #6b6b6b;">Or enter this code in the app:</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: ${ACCENT_SOFT}; border-radius: 8px;">
      <tr>
        <td style="padding: 16px; text-align: center; font-family: monospace; font-size: 22px; font-weight: 700; letter-spacing: 0.3em;">
          ${escapeHtml(input.code)}
        </td>
      </tr>
    </table>`
    : "";

  const bodyHtml = `
    <p style="margin: 0;">${escapeHtml(introText)}</p>
    ${codeHtml}`;

  const footnoteHtml = input.expiresInHours
    ? `The link${input.code ? " and code are" : " is"} valid for ${hours(input.expiresInHours)}. After that, you can simply request a new confirmation in the app.`
    : "This address was added without your doing? Ignore this email — the account will then stay unconfirmed.";

  const html = renderLayout({
    preheader: introText,
    heading: escapeHtml(heading),
    bodyHtml,
    ctaLabel: "Confirm email",
    ctaUrl: input.verifyUrl,
    footnoteHtml,
    recipientEmail: input.to,
  });

  const text = [
    heading,
    "",
    introText,
    "",
    `Confirm email: ${input.verifyUrl}`,
    ...(input.code ? [`Code: ${input.code}`] : []),
    "",
    input.expiresInHours
      ? `Valid for ${hours(input.expiresInHours)}.`
      : "If this wasn't you, you can ignore this email.",
  ].join("\n");

  return { subject, html, text };
}
