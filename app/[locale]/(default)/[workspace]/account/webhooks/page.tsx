import { notFound } from "next/navigation";
import { AccountWebhooks } from "@/features/webhooks/components/AccountWebhooks/AccountWebhooks";
import { getMyPersonalWebhooks } from "@/features/webhooks/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

/** Your own webhooks in this workspace (BARY-266). */
export default async function AccountWebhooksPage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await params;
  setCurrentWorkspaceId(workspace);

  const view = await getMyPersonalWebhooks(workspace);
  if (!view) notFound();

  return <AccountWebhooks {...view} workspaceId={workspace} />;
}
