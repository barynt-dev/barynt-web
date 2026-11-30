"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  DEFAULT_ISSUE_LAYOUT,
  type IssueLayout,
  type IssueLayoutFieldKind,
  isIssueLayoutFieldVisible,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  normalizeIssuePropertyGroups,
  restoreIssueLayoutField,
  sameIssueLayout,
} from "@/features/issues/issue-layout";
import {
  loadIssueLayout,
  saveIssueLayout,
} from "@/features/issues/issue-layout-actions";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useUI } from "@/lib/ui-store";
import styles from "./issueDetail.module.scss";

export function useIssueLayout(projectId: string) {
  const t = useTranslations("issueLayout");
  const { toast } = useUI();
  const [stored, setStored] = useState<{
    projectId: string;
    result: NonNullable<Awaited<ReturnType<typeof loadIssueLayout>>>;
  }>();
  const [edited, setEdited] = useState<{
    projectId: string;
    layout: IssueLayout;
  }>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    loadIssueLayout(projectId)
      .then((result) => {
        if (current && result) setStored({ projectId, result });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [projectId]);

  const saved = stored?.projectId === projectId ? stored.result : null;
  const layout =
    edited?.projectId === projectId ? edited.layout : saved?.layout;
  return {
    layout,
    savedLayout: saved?.layout,
    pending,
    permissions: saved?.permissions,
    dirty: !!(layout && saved && !sameIssueLayout(layout, saved.layout)),
    change: (update: (draft: IssueLayout) => IssueLayout) => {
      if (!saved || pending) return;
      setEdited((entry) => ({
        projectId,
        // Every change passes through here, so removing the last member of
        // a property group (or any other edit) can't leave a broken group.
        layout: normalizeIssuePropertyGroups(
          update(entry?.projectId === projectId ? entry.layout : saved.layout),
        ),
      }));
    },
    reset: () => setEdited(undefined),
    save: (scope: "personal" | "project" | "workspace") => {
      if (!layout) return;
      startTransition(async () => {
        try {
          const result = await saveIssueLayout(projectId, scope, layout);
          if (result) {
            setStored((entry) =>
              entry?.projectId === projectId ? { projectId, result } : entry,
            );
            setEdited((entry) =>
              entry?.projectId === projectId ? undefined : entry,
            );
            toast(t(scope === "personal" ? "saved" : "defaultSaved"));
            return;
          }
        } catch {
          // Keep the changed layout available for a retry.
        }
        toast(t("saveError"));
      });
    },
  };
}

export type IssueLayoutControls = ReturnType<typeof useIssueLayout>;

export function IssueLayoutSaveBar({
  controls,
}: {
  controls: IssueLayoutControls;
}) {
  const t = useTranslations();
  if (!controls.dirty) return null;
  return (
    <div className={styles.issueLayoutBar}>
      <span className={styles.issueLayoutBadge} role="status">
        {t("views.unsaved")}
      </span>
      <Button
        variant="ghost"
        size="sm"
        disabled={controls.pending}
        onClick={controls.reset}
      >
        {t("issueLayout.reset")}
      </Button>
      {controls.permissions?.project && (
        <Button
          variant="outline"
          size="sm"
          disabled={controls.pending}
          onClick={() => controls.save("project")}
        >
          {t("issueLayout.saveProject")}
        </Button>
      )}
      {controls.permissions?.workspace && (
        <Button
          variant="outline"
          size="sm"
          disabled={controls.pending}
          onClick={() => controls.save("workspace")}
        >
          {t("issueLayout.saveWorkspace")}
        </Button>
      )}
      <Button
        variant="primary"
        size="sm"
        disabled={controls.pending}
        onClick={() => controls.save("personal")}
      >
        {t("actions.save")}
      </Button>
    </div>
  );
}

export function IssueLayoutRestore({
  controls,
  visibleFields,
}: {
  controls: IssueLayoutControls;
  visibleFields: Set<DetailFieldKey>;
}) {
  const t = useTranslations();
  if (!controls.layout) return null;
  const present = new Set(controls.layout.fields.map(({ field }) => field));
  const missing = DEFAULT_ISSUE_LAYOUT.fields.filter(
    ({ field }) =>
      !present.has(field) && isIssueLayoutFieldVisible(field, visibleFields),
  );
  if (!missing.length) return null;
  return (
    <select
      className={styles.issueLayoutRestore}
      aria-label={t("issueLayout.restore")}
      value=""
      disabled={controls.pending}
      onChange={(event) => {
        const entry = missing.find(({ field }) => field === event.target.value);
        if (entry)
          controls.change((layout) =>
            restoreIssueLayoutField(layout, entry.field, controls.savedLayout),
          );
      }}
    >
      <option value="" disabled>
        {t("issueLayout.restore")}
      </option>
      {(["property", "content"] as const satisfies IssueLayoutFieldKind[]).map(
        (kind) => {
          const options = missing.filter(
            ({ field }) => issueLayoutFieldKind(field) === kind,
          );
          return (
            options.length > 0 && (
              <optgroup
                key={kind}
                label={t(
                  kind === "property"
                    ? "issueLayout.groupProperties"
                    : "issueLayout.groupContent",
                )}
              >
                {options.map(({ field }) => (
                  <option key={field} value={field}>
                    {t(issueLayoutFieldMessage(field))}
                  </option>
                ))}
              </optgroup>
            )
          );
        },
      )}
    </select>
  );
}
