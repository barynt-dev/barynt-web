"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  DEFAULT_ISSUE_DETAIL_ARRANGEMENT,
  type IssueDetailArrangement,
  type IssueLayoutField,
  placeIssueField,
} from "@/features/issues/detail-layout";
import {
  loadIssueDetailArrangement,
  saveIssueDetailArrangement,
  saveIssueLayoutTemplate,
} from "@/features/issues/detail-layout-actions";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useModal } from "@/lib/context";
import { useUI } from "@/lib/ui-store";
import styles from "./issueDetail.module.scss";

export function useIssueArrangement(projectId: string) {
  const [loaded, setLoaded] = useState<{
    projectId: string;
    data: NonNullable<Awaited<ReturnType<typeof loadIssueDetailArrangement>>>;
  }>();
  const [edit, setEdit] = useState<{
    projectId: string;
    draft: IssueDetailArrangement;
  }>();
  const [pending, startTransition] = useTransition();
  const t = useTranslations("issueLayout");
  const { toast } = useUI();

  useEffect(() => {
    let current = true;
    loadIssueDetailArrangement(projectId)
      .then((data) => {
        if (current && data) setLoaded({ projectId, data });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [projectId]);

  const data = loaded?.projectId === projectId ? loaded.data : null;
  const saved = data?.arrangement ?? null;
  const draft = edit?.projectId === projectId ? edit.draft : null;
  const original = saved ?? DEFAULT_ISSUE_DETAIL_ARRANGEMENT;
  return {
    data,
    draft,
    saved,
    arrangement: draft ?? saved,
    dirty: draft !== null && JSON.stringify(draft) !== JSON.stringify(original),
    pending,
    change: (
      update: (current: IssueDetailArrangement) => IssueDetailArrangement,
    ) =>
      setEdit((previous) => ({
        projectId,
        draft: update(
          previous?.projectId === projectId ? previous.draft : original,
        ),
      })),
    discard: () =>
      setEdit((previous) =>
        previous?.projectId === projectId ? undefined : previous,
      ),
    save: (arrangement: IssueDetailArrangement | null) =>
      startTransition(async () => {
        try {
          if (await saveIssueDetailArrangement(projectId, arrangement)) {
            setLoaded((previous) =>
              previous?.projectId === projectId
                ? { projectId, data: { ...previous.data, arrangement } }
                : previous,
            );
            setEdit((previous) =>
              previous?.projectId === projectId ? undefined : previous,
            );
            return;
          }
        } catch {
          // Leave the draft available for another attempt.
        }
        toast(t("saveError"));
      }),
    async publish(
      name: string,
      scope: "project" | "workspace",
      layout: IssueDetailArrangement,
    ) {
      if (!(await saveIssueLayoutTemplate(projectId, { name, scope, layout })))
        return false;
      const fresh = await loadIssueDetailArrangement(projectId);
      if (fresh)
        setLoaded((previous) =>
          previous?.projectId === projectId
            ? { projectId, data: fresh }
            : previous,
        );
      toast(t("templateSaved"));
      return true;
    },
  };
}

export type IssueArrangementEditor = ReturnType<typeof useIssueArrangement>;

export function useIssueLayoutFieldLabel() {
  const t = useTranslations();
  return (key: IssueLayoutField) =>
    key === "attachments" || key === "relations"
      ? t(`${key}.title`)
      : t(`fields.${key}`);
}

export function IssueLayoutButton({
  layout,
}: {
  layout: IssueArrangementEditor;
}) {
  const t = useTranslations("issueLayout");
  if (!layout.data || layout.draft) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={<Icon icon="lucide:layout-template" width={15} />}
      aria-label={t("edit")}
      title={t("edit")}
      onClick={() => layout.change((current) => current)}
    />
  );
}

export function IssueLayoutToolbar({
  layout,
  visibleFields,
}: {
  layout: IssueArrangementEditor;
  visibleFields: Set<DetailFieldKey>;
}) {
  const t = useTranslations();
  const fieldLabel = useIssueLayoutFieldLabel();
  const { openModal } = useModal();
  const { data, draft } = layout;
  if (!draft || !data) return null;
  const removed = draft.fields.filter(
    ({ key, area }) =>
      area === "hidden" && (key === "details" || visibleFields.has(key)),
  );
  return (
    <div className={styles.layoutToolbar}>
      {layout.dirty && (
        <span className={styles.layoutBadge} role="status">
          {t("views.unsaved")}
        </span>
      )}
      <label>
        <span>{t("issueLayout.addField")}</span>
        <select
          aria-label={t("issueLayout.addField")}
          value=""
          disabled={layout.pending}
          onChange={(event) => {
            const key = removed.find(
              (field) => field.key === event.target.value,
            )?.key;
            if (key)
              layout.change((current) => placeIssueField(current, key, "main"));
          }}
        >
          <option value="" disabled>
            {t("issueLayout.chooseField")}
          </option>
          {removed.map(({ key }) => (
            <option key={key} value={key}>
              {fieldLabel(key)}
            </option>
          ))}
        </select>
      </label>
      <Button
        size="sm"
        variant="outline"
        disabled={layout.pending || draft.tabs.length >= 8}
        onClick={() =>
          openModal(({ close }) => (
            <IssueLayoutNameDialog
              title={t("issueLayout.addTab")}
              nameLabel={t("issueLayout.tabName")}
              maxLength={40}
              close={close}
              onSave={async (title) => {
                layout.change((current) => ({
                  ...current,
                  tabs: [
                    ...current.tabs,
                    { id: `tab-${crypto.randomUUID()}`, title },
                  ],
                }));
                return true;
              }}
            />
          ))
        }
      >
        {t("issueLayout.addTab")}
      </Button>
      {data.templates.length > 0 && (
        <select
          aria-label={t("issueLayout.useTemplate")}
          value=""
          disabled={layout.pending}
          onChange={(event) => {
            const template = data.templates.find(
              ({ id }) => id === event.target.value,
            );
            if (template) layout.change(() => template.layout);
          }}
        >
          <option value="" disabled>
            {t("issueLayout.useTemplate")}
          </option>
          {data.templates.map(({ id, name, projectId }) => (
            <option key={id} value={id}>
              {name} (
              {t(projectId ? "issueLayout.project" : "issueLayout.workspace")})
            </option>
          ))}
        </select>
      )}
      {layout.saved && (
        <Button
          size="sm"
          variant="ghost"
          disabled={layout.pending}
          onClick={() => layout.save(null)}
        >
          {t("issueLayout.reset")}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={layout.pending}
        onClick={layout.discard}
      >
        {t(layout.dirty ? "views.discard" : "actions.close")}
      </Button>
      {layout.dirty && (
        <>
          {(data.projectAdmin || data.workspaceAdmin) && (
            <Button
              size="sm"
              variant="outline"
              disabled={layout.pending}
              onClick={() =>
                openModal(({ close }) => (
                  <IssueLayoutNameDialog
                    title={t("issueLayout.saveTemplate")}
                    nameLabel={t("issueLayout.templateName")}
                    maxLength={80}
                    close={close}
                    scopes={[
                      ...(data.projectAdmin ? ["project" as const] : []),
                      ...(data.workspaceAdmin ? ["workspace" as const] : []),
                    ]}
                    onSave={(name, scope) => layout.publish(name, scope, draft)}
                  />
                ))
              }
            >
              {t("issueLayout.saveTemplate")}
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={layout.pending}
            onClick={() => layout.save(draft)}
          >
            {t("issueLayout.save")}
          </Button>
        </>
      )}
    </div>
  );
}

function IssueLayoutNameDialog({
  title,
  nameLabel,
  maxLength,
  scopes,
  close,
  onSave,
}: {
  title: string;
  nameLabel: string;
  maxLength: number;
  scopes?: ("project" | "workspace")[];
  close: () => void;
  onSave: (name: string, scope: "project" | "workspace") => Promise<boolean>;
}) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [scope, setScope] = useState(scopes?.[0] ?? "project");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Modal compact>
      <ModalHeader
        title={title}
        onClose={close}
        closeLabel={t("actions.close")}
      />
      <ModalBody className={styles.layoutName}>
        <label>
          {nameLabel}
          <input
            value={name}
            maxLength={maxLength}
            disabled={pending}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {scopes && (
          <label>
            {t("issueLayout.templateScope")}
            <select
              value={scope}
              disabled={pending}
              onChange={(event) =>
                setScope(
                  event.target.value === "workspace" ? "workspace" : "project",
                )
              }
            >
              {scopes.map((item) => (
                <option key={item} value={item}>
                  {t(`issueLayout.${item}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{t("issueLayout.saveError")}</p>}
      </ModalBody>
      <ModalFooter>
        <Button
          size="sm"
          variant="primary"
          disabled={pending || !name.trim()}
          onClick={() =>
            startTransition(async () => {
              try {
                if (await onSave(name.trim(), scope)) {
                  close();
                  return;
                }
              } catch {
                // Keep the form open for a retry.
              }
              setError(true);
            })
          }
        >
          {t("actions.save")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
