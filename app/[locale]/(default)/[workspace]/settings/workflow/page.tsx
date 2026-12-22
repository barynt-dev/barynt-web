import { notFound } from "next/navigation";
import { WorkflowRules } from "@/features/workflow/components/WorkflowRules/WorkflowRules";
import { getWorkflowRulesView } from "@/features/workflow/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/** The workspace's workflow rules (BARY-285). */
export default async function WorkspaceWorkflowPage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await params;
  setCurrentWorkspaceId(workspace);

  const view = await getWorkflowRulesView(workspace);
  if (!view) notFound();

  return <WorkflowRules {...view} />;
}
