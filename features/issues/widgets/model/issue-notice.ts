/**
 * Whether a notice shows on an issue: its rules against the issue, its end
 * date, and whether the issue is closed. Pure, so the layout editor, the
 * issue and the tests all ask the same question.
 */

import { isDueSoon, isOverdue } from "@/features/issues/fields/due-date";
import { isClosedCategory, type StatusCategory } from "@/lib/status-category";
import type { IssueNoticeRule, IssueWidgetConfig } from "./issue-widgets";
import { isIssueNoticeValueRule } from "./issue-widgets";

/** "Due soon" means within this many days. */
export const NOTICE_DUE_SOON_DAYS = 3;

/** What of an issue the rules look at. */
export interface NoticeIssue {
  status: string;
  priority: number;
  type: string;
  assignee: string | null;
  reporter: string;
  labels: string[];
  dueDate: number | null;
  description: unknown;
  storyPoints: number | null;
  estimateHours: number | null;
  parent: unknown | null;
  children: unknown[];
  relations: {
    type: string;
    direction: string;
    issue: { status: string };
  }[];
}

export interface NoticeContext {
  /** Status id → category, to tell open from closed. */
  categories: ReadonlyMap<string, StatusCategory | undefined>;
  now: number;
  /** The account's zone, for which day "today" is (BARY-322). */
  timeZone?: string;
}

/** Stored for "nobody" in an assignee rule. */
export const NOTICE_NOBODY = "none";

const closed = (status: string, { categories }: NoticeContext) =>
  isClosedCategory(categories.get(status));

function isEmptyDescription(description: unknown): boolean {
  // A ProseMirror document with no text anywhere in it.
  const hasText = (node: unknown): boolean => {
    if (!node || typeof node !== "object") return false;
    const { text, content } = node as { text?: string; content?: unknown[] };
    if (typeof text === "string" && text.trim()) return true;
    return Array.isArray(content) && content.some(hasText);
  };
  return !hasText(description);
}

/** One rule against one issue, before it is negated. */
function holds(
  rule: IssueNoticeRule,
  issue: NoticeIssue,
  context: NoticeContext,
): boolean {
  const open = !closed(issue.status, context);
  if (isIssueNoticeValueRule(rule.field)) {
    const values = rule.values ?? [];
    switch (rule.field) {
      case "status":
        return values.includes(issue.status);
      case "priority":
        return values.includes(String(issue.priority));
      case "type":
        return values.includes(issue.type);
      case "assignee":
        return issue.assignee
          ? values.includes(issue.assignee)
          : values.includes(NOTICE_NOBODY);
      case "reporter":
        return values.includes(issue.reporter);
      case "label":
        return issue.labels.some((label) => values.includes(label));
    }
  }
  switch (rule.field) {
    case "overdue":
      return (
        issue.dueDate !== null &&
        isOverdue(issue.dueDate, !open, new Date(context.now), context.timeZone)
      );
    case "dueSoon":
      return (
        issue.dueDate !== null &&
        isDueSoon(
          issue.dueDate,
          !open,
          NOTICE_DUE_SOON_DAYS,
          new Date(context.now),
          context.timeZone,
        )
      );
    case "noDueDate":
      return issue.dueDate === null;
    case "unassigned":
      return issue.assignee === null;
    case "blocked":
      return issue.relations.some(
        (relation) =>
          relation.type === "BLOCKS" &&
          relation.direction === "incoming" &&
          !closed(relation.issue.status, context),
      );
    case "isSubIssue":
      return issue.parent !== null;
    case "hasSubIssues":
      return issue.children.length > 0;
    case "noDescription":
      return isEmptyDescription(issue.description);
    case "noEstimate":
      return issue.storyPoints === null && issue.estimateHours === null;
    default:
      return false;
  }
}

/** A rule with no values asks for nothing, so it never holds: a notice must
 *  not show up everywhere because a list was left empty. */
function ruleMatches(
  rule: IssueNoticeRule,
  issue: NoticeIssue,
  context: NoticeContext,
): boolean {
  if (isIssueNoticeValueRule(rule.field) && !rule.values?.length) return false;
  return holds(rule, issue, context) !== !!rule.not;
}

export type NoticeVerdict = "show" | "rules" | "until" | "closed";

/** Why a notice shows or doesn't, apart from the person closing it. */
export function noticeVerdict(
  config: IssueWidgetConfig | undefined,
  issue: NoticeIssue,
  context: NoticeContext,
  today: string,
): NoticeVerdict {
  if (config?.until && today >= config.until) return "until";
  if (config?.openOnly && closed(issue.status, context)) return "closed";
  const rules = config?.rules ?? [];
  if (rules.length) {
    const matches = rules.map((rule) => ruleMatches(rule, issue, context));
    const ok = config?.matchAny
      ? matches.some(Boolean)
      : matches.every(Boolean);
    if (!ok) return "rules";
  }
  return "show";
}

/** A short, stable fingerprint of what a notice says: closing it holds until
 *  this changes. */
export function noticeFingerprint(
  config: IssueWidgetConfig | undefined,
): string {
  const source = `${config?.headline ?? ""}\n${config?.text ?? ""}`;
  let hash = 0;
  for (let i = 0; i < source.length; i++)
    hash = (Math.imul(hash, 31) + source.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}
