"use client";

import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import type { WebhookProjectRef } from "@/features/webhooks/types";
import type { ProjectPick } from "@/lib/webhooks/scope";
import styles from "./projectPicker.module.scss";

interface Props {
  /** The projects the author may pick (the ones they see). */
  projects: WebhookProjectRef[];
  /** Whether "all projects" is theirs to give. */
  mayPickAll: boolean;
  value: ProjectPick;
  onChange: (value: ProjectPick) => void;
  disabled?: boolean;
  /** Projects already picked that the author can't see: they stay. */
  kept?: number;
}

/**
 * Which projects a webhook gets events from (BARY-265): every project —
 * only for someone who sees them all — or the ones ticked in the list.
 * Without that right the choice isn't offered at all, just the list —
 * unless the webhook is on "all" now, which they may still narrow down.
 */
export function ProjectPicker({
  projects,
  mayPickAll,
  value,
  onChange,
  disabled,
  kept = 0,
}: Props) {
  const t = useTranslations();
  const picked = value === "all" ? null : new Set(value);

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(picked);
    if (checked) next.add(id);
    else next.delete(id);
    onChange([...next]);
  };

  return (
    <div className={styles.section}>
      <span className={styles.label}>{t("webhooks.projectsLabel")}</span>
      {(mayPickAll || value === "all") && (
        <SegmentedControl
          fill
          value={value === "all" ? "all" : "pick"}
          onChange={(mode) => onChange(mode === "all" ? "all" : [])}
          items={[
            {
              value: "all",
              label: t("webhooks.projectsAll"),
              buttonProps: {
                disabled: disabled || !mayPickAll,
                title: mayPickAll ? undefined : t("webhooks.projectsAllLocked"),
              },
            },
            {
              value: "pick",
              label: t("webhooks.projectsPick"),
              buttonProps: { disabled },
            },
          ]}
        />
      )}

      {picked ? (
        <ul className={styles.list}>
          {projects.map((project) => (
            <li key={project.id}>
              <label
                className={styles.project}
                data-checked={picked.has(project.id) || undefined}
              >
                <input
                  type="checkbox"
                  checked={picked.has(project.id)}
                  disabled={disabled}
                  onChange={(e) => toggle(project.id, e.target.checked)}
                />
                <Avatar
                  avatar={{ name: project.name, color: project.color }}
                  size={18}
                  shape="square"
                />
                <span>{project.name}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.hint}>{t("webhooks.projectsAllDesc")}</span>
      )}

      {picked && kept > 0 && (
        <span className={styles.hint}>
          {t("webhooks.projectsKept", { count: kept })}
        </span>
      )}
      <span className={styles.hint}>{t("webhooks.scopeHint")}</span>
    </div>
  );
}
