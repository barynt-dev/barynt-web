import { notFound } from "next/navigation";
import { WorkflowSettings } from "@/features/workflow/components/WorkflowSettings/WorkflowSettings";
import { getWorkflowSettingsView } from "@/features/workflow/queries";
import { getWorkspaceProjects } from "@/features/workspaces/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/**
 * A project's issue types (BARY-283): which of the workspace's it offers, and
 * its own — like its labels.
 */
export default async function ProjectIssueTypesPage({
  params,
}: {
  params: Promise<{ workspace: string; projectSlug: string }>;
}) {
  const { workspace, projectSlug } = await params;
  setCurrentWorkspaceId(workspace);

  const projects = await getWorkspaceProjects();
  const project = projects.find((p) => p.slug === projectSlug);
  if (!project) notFound();

  const view = await getWorkflowSettingsView(workspace, project.id);
  if (!view) notFound();

  return (
    <WorkflowSettings
      {...view}
      kind="type"
      workspaceId={workspace}
      projectId={project.id}
    />
  );
}
