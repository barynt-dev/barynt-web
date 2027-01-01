import { appBaseUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import {
  type MagicLinkEmailInput,
  magicLinkEmail,
} from "@/lib/mail/templates/magicLink";
import { signInNoAccountEmail } from "@/lib/mail/templates/signInNoAccount";
import type { MailContent } from "@/lib/mail/templates/types";

/**
 * Which mail a sign-in request gets (BARY-339) — called from the mail
 * provider's `sendVerificationRequest` (`auth.ts`), after Auth.js made the
 * token and set its cookies the same way for every address.
 *
 * A magic link, unless registration is closed and no account has the
 * address: clicking a link could only be refused then, so the mail says
 * there's no account instead — and carries no link. A deactivated account
 * still gets the link; the click is refused (`signIn` callback), so the
 * sign-in form tells nobody which accounts are deactivated either.
 *
 * The token Auth.js stored for an unknown address is dropped right away:
 * nothing can redeem it, and the table shouldn't collect addresses that
 * have no account.
 */
export async function signInMailFor(
  input: MagicLinkEmailInput,
  registrationOpen: boolean,
): Promise<MailContent> {
  if (!registrationOpen) {
    const holder = await db.user.findUnique({
      where: { email: input.to },
      select: { id: true },
    });
    if (!holder) {
      await db.verificationToken.deleteMany({
        where: { identifier: input.to },
      });
      return signInNoAccountEmail({ to: input.to, appUrl: appBaseUrl() });
    }
  }
  return magicLinkEmail(input);
}
