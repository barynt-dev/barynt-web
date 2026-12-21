import { notFound } from "next/navigation";
import { WorkflowSettings } from "@/features/workflow/components/WorkflowSettings/WorkflowSettings";
import { getWorkflowSettingsView } from "@/features/workflow/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/** The workspace's statuses, priorities and issue types (BARY-282). */
export default async function WorkspaceWorkflowPage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await params;
  setCurrentWorkspaceId(workspace);

  const view = await getWorkflowSettingsView(workspace);
  if (!view) notFound();

  return <WorkflowSettings {...view} workspaceId={workspace} />;
}
