import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  enabledOAuthProviders,
  oidcProviderName,
  passkeyLoginEnabled,
  passkeyRegistrationEnabled,
  registrationEnabled,
} from "@/auth.config";
import { Button } from "@/components/ui/atoms/Button/Button";
import { logout } from "@/features/auth/actions";
import { AuthCard } from "@/features/auth/components/AuthCard/AuthCard";
import { LoginForm } from "@/features/auth/components/LoginForm/LoginForm";
import { db } from "@/lib/db";
import { loginCallback } from "@/lib/login-callback";
import { isMailConfigured } from "@/lib/mail/send";
import { getSession } from "@/lib/session";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl: raw, error } = await searchParams;
  const callbackUrl = loginCallback(raw);

  // Already signed in? Then away from the login page to the target page.
  // Without the session check, a redirect loop with the proxy would result.
  // Except to say why a magic link was refused (BARY-330): that browser may
  // well be signed in to some other account.
  const session = await getSession();
  if (session && error !== "UnconfirmedEmail") redirect(callbackUrl ?? "/");

  // Signed in elsewhere: a passkey or provider sign-in is refused while that
  // session lasts, so sign-out comes first.
  if (session) {
    const t = await getTranslations();
    return (
      <AuthCard
        title={t("login.signInTitle")}
        subtitle={t("login.unconfirmedEmailSignedIn")}
        extra={
          <form action={logout}>
            <Button type="submit" variant="primary" size="lg" full>
              {t("nav.signOut")}
            </Button>
          </form>
        }
      >
        {null}
      </AuthCard>
    );
  }

  if (!(await db.user.findFirst({ select: { id: true } }))) {
    const t = await getTranslations("login");
    return (
      <AuthCard title={t("setupTitle")}>
        <p>{t("setupPending")}</p>
      </AuthCard>
    );
  }

  // `error` comes from next-auth's own error redirect (`auth.config.ts`'s
  // `pages.error`) — e.g. an expired or already-used magic-link code,
  // redeemed via the code path on this page. `AccessDenied` is what the
  // `signIn` callback in `auth.ts` produces for a blocked new-account
  // creation (`AUTH_REGISTRATION_ENABLED=false`) or a deactivated account;
  // `UnconfirmedEmail` a magic link to an old provider account's address
  // nothing confirmed yet (BARY-330, `lib/magic-link-claim.ts`).
  let initialError: string | undefined;
  if (error) {
    const t = await getTranslations("login");
    initialError =
      error === "Verification"
        ? t("codeInvalid")
        : error === "AccessDenied"
          ? t("accessDenied")
          : error === "UnconfirmedEmail"
            ? t("unconfirmedEmail")
            : t("signInError");
  }

  return (
    <LoginForm
      callbackUrl={callbackUrl}
      oauthProviders={enabledOAuthProviders}
      oidcLabel={oidcProviderName}
      mailConfigured={isMailConfigured()}
      passkeyLoginEnabled={passkeyLoginEnabled}
      passkeyRegistrationEnabled={
        passkeyRegistrationEnabled && registrationEnabled
      }
      initialError={initialError}
    />
  );
}
