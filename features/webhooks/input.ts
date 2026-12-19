import {
  checkWebhookUrl,
  WEBHOOK_URL_MESSAGES,
  type WebhookCreateError,
} from "@/features/webhooks/url";
import { allowedDestination } from "@/lib/webhooks/destination";
import { isWebhookEvent, type WebhookEvent } from "@/lib/webhooks/events";

/**
 * Checks what a create dialog sends — the address and the events — the same
 * way for workspace and personal webhooks. Returns the cleaned values or the
 * error to show in the form.
 */
export async function parseWebhookInput(input: {
  url: string;
  events: WebhookEvent[];
}): Promise<{ url: string; events: WebhookEvent[] } | WebhookCreateError> {
  // Not trusted from the dialog: the same check runs here (`checkWebhookUrl`).
  const checked = checkWebhookUrl(
    typeof input.url === "string" ? input.url : "",
  );
  if (!checked.ok)
    return {
      error: WEBHOOK_URL_MESSAGES[checked.problem],
      urlProblem: checked.problem,
    };
  const { url } = checked;

  const events = [
    ...new Set(Array.isArray(input.events) ? input.events : []),
  ].filter(isWebhookEvent);
  if (events.length === 0) return { error: "Select at least one event." };
  if (!(await allowedDestination(new URL(url))))
    return { error: WEBHOOK_URL_MESSAGES.private, urlProblem: "private" };
  return { url, events };
}
