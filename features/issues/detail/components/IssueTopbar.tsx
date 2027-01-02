"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import type { issueNavigation } from "@/features/issues/navigation/issue-switcher";
import { Link } from "@/i18n/navigation";
import type { Project } from "@/types";
import { IssueSwitcher } from "./IssueSwitcher";
import styles from "./issueTopbar.module.scss";

export interface IssueTopbarProps {
  mode: "page" | "panel" | "dialog";
  identifier: string;
  onCopyId?: () => void;
  project?: Pick<Project, "name" | "color" | "avatarUrl"> & { href?: string };
  back?: { label: string } & (
    | {
        href: string;
        /** Navigates instead of the plain link (a modified click still
         *  opens `href` the browser's way). */
        go?: () => void;
      }
    | { onClick: () => void }
  );
  navigation?: ReturnType<typeof issueNavigation>;
  children?: React.ReactNode;
}

export function IssueTopbar({
  mode,
  identifier,
  onCopyId,
  project,
  back,
  navigation,
  children,
}: IssueTopbarProps) {
  const t = useTranslations();
  const backIcon = <Icon icon="lucide:arrow-left" aria-hidden="true" />;
  const identifierText = (
    <span className={styles.identifierText}>{identifier}</span>
  );
  const copyLabel = t("issueWidgets.copyId", { id: identifier });
  const projectLabel = project && (
    <>
      <span aria-hidden="true">
        <Avatar
          avatar={{
            name: project.name,
            color: project.color,
            image: project.avatarUrl ?? undefined,
          }}
          shape="square"
          size={18}
        />
      </span>
      <span className={styles.projectName}>{project.name}</span>
    </>
  );
  const context = (
    <>
      {project &&
        (project.href ? (
          <Link
            className={styles.project}
            href={project.href}
            title={project.name}
          >
            {projectLabel}
          </Link>
        ) : (
          <span className={styles.project} title={project.name}>
            {projectLabel}
          </span>
        ))}
      {project && (
        <span className={styles.separator} aria-hidden="true">
          /
        </span>
      )}
      <span
        className={styles.identifier}
        aria-current={mode === "page" ? "page" : undefined}
      >
        {onCopyId ? (
          <button
            type="button"
            className={styles.copyId}
            onClick={onCopyId}
            aria-label={copyLabel}
            title={copyLabel}
          >
            {identifierText}
            <Icon
              className={styles.copyIcon}
              icon="lucide:copy"
              aria-hidden="true"
            />
          </button>
        ) : (
          identifierText
        )}
      </span>
    </>
  );

  return (
    <header className={styles.header} data-issue-topbar={mode}>
      <div className={styles.bar}>
        <div className={styles.leading}>
          {back &&
            ("href" in back ? (
              <Link
                href={back.href}
                className={styles.link}
                aria-label={back.label}
                title={back.label}
              >
                {backIcon}
              </Link>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={backIcon}
                aria-label={back.label}
                title={back.label}
                onClick={back.onClick}
              />
            ))}
          {mode === "page" ? (
            <nav className={styles.context} aria-label={t("nav.breadcrumb")}>
              {context}
            </nav>
          ) : (
            <span className={styles.context}>{context}</span>
          )}
        </div>
        <div className={styles.trailing}>
          {navigation && (
            <div className={styles.navigation}>
              <Button
                data-issue-step
                type="button"
                variant="ghost"
                size="sm"
                icon={<Icon icon="lucide:chevron-up" aria-hidden="true" />}
                aria-label={t("actions.previousIssue")}
                title={t("actions.previousIssue")}
                disabled={!navigation.previous}
                onClick={navigation.previous}
              />
              <Button
                data-issue-step
                type="button"
                variant="ghost"
                size="sm"
                icon={<Icon icon="lucide:chevron-down" aria-hidden="true" />}
                aria-label={t("actions.nextIssue")}
                title={t("actions.nextIssue")}
                disabled={!navigation.next}
                onClick={navigation.next}
              />
              {mode !== "panel" && navigation.options.length > 0 && (
                <IssueSwitcher
                  current={navigation.current}
                  options={navigation.options}
                  select={navigation.select}
                  disabled={navigation.disabled}
                />
              )}
            </div>
          )}
          {children && <div className={styles.actions}>{children}</div>}
        </div>
      </div>
    </header>
  );
}
