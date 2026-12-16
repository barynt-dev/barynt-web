import "server-only";
import { getIssueUnchecked } from "@/features/api-v1/queries";
import type { WebhookEventInput } from "@/lib/webhooks/deliver";

/**
 * An `issue.*` event for `fireWebhookEvent`: the issue in its API shape,
 * built per webhook with its creator's eyes, so a parent, sub-issue or
 * relation in a project they can't see stays out of the payload (BARY-249).
 * Only fetched when a webhook actually gets it. Carries the issue for a
 * personal webhook's "only mine" filter (BARY-266).
 */
export function issueWebhook(
  issueId: string,
  projectId: string,
): WebhookEventInput {
  return {
    projectId,
    payload: {
      // The issue itself is checked too, against the project it's in now:
      // it may have moved between the event and this fetch.
      build: async (canView) => {
        const issue = await getIssueUnchecked(issueId, canView);
        if (!issue || !(await canView(issue.project.id))) return null;
        return issue;
      },
    },
    issue: { issueId },
  };
}
