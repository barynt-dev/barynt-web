import { redirect } from "next/navigation";
import { getMyPreferences } from "@/features/account/queries";
import { StaleSession } from "@/features/auth/components/StaleSession";
import { startViewTarget } from "@/features/views/queries";
import { NoWorkspace } from "@/features/workspaces/components/NoWorkspace/NoWorkspace";
import { db } from "@/lib/db";
import { invitationPath } from "@/lib/invitations";
import { getSession } from "@/lib/session";
import { canCreateWorkspace, getSystemSettings } from "@/lib/system-settings";
import { joinWorkspaceAsMember } from "@/lib/user-provisioning";

export default async function LocaleRootPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  // Locale validation is handled by app/[locale]/layout.tsx (hasLocale → notFound).
  const { locale } = await params;

  const session = await getSession();
  if (!session) redirect(`/${locale}/login`);

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, onboardedAt: true, deactivatedAt: true },
  });
  if (!user) return <StaleSession />;
  // A deactivated account with a session from before enters nothing and
  // joins nothing — not the default workspace, not a new one (BARY-353).
  // Signed out, like an account that's gone.
  if (user.deactivatedAt) return <StaleSession />;

  // Just signed up themselves (passkey/magic link/OAuth), no account set up
  // yet — invited accounts already had this done at invitation time
  // (`onboardedAt` is set immediately there).
  if (!user.onboardedAt) redirect(`/${locale}/onboarding`);

  // Where this person wants to start. Everything but the workspace's own
  // start page lives right below it, so the target exists in any workspace
  // they can enter.
  const enter = async (workspaceId: string): Promise<never> => {
    const { startPage, startViewId } = await getMyPreferences();
    // A view (V7): only while it still exists and they still see it —
    // otherwise the workspace's start page, without a word.
    if (startPage === "view" && startViewId) {
      const target = await startViewTarget(startViewId);
      if (target) redirect(`/${locale}${target}`);
    }
    const section =
      startPage === "workspace" || startPage === "view" ? "" : `/${startPage}`;
    redirect(`/${locale}/${workspaceId}${section}`);
  };

  // A project guest — in a project, not in its workspace — enters through
  // that project (`canEnterWorkspace`, path 3), instead of a dead end or
  // the creation form. Joining the default workspace still comes first, as
  // it always has (BARY-337).
  const guestWorkspace = async () => {
    const row = await db.projectMember.findFirst({
      where: {
        userId: session.userId,
        project: {
          workspace: {
            suspended: false,
            // A pending invitation there closes the workspace to them.
            members: { none: { userId: session.userId, pending: true } },
          },
        },
      },
      select: { project: { select: { workspaceId: true } } },
    });
    return row?.project.workspaceId ?? null;
  };

  // Only a workspace they can enter: a suspended one or an invitation not
  // yet accepted would only end on "not found" (BARY-320).
  const membership = await db.workspaceMember.findFirst({
    where: {
      userId: session.userId,
      pending: false,
      workspace: { suspended: false },
    },
    select: { workspaceId: true },
  });

  if (membership) await enter(membership.workspaceId);

  // No membership, and workspace creation is off with a default configured
  // (`lib/system-settings.ts`) — join that workspace instead of sending the
  // account to a creation form it isn't allowed to use.
  const settings = await getSystemSettings();
  if (!canCreateWorkspace(settings) && settings.defaultWorkspaceId) {
    const defaultWorkspace = await db.workspace.findUnique({
      where: { id: settings.defaultWorkspaceId },
      select: { id: true, suspended: true },
    });
    if (defaultWorkspace && !defaultWorkspace.suspended) {
      // Invited there but not yet accepted (signed in without the link):
      // a second membership row would fail on its key (BARY-333). The
      // invitation is the way in — it sets `acceptedAt` and the role.
      const pending = await db.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: defaultWorkspace.id,
            userId: session.userId,
          },
        },
        select: { pending: true },
      });
      if (pending) {
        const invitation = await db.invitation.findFirst({
          where: {
            userId: session.userId,
            workspaceId: defaultWorkspace.id,
            acceptedAt: null,
            expires: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
          select: { token: true },
        });
        if (invitation)
          redirect(`/${locale}${invitationPath(invitation.token)}`);
        const guest = await guestWorkspace();
        if (guest) await enter(guest);
        return <NoWorkspace />;
      }
      await joinWorkspaceAsMember(db, {
        workspaceId: defaultWorkspace.id,
        userId: session.userId,
      });
      redirect(`/${locale}/${defaultWorkspace.id}`);
    }
    // The default is suspended or gone, and creating one is off:
    // `/create-workspace` would only send the account back here (BARY-320).
    const guest = await guestWorkspace();
    if (guest) await enter(guest);
    return <NoWorkspace />;
  }

  // Free to make a workspace, but already a guest in one: their project
  // first, the form is still in the workspace switcher.
  const guest = await guestWorkspace();
  if (guest) await enter(guest);

  redirect(`/${locale}/create-workspace`);
}
