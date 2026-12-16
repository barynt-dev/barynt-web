import type { WebhookEvent } from "@/lib/webhooks/events";

/** A project as the webhook UI shows it: a name with its colour. */
export interface WebhookProjectRef {
  id: string;
  name: string;
  color: string;
}

/**
 * Which projects a webhook gets events from, as the viewer may see it
 * (BARY-265): every project, or the picked ones — of which the viewer only
 * learns the names they can see themselves, the rest is a count. `legacy`
 * is a webhook from before BARY-265 not yet moved (it still goes by its
 * creator's rights, until the next start).
 */
export type WebhookScopeView =
  | { kind: "all" }
  | { kind: "some"; projects: WebhookProjectRef[]; hidden: number }
  | { kind: "legacy" };

/** A workspace's webhook endpoint. Never carries the secret — that's only
 *  ever returned once, at creation (`createWebhook`). */
export interface WebhookRow {
  id: string;
  url: string;
  events: WebhookEvent[];
  enabled: boolean;
  createdAt: Date;
  lastDeliveryAt: Date | null;
  lastDeliveryStatus: number | null;
  lastDeliveryError: string | null;
  /** Who set it up — shown for reference; it no longer decides what the
   *  webhook gets (BARY-265). */
  creatorName: string;
  scope: WebhookScopeView;
}

export interface WebhooksView {
  webhooks: WebhookRow[];
  /** The projects the viewer may pick for a webhook, by name. */
  projects: WebhookProjectRef[];
  /** Whether "all projects" is theirs to give: they see every project. */
  mayPickAll: boolean;
}
