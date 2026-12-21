import { notFound } from "next/navigation";
import { WorkflowSettings } from "@/features/workflow/components/WorkflowSettings/WorkflowSettings";
import { getWorkflowSettingsView } from "@/features/workflow/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/** The workspace's priorities — like its labels, one page per kind (BARY-282). */
export default async function WorkspacePrioritiesPage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await params;
  setCurrentWorkspaceId(workspace);

  const view = await getWorkflowSettingsView(workspace);
  if (!view) notFound();

  return <WorkflowSettings {...view} kind="priority" workspaceId={workspace} />;
}
