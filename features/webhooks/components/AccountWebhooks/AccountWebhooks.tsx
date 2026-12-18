"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { PageHeader } from "@/components/ui/layout/PageHeader/PageHeader";
import { SettingsBody } from "@/components/ui/layout/SettingsList/SettingsList";
import {
  createPersonalWebhook,
  deletePersonalWebhook,
  setPersonalWebhookEnabled,
  setPersonalWebhookOnlyMine,
} from "@/features/webhooks/personal-actions";
import type {
  PersonalWebhookRow,
  PersonalWebhooksView,
} from "@/features/webhooks/types";
import { useModal } from "@/lib/context";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { EditFilterModal } from "../WorkspaceWebhooks/EditFilterModal";
import {
  type NewWebhookInput,
  NewWebhookModal,
} from "../WorkspaceWebhooks/NewWebhookModal";
import { SecretReveal } from "../WorkspaceWebhooks/SecretReveal";
import { useEventLabels } from "../WorkspaceWebhooks/useEventLabels";
import { WebhookCard } from "../WorkspaceWebhooks/WebhookCard";
import cardStyles from "../WorkspaceWebhooks/webhookCard.module.scss";
import styles from "../WorkspaceWebhooks/workspaceWebhooks.module.scss";

interface Props extends PersonalWebhooksView {
  workspaceId: string;
}

/**
 * Your own webhooks in this workspace (Account → Developer, BARY-266). They
 * deliver what you can see yourself — every time afresh — optionally only
 * what concerns you. The same cards and dialogs as the workspace's
 * webhooks; instead of projects, the footer shows the filter.
 */
export function AccountWebhooks({
  workspaceId,
  workspaceName,
  webhooks,
  mayCreate,
}: Props) {
  const t = useTranslations();
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const eventLabel = useEventLabels();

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
    const result = await createPersonalWebhook(workspaceId, {
      url: input.url,
      events: input.events,
      onlyMine: input.onlyMine,
    });
    if ("error" in result) return result;
    setError("");
    setCreatedSecret(result.secret);
    router.refresh();
    return null;
  };

  const sheetOptions = (label: string) => ({
    ...(isPhone ? { placement: "bottom" as const } : {}),
    label,
  });

  const openNew = () =>
    openModal(
      ({ close }) => (
        <NewWebhookModal
          close={close}
          sheet={isPhone}
          eventLabel={eventLabel}
          scope={{ kind: "personal" }}
          onCreate={createHook}
        />
      ),
      sheetOptions(t("webhooks.newWebhook")),
    );

  const openFilter = (hook: PersonalWebhookRow) =>
    openModal(
      ({ close }) => (
        <EditFilterModal
          close={close}
          sheet={isPhone}
          url={hook.url}
          onlyMine={hook.onlyMine}
          onSave={async (onlyMine) => {
            try {
              await setPersonalWebhookOnlyMine(hook.id, onlyMine);
            } catch {
              return t("webhooks.filterFailed");
            }
            router.refresh();
            return null;
          }}
        />
      ),
      sheetOptions(t("webhooks.filterEditTitle")),
    );

  const remove = async (hook: PersonalWebhookRow) => {
    const ok = await confirm({
      title: t("webhooks.deleteTitle", { url: hook.url }),
      description: t("webhooks.deleteDesc"),
      confirmLabel: t("actions.delete"),
      cancelLabel: t("actions.cancel"),
      danger: true,
    });
    if (!ok) return;
    run(() => deletePersonalWebhook(hook.id), t("webhooks.deleteFailed"));
  };

  return (
    <>
      <PageHeader
        divider={false}
        title={t("webhooks.title")}
        description={t("webhooks.personalDesc", { workspace: workspaceName })}
        actions={
          mayCreate &&
          !createdSecret && (
            <Button
              variant="primary"
              icon={<Icon icon="lucide:plus" width={15} />}
              onClick={openNew}
            >
              {t("webhooks.newWebhook")}
            </Button>
          )
        }
      />

      <SettingsBody>
        {!mayCreate && (
          <p className={styles.notice}>
            <Icon icon="lucide:info" width={14} aria-hidden />
            {t("webhooks.personalNotAllowed")}
          </p>
        )}

        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}

        {createdSecret && (
          <SecretReveal
            secret={createdSecret}
            onClose={() => setCreatedSecret(null)}
          />
        )}

        {webhooks.length > 0 ? (
          <ul className={styles.list} aria-label={t("webhooks.title")}>
            {webhooks.map((hook) => (
              <WebhookCard
                key={hook.id}
                hook={hook}
                eventLabel={eventLabel}
                pending={isPending}
                lock={
                  hook.suspended
                    ? {
                        label: t("webhooks.suspended"),
                        hint: t("webhooks.suspendedHint"),
                      }
                    : undefined
                }
                onToggle={(checked) =>
                  run(
                    () => setPersonalWebhookEnabled(hook.id, checked),
                    t("webhooks.toggleFailed"),
                  )
                }
                onDelete={() => remove(hook)}
                footer={
                  <Button
                    variant="ghost"
                    size="sm"
                    textAlign="left"
                    type="button"
                    className={cardStyles.projects}
                    disabled={isPending}
                    onClick={() => openFilter(hook)}
                    aria-label={t("webhooks.filterEdit", { url: hook.url })}
                    icon={
                      <Icon
                        icon={
                          hook.onlyMine ? "lucide:user-round" : "lucide:eye"
                        }
                        width={13}
                        className={cardStyles.projectsIcon}
                        aria-hidden
                      />
                    }
                  >
                    {hook.onlyMine
                      ? t("webhooks.filterMine")
                      : t("webhooks.filterAll")}
                    <Icon
                      icon="lucide:pencil"
                      width={12}
                      className={cardStyles.editIcon}
                      aria-hidden
                    />
                  </Button>
                }
              />
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>
            {mayCreate
              ? t("webhooks.personalEmpty")
              : t("webhooks.personalEmptyLocked")}
          </p>
        )}
      </SettingsBody>
    </>
  );
}
