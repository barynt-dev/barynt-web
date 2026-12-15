import { notFound, redirect } from "next/navigation";
import { getMyPreferences } from "@/features/account/queries";
import { projectLandingHref } from "@/features/projects/landing";
import { getNavViews } from "@/features/views/queries";
import { getWorkspaceProjects } from "@/features/workspaces/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/**
 * "Open the project" (`projectStartPath`): sends on to where the person
 * lands in it — the start view they marked for it, else their
 * `projectLanding` (BARY-239). Every link that means the project rather
 * than its board leads here, so the start view opens wherever the project
 * is opened from, not only from the sidebar.
 */
export default async function ProjectStartPage({
  params,
}: {
  params: Promise<{ locale: string; workspace: string; projectSlug: string }>;
}) {
  const { locale, workspace, projectSlug } = await params;
  setCurrentWorkspaceId(workspace);

  const projects = await getWorkspaceProjects();
  const project = projects.find((p) => p.slug === projectSlug);
  if (!project) notFound();

  const [{ projectLanding }, navViews] = await Promise.all([
    getMyPreferences(),
    getNavViews(workspace),
  ]);
  const startView = navViews.find(
    (v) => v.projectId === project.id && v.startView,
  );
  redirect(
    `/${locale}${projectLandingHref(workspace, project.slug, projectLanding, startView?.slug ?? null)}`,
  );
}
