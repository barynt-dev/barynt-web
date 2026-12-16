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

/** What a webhook card shows of any webhook, workspace or personal: the
 *  address, the events and the last delivery. Never carries the secret —
 *  that's only ever returned once, at creation. */
export interface WebhookCardData {
  id: string;
  url: string;
  events: WebhookEvent[];
  enabled: boolean;
  lastDeliveryAt: Date | null;
  lastDeliveryStatus: number | null;
  lastDeliveryError: string | null;
}

/** A workspace's webhook endpoint. */
export interface WebhookRow extends WebhookCardData {
  createdAt: Date;
  /** Who set it up — shown for reference; it no longer decides what the
   *  webhook gets (BARY-265). */
  creatorName: string;
  scope: WebhookScopeView;
}

/** One of your own webhooks (Account → Developer, BARY-266). */
export interface PersonalWebhookRow extends WebhookCardData {
  /** Only events about issues that concern you. */
  onlyMine: boolean;
  /** Blocked by a workspace admin: delivers nothing, and only they lift it. */
  suspended: boolean;
}

export interface PersonalWebhooksView {
  webhooks: PersonalWebhookRow[];
  /** Whether your role here lets you set one up (`webhook.personal`). */
  mayCreate: boolean;
  workspaceName: string;
}

/**
 * Someone's personal webhook, as a workspace admin sees it in the
 * workspace's list: whose it is and how it's doing — not where it sends
 * (no address, no error text that could name the host).
 */
export interface PersonalWebhookSummary {
  id: string;
  owner: { name: string; color: string };
  /** The owner can no longer enter the workspace: it delivers nothing. */
  ownerGone: boolean;
  /** The owner's role no longer allows personal webhooks: it delivers
   *  nothing either. */
  notAllowed: boolean;
  eventCount: number;
  onlyMine: boolean;
  enabled: boolean;
  suspended: boolean;
  lastDeliveryAt: Date | null;
  lastDeliveryStatus: number | null;
}

export interface WebhooksView {
  webhooks: WebhookRow[];
  /** The projects the viewer may pick for a webhook, by name. */
  projects: WebhookProjectRef[];
  /** Whether "all projects" is theirs to give: they see every project. */
  mayPickAll: boolean;
  /** The members' personal webhooks, summed up (BARY-266). */
  personal: PersonalWebhookSummary[];
}
