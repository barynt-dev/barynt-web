import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { passkeyLoginEnabled } from "@/auth.config";
import { AppShell } from "@/components/ui/layout/AppShell/AppShell";
import { getMySecurity } from "@/features/account/queries";
import { PasskeyNudge } from "@/features/auth/components/PasskeyNudge/PasskeyNudge";
import { InstallCard } from "@/features/install/components/InstallCard/InstallCard";
import { GlobalUpdateBanner } from "@/features/issues/activity/UpdateBanner/GlobalUpdateBanner";
import { IssueChipLinks } from "@/features/issues/navigation/IssueChipLinks";
import { IssueOriginTracker } from "@/features/issues/navigation/IssueOriginTracker";
import { getCurrentWorkspace } from "@/features/workspaces/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";
import { accountPath } from "@/lib/nav";
import { canEnterWorkspace } from "@/lib/permissions";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string; workspace: string }>;
}) {
  const { locale, workspace: workspaceId } = await params;

  // Store the active workspace ID request-scoped so nested Server Components
  // can read it via getCurrentWorkspace() (analogous to the session).
  setCurrentWorkspaceId(workspaceId);

  const session = await getSession();
  if (!session) redirect(`/${locale}/login`);

  const workspace = await getCurrentWorkspace();
  if (!workspace) notFound();

  // A valid session isn't admission by itself: the workspace ID is in the URL,
  // so any signed-in person could type someone else's slug. `notFound` instead
  // of a redirect, so the workspace's existence doesn't reveal who's in it.
  // The queries below additionally check for themselves — this layout only
  // protects the pages beneath it.
  if (!(await canEnterWorkspace(session.userId, workspace.id))) notFound();

  const security = await getMySecurity();

  return (
    <AppShell>
      {passkeyLoginEnabled && security && security.passkeys.length === 0 && (
        <PasskeyNudge
          userId={session.userId}
          securityHref={accountPath(workspaceId, "security")}
        />
      )}
      <GlobalUpdateBanner workspaceId={workspace.id} />
      {/* Phone or tablet, second visit on: put Barynt on the home screen. */}
      <InstallCard />
      {/* Where each issue page was reached from, for its back arrow. */}
      <Suspense fallback={null}>
        <IssueOriginTracker />
        {/* Issue chips in rich text open the person's way, as a row does. */}
        <IssueChipLinks />
      </Suspense>
      {children}
    </AppShell>
  );
}
