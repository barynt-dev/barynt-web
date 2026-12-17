"use client";

import { useTranslations } from "next-intl";
import type { WebhookEvent } from "@/lib/webhooks/events";

/** One label per webhook event, for the cards and the create dialog. */
export function useEventLabels(): Record<WebhookEvent, string> {
  const t = useTranslations("webhooks");
  return {
    "issue.created": t("eventIssueCreated"),
    "issue.updated": t("eventIssueUpdated"),
    "issue.deleted": t("eventIssueDeleted"),
    "comment.created": t("eventCommentCreated"),
    "view.created": t("eventViewCreated"),
    "view.updated": t("eventViewUpdated"),
    "view.deleted": t("eventViewDeleted"),
  };
}
