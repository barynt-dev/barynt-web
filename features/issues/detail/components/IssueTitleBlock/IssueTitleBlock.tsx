"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { StatusIcon } from "@/features/issues/fields/IssueIcons/IssueIcons";
import { useIssueOpen } from "@/features/issues/navigation/issue-links";
import type { IssueComposerData } from "@/features/issues/types";
import type { IssueWidgetConfig } from "@/features/issues/widgets/model/issue-widgets";
import { Link } from "@/i18n/navigation";
import { projectStartPath } from "@/lib/nav";
import { isClosedCategory } from "@/lib/status-category";
import type { IssueDetail } from "@/types";
import styles from "./issueTitleBlock.module.scss";

interface Props {
  issue: IssueDetail;
  data: IssueComposerData;
  config: IssueWidgetConfig | undefined;
  /** The title itself, drawn between the two extras. */
  children: React.ReactNode;
}

/** The title widget with what its settings switch on around the title. */
export function IssueTitleBlock({ issue, data, config, children }: Props) {
  const progress = config?.progress && issue.children.length > 0;
  if (!config?.path && !progress) return children;
  return (
    <div className={styles.block}>
      {config?.path && <Path issue={issue} data={data} />}
      {children}
      {progress && <Progress issue={issue} data={data} />}
    </div>
  );
}

/** Project, parent issue (if any), this issue — with its identifier ready
 *  to copy. */
function Path({ issue, data }: Pick<Props, "issue" | "data">) {
  const t = useTranslations();
  const { linkProps } = useIssueOpen(data.workspaceId);
  const project = (id: string) => data.projects.find((p) => p.id === id);
  const identifier = (row: { project: string; key: number }) =>
    `${project(row.project)?.prefix}-${row.key}`;
  const own = project(issue.project);
  const { parent } = issue;
  const current = identifier(issue);
  const parentStatus = data.statuses.find((s) => s.id === parent?.status);
  const separator = (
    <Icon icon="lucide:chevron-right" width={13} aria-hidden="true" />
  );
  return (
    <nav aria-label={t("issueWidgets.titlePath")}>
      <ol className={styles.path}>
        {own && (
          <li>
            <Link
              className={styles.crumb}
              href={projectStartPath(data.workspaceId, own.slug)}
            >
              <Avatar
                avatar={{
                  name: own.name,
                  color: own.color,
                  image: own.avatarUrl ?? undefined,
                }}
                size={16}
              />
              <span className={styles.name}>{own.name}</span>
            </Link>
          </li>
        )}
        {parent && (
          <li>
            {separator}
            <Link className={styles.crumb} {...linkProps(identifier(parent))}>
              <StatusIcon
                status={parent.status}
                size={13}
                color={parentStatus?.color}
              />
              <span className={styles.id}>{identifier(parent)}</span>
              <span className={styles.name}>{parent.title}</span>
            </Link>
          </li>
        )}
        <li aria-current="page">
          {separator}
          <Copy
            value={current}
            label={t("issueWidgets.copyId", { id: current })}
            copied={t("toast.copiedId", { id: current })}
          >
            <span className={styles.id}>{current}</span>
          </Copy>
        </li>
      </ol>
    </nav>
  );
}

/** A crumb that copies; a check mark in place of its icon confirms it. */
function Copy({
  value,
  label,
  copied,
  children,
}: {
  value: string;
  label: string;
  copied: string;
  children?: React.ReactNode;
}) {
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
    } catch {
      // No clipboard without permission or over an insecure connection.
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        type="button"
        className={styles.copy}
        data-copied={done || undefined}
        aria-label={label}
        title={done ? copied : label}
        onClick={copy}
      >
        {children}
        <Icon
          icon={done ? "lucide:check" : "lucide:copy"}
          width={13}
          aria-hidden="true"
        />
      </Button>
      <output className={styles.announce}>{done ? copied : ""}</output>
    </>
  );
}

function Progress({ issue, data }: Pick<Props, "issue" | "data">) {
  const t = useTranslations("issueWidgets");
  const total = issue.children.length;
  const done = issue.children.filter((child) =>
    isClosedCategory(
      data.statuses.find((status) => status.id === child.status)?.category,
    ),
  ).length;
  const label = t("titleProgress", { done, total });
  return (
    <div className={styles.progress}>
      <progress max={total} value={done} aria-label={label} />
      <span aria-hidden="true">{label}</span>
    </div>
  );
}
