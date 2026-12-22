import { notFound } from "next/navigation";
import { WorkflowRules } from "@/features/workflow/components/WorkflowRules/WorkflowRules";
import { getWorkflowRulesView } from "@/features/workflow/queries";
import { getWorkspaceProjects } from "@/features/workspaces/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/** A project's workflow rules (BARY-285): the workspace's apply, and the
 *  project adds its own. */
export default async function ProjectWorkflowPage({
  params,
}: {
  params: Promise<{ workspace: string; projectSlug: string }>;
}) {
  const { workspace, projectSlug } = await params;
  setCurrentWorkspaceId(workspace);

  const projects = await getWorkspaceProjects();
  const project = projects.find((p) => p.slug === projectSlug);
  if (!project) notFound();

  const view = await getWorkflowRulesView(workspace, project.id);
  if (!view) notFound();

  return <WorkflowRules {...view} />;
}
