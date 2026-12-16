import type { WebhookEvent } from "@/lib/webhooks/events";
import type { WebhookReach } from "@/lib/webhooks/reach";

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
  /** Who set it up — it only ever carries what this person can read. */
  creatorName: string;
  /** How much of the workspace it hears about, with its creator's rights
   *  as of now (BARY-249). */
  reach: WebhookReach;
}

export interface WebhooksView {
  webhooks: WebhookRow[];
}
