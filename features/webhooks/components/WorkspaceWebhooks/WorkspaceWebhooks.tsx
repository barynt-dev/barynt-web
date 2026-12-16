"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { PageHeader } from "@/components/ui/layout/PageHeader/PageHeader";
import { SettingsBody } from "@/components/ui/layout/SettingsList/SettingsList";
import {
  createWebhook,
  deleteWebhook,
  setWebhookEnabled,
  setWebhookProjects,
} from "@/features/webhooks/actions";
import type { WebhookRow, WebhooksView } from "@/features/webhooks/types";
import { useModal } from "@/lib/context";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { WebhookEvent } from "@/lib/webhooks/events";
import { EditProjectsModal } from "./EditProjectsModal";
import { type NewWebhookInput, NewWebhookModal } from "./NewWebhookModal";
import { WebhookCard } from "./WebhookCard";
import styles from "./workspaceWebhooks.module.scss";

interface Props extends WebhooksView {
  workspaceId: string;
}

/**
 * A workspace's webhook endpoints — sends a signed HTTP POST request
 * (`lib/webhooks/deliver.ts`) whenever a subscribed event happens in this
 * workspace's picked projects. Unlike API keys, these belong to the
 * workspace, not a person: an integration like a Slack or CI notification
 * is shared configuration, and it keeps working when its author leaves
 * (BARY-265).
 *
 * Structurally mirrors `AccountApiKeys` (create form, reveal-the-secret-
 * once) for the create/reveal shape; each webhook is a card
 * (`WebhookCard`) in the dashboard's look, and
 * `WorkspaceMembers`' `run()` wrapper for the row actions (enable/disable,
 * delete) that throw on failure rather than returning `{error}` — same
 * split as `setMemberRole`/`removeMember` there.
 */
export function WorkspaceWebhooks({
  workspaceId,
  webhooks,
  projects,
  mayPickAll,
}: Props) {
  const t = useTranslations();
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  const eventLabel: Record<WebhookEvent, string> = {
    "issue.created": t("webhooks.eventIssueCreated"),
    "issue.updated": t("webhooks.eventIssueUpdated"),
    "issue.deleted": t("webhooks.eventIssueDeleted"),
    "comment.created": t("webhooks.eventCommentCreated"),
    "view.created": t("webhooks.eventViewCreated"),
    "view.updated": t("webhooks.eventViewUpdated"),
    "view.deleted": t("webhooks.eventViewDeleted"),
  };

  const run = (action: () => Promise<unknown>, failure: string) =>
    startTransition(async () => {
      try {
        await action();
        setError("");
        router.refresh();
      } catch {
        setError(failure);
      }
    });

  const createHook = async (input: NewWebhookInput) => {
    const result = await createWebhook(workspaceId, input);
    if ("error" in result) return result.error;
    setError("");
    setCreatedSecret(result.secret);
    router.refresh();
    return null;
  };

  // A dialog from a tablet up, a bottom sheet on a phone.
  const openNewWebhook = () =>
    openModal(
      ({ close }) => (
        <NewWebhookModal
          close={close}
          sheet={isPhone}
          eventLabel={eventLabel}
          projects={projects}
          mayPickAll={mayPickAll}
          onCreate={createHook}
        />
      ),
      {
        ...(isPhone ? { placement: "bottom" as const } : {}),
        label: t("webhooks.newWebhook"),
      },
    );

  const openEditProjects = (hook: WebhookRow) =>
    openModal(
      ({ close }) => (
        <EditProjectsModal
          close={close}
          sheet={isPhone}
          url={hook.url}
          scope={hook.scope}
          projects={projects}
          mayPickAll={mayPickAll}
          onSave={async (pick) => {
            const result = await setWebhookProjects(hook.id, pick);
            if ("error" in result) return result.error;
            router.refresh();
            return null;
          }}
        />
      ),
      {
        ...(isPhone ? { placement: "bottom" as const } : {}),
        label: t("webhooks.projectsEditTitle"),
      },
    );

  const remove = async (id: string, hookUrl: string) => {
    const ok = await confirm({
      title: t("webhooks.deleteTitle", { url: hookUrl }),
      description: t("webhooks.deleteDesc"),
      confirmLabel: t("actions.delete"),
      cancelLabel: t("actions.cancel"),
      danger: true,
    });
    if (!ok) return;
    run(() => deleteWebhook(id), t("webhooks.deleteFailed"));
  };

  return (
    <>
      <PageHeader
        divider={false}
        title={t("webhooks.title")}
        description={t("webhooks.desc")}
        actions={
          !createdSecret && (
            <Button
              variant="primary"
              icon={<Icon icon="lucide:plus" width={15} />}
              onClick={openNewWebhook}
            >
              {t("webhooks.newWebhook")}
            </Button>
          )
        }
      />

      <SettingsBody>
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}

        {createdSecret && (
          <div className={styles.reveal}>
            <p className={styles.revealTitle}>{t("webhooks.createdTitle")}</p>
            <p className={styles.revealDesc}>{t("webhooks.createdDesc")}</p>
            <CopyField
              value={createdSecret}
              copyLabel={t("apiKeys.copyLabel")}
              copiedLabel={t("apiKeys.copiedLabel")}
            />
            <div className={styles.actions}>
              <Button variant="text" onClick={() => setCreatedSecret(null)}>
                {t("actions.close")}
              </Button>
            </div>
          </div>
        )}

        {webhooks.length > 0 ? (
          <ul className={styles.list} aria-label={t("webhooks.title")}>
            {webhooks.map((hook) => (
              <WebhookCard
                key={hook.id}
                hook={hook}
                eventLabel={eventLabel}
                pending={isPending}
                onToggle={(checked) =>
                  run(
                    () => setWebhookEnabled(hook.id, checked),
                    t("webhooks.toggleFailed"),
                  )
                }
                onDelete={() => remove(hook.id, hook.url)}
                onEditProjects={() => openEditProjects(hook)}
              />
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>{t("webhooks.empty")}</p>
        )}
      </SettingsBody>
    </>
  );
}
