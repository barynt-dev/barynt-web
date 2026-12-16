import { isWebhookEvent, type WebhookEvent } from "@/lib/webhooks/events";

/**
 * Checks what a create dialog sends — the address and the events — the same
 * way for workspace and personal webhooks. Returns the cleaned values or the
 * error to show in the form.
 */
export function parseWebhookInput(input: {
  url: string;
  events: WebhookEvent[];
}): { url: string; events: WebhookEvent[] } | { error: string } {
  const url = input.url.trim();
  if (!url) return { error: "URL is required." };
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { error: "The URL must start with http:// or https://." };
    }
  } catch {
    return { error: "Enter a valid URL." };
  }

  const events = [...new Set(input.events)].filter(isWebhookEvent);
  if (events.length === 0) return { error: "Select at least one event." };
  return { url, events };
}
