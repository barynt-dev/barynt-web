import { notFound } from "next/navigation";
import { enabledOAuthProviders, passkeyLoginEnabled } from "@/auth.config";
import { AccountSecurity } from "@/features/account/components/AccountSecurity/AccountSecurity";
import { getMySecurity } from "@/features/account/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";
import { isMailConfigured } from "@/lib/mail";
import { accountPath } from "@/lib/nav";

export const dynamic = "force-dynamic";

/** Password, sign-in address, sign-in methods. */
export default async function AccountSecurityPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ confirm?: string | string[] }>;
}) {
  const { workspace } = await params;
  const { confirm } = await searchParams;
  setCurrentWorkspaceId(workspace);

  const view = await getMySecurity();
  if (!view) notFound();

  return (
    <AccountSecurity
      {...view}
      // The path knows the workspace, the component doesn't — it gets it
      // ready-made, as everywhere else in the app.
      connectionsHref={accountPath(workspace, "connections")}
      securityHref={accountPath(workspace, "security")}
      hasOAuthProviders={enabledOAuthProviders.length > 0}
      passkeyLoginEnabled={passkeyLoginEnabled}
      mailConfigured={isMailConfigured()}
      // From the confirmation mail's link (BARY-351): only filled in, the
      // click on "Confirm" is the person's own.
      initialConfirmCode={
        typeof confirm === "string" ? confirm.slice(0, 16) : undefined
      }
    />
  );
}
