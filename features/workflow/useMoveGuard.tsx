"use client";

import { useTranslations } from "next-intl";
import { useModal } from "@/lib/context";
import { isClosedCategory } from "@/lib/status-category";
import { useUI } from "@/lib/ui-store";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import {
  checkMove,
  type MoveCheck,
  type RequiredField,
} from "@/lib/workflow-rules";
import { offeredIn } from "@/lib/workflow-values";
import { useWorkflowValues } from "@/lib/workflow-values-context";
import type { Label, User } from "@/types";
import { RequiredFieldsModal } from "./components/RequiredFieldsModal/RequiredFieldsModal";

/** What the guard reads off an issue — any of the app's issue shapes. */
export interface GuardedIssue {
  status: string;
  project: string;
  assignee?: string | null;
  storyPoints?: number | null;
  estimateHours?: number | null;
  dueDate?: number | null;
  labels?: readonly string[];
  /** The detail view knows the sub-issues; a card doesn't (and has `[]`). */
  children?: readonly { status: string; archived?: boolean }[];
}

/** What a status change may set along with the status. */
export interface FieldsPatch {
  assignee?: string | null;
  storyPoints?: number | null;
  estimateHours?: number | null;
  dueDate?: number | null;
  labels?: string[];
}

/**
 * The workflow rules on the client (BARY-285): whether a status change is
 * allowed, a hint for a locked target in a picker, and `guard`, which runs
 * before a change — it refuses a locked one with a toast, and asks for the
 * fields a status needs in a small window. The server checks the same rules
 * again; this only spares the round trip and explains why.
 */
export function useMoveGuard() {
  const {
    statuses,
    rules = [],
    access = {},
    roleNames = {},
  } = useWorkflowValues();
  const t = useTranslations("workflowRules");
  const { toast } = useUI();
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const active = rules.length > 0;

  const category = (key: string) =>
    statuses.find((s) => s.id === key)?.category;

  const check = (issue: GuardedIssue, to: string): MoveCheck => {
    if (!active || to === issue.status) return { ok: true };
    return checkMove(
      {
        status: issue.status,
        project: issue.project,
        assignee: issue.assignee,
        storyPoints: issue.storyPoints,
        estimateHours: issue.estimateHours,
        dueDate: issue.dueDate,
        labels: issue.labels,
        // An empty list may just be unloaded (board, list): the server
        // counts the sub-issues then.
        openSubIssues: issue.children?.length
          ? issue.children.filter(
              (c) => !c.archived && !isClosedCategory(category(c.status)),
            ).length
          : undefined,
      },
      to,
      statuses.filter((s) => offeredIn(s, issue.project)),
      rules,
      access[issue.project] ?? { role: null },
    );
  };

  const roles = (list: string[]) =>
    list.map((key) => roleNames[key] ?? key).join(", ");

  /** Why `to` can't be picked, or nothing when it can (a missing field can
   *  still be filled in on the way). `names` labels statuses by key. */
  const hint = (
    issue: GuardedIssue,
    to: string,
    names: Record<string, string> = {},
  ): string | undefined => {
    const result = check(issue, to);
    if (result.ok || result.reason === "fields") return undefined;
    if (result.reason === "role")
      return t("roleHint", { roles: roles(result.roles) });
    if (result.reason === "subIssues") return t("subIssuesHint");
    return t("lockHint", { from: names[issue.status] ?? issue.status });
  };

  /** Whether the target is out of reach for this issue. */
  const locked = (issue: GuardedIssue, to: string) => !!hint(issue, to);

  /**
   * Runs before a status change: `null` stops it (with a toast saying why),
   * otherwise the fields to send along — empty when nothing was missing.
   */
  const guard = (
    issue: GuardedIssue,
    to: string,
    lists: {
      members?: User[];
      labels?: Label[];
      names?: Record<string, string>;
    } = {},
  ): Promise<FieldsPatch | null> => {
    const result = check(issue, to);
    if (result.ok) return Promise.resolve({});
    const label = (key: string) => lists.names?.[key] ?? key;
    if (result.reason !== "fields") {
      toast(
        result.reason === "role"
          ? t("moveRole", { roles: roles(result.roles), to: label(to) })
          : result.reason === "subIssues"
            ? t("moveSubIssues", { to: label(to) })
            : t("moveBlocked", { from: label(issue.status), to: label(to) }),
      );
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      let settled = false;
      const settle = (value: FieldsPatch | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      openModal(
        ({ close }) => (
          <RequiredFieldsModal
            to={label(to)}
            missing={result.missing as RequiredField[]}
            members={lists.members ?? []}
            labels={(lists.labels ?? []).filter((l) =>
              offeredIn(l, issue.project),
            )}
            sheet={isPhone}
            onSubmit={(patch) => {
              settle(patch);
              close();
            }}
            onCancel={() => {
              settle(null);
              close();
            }}
          />
        ),
        {
          ...(isPhone ? { placement: "bottom" as const } : {}),
          onClose: () => settle(null),
        },
      );
    });
  };

  return { active, check, hint, locked, guard };
}
