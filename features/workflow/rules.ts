import "server-only";
import { recordStatusChangeAudit } from "@/features/issues/activity/audit";
import { db } from "@/lib/db";
import { accessFor } from "@/lib/permissions";
import { isClosedCategory } from "@/lib/status-category";
import { closedStatusIds, STATUS_ORDER } from "@/lib/statuses";
import {
  arrivalAutomations,
  checkMove,
  cleanConfig,
  isRuleKind,
  type MoveActor,
  type MoveCheck,
  type MoveSubject,
  type WorkflowRuleLite,
} from "@/lib/workflow-rules";

// The server side of the workflow rules (BARY-285): every status change a
// person makes (board, pickers, API, MCP) passes `checkStatusMove` first, and
// `runArrivalAutomations` after. Moves between projects, imports and
// integrations don't: they map values, nobody chose a transition.

/** The rules of a workspace, and of `projectId` on top when given. */
export async function loadWorkflowRules(
  workspaceId: string,
  projectIds?: Iterable<string> | string | null,
): Promise<WorkflowRuleLite[]> {
  const ids =
    projectIds == null
      ? []
      : typeof projectIds === "string"
        ? [projectIds]
        : [...projectIds];
  const rows = await db.workflowRule.findMany({
    where: {
      workspaceId,
      OR: [
        { projectId: null },
        ...(ids.length ? [{ projectId: { in: ids } }] : []),
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.flatMap((r) =>
    isRuleKind(r.kind)
      ? [
          {
            id: r.id,
            projectId: r.projectId,
            status: r.status,
            kind: r.kind,
            config: cleanConfig(r.kind, r.config),
            template: r.template,
          },
        ]
      : [],
  );
}

/** The statuses `projectId` offers, in board order. */
async function projectStatuses(workspaceId: string, projectId: string) {
  const rows = await db.status.findMany({
    where: {
      workspaceId,
      OR: [
        { projectId: null, hiddenIn: { none: { projectId } } },
        { projectId },
      ],
    },
    orderBy: STATUS_ORDER,
    select: { key: true, category: true },
  });
  return rows.map((s) => ({ id: s.key, category: s.category }));
}

/** Who moves the issue, as the role rules see it. */
export async function moveActor(
  userId: string,
  projectId: string,
): Promise<MoveActor> {
  const access = await accessFor(userId, { projectId });
  return {
    role: access.roleKey("PROJECT"),
    manage: access.has("config.manage"),
  };
}

interface MovingIssue {
  id: string;
  projectId: string;
  status: string;
  assigneeId: string | null;
  storyPoints: number | null;
  estimateHours: number | null;
  dueDate: Date | null;
  labels: string[];
  project: { workspaceId: string };
}

/** The fields a patch can set before the status check looks at them. */
export interface MovePatch {
  assignee?: string | null;
  storyPoints?: number | null;
  estimateHours?: number | null;
  dueDate?: number | string | Date | null;
  labels?: string[];
}

/**
 * Whether `userId` may move `issue` to `to`, with `patch` applied first: a
 * dialog that asks for the assignee sends it along with the status.
 */
export async function checkStatusMove(
  issue: MovingIssue,
  to: string,
  userId: string,
  patch: MovePatch = {},
): Promise<MoveCheck> {
  if (to === issue.status) return { ok: true };
  const workspaceId = issue.project.workspaceId;
  const rules = await loadWorkflowRules(workspaceId, issue.projectId);
  if (rules.length === 0) return { ok: true };

  const into = rules.filter((r) => r.status === to);
  const needsSubIssues = into.some((r) => r.kind === "subIssuesDone");
  const [statuses, actor, openSubIssues] = await Promise.all([
    projectStatuses(workspaceId, issue.projectId),
    moveActor(userId, issue.projectId),
    needsSubIssues
      ? closedStatusIds(workspaceId).then((closed) =>
          db.issue.count({
            where: {
              parentId: issue.id,
              archivedAt: null,
              status: { notIn: closed },
            },
          }),
        )
      : 0,
  ]);
  const subject: MoveSubject = {
    status: issue.status,
    project: issue.projectId,
    assignee: patch.assignee !== undefined ? patch.assignee : issue.assigneeId,
    storyPoints:
      patch.storyPoints !== undefined ? patch.storyPoints : issue.storyPoints,
    estimateHours:
      patch.estimateHours !== undefined
        ? patch.estimateHours
        : issue.estimateHours,
    dueDate: patch.dueDate !== undefined ? patch.dueDate : issue.dueDate,
    labels: patch.labels ?? issue.labels,
    openSubIssues,
  };
  return checkMove(subject, to, statuses, rules, actor);
}

/** Thrown by the server actions when a move breaks a rule. */
export class TransitionError extends Error {
  constructor(readonly check: Exclude<MoveCheck, { ok: true }>) {
    super(
      check.reason === "fields"
        ? `missing_fields: ${check.missing.join(", ")}`
        : `transition_not_allowed: ${check.reason}`,
    );
    this.name = "TransitionError";
  }
}

/**
 * The extra `where` of a status write: it applies to the status the move was
 * checked against, so a concurrent move in between fails it (Prisma P2025)
 * instead of slipping past the rules.
 */
export function checkedFrom(
  issue: { status: string },
  to: string | undefined,
): { status?: string } {
  return to !== undefined && to !== issue.status
    ? { status: issue.status }
    : {};
}

/** Whether a write failed because `checkedFrom` no longer matched. */
export function isStaleMove(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "P2025";
}

export async function assertStatusMove(
  issue: MovingIssue,
  to: string | undefined,
  userId: string,
  patch: MovePatch = {},
): Promise<void> {
  if (to === undefined || to === issue.status) return;
  const check = await checkStatusMove(issue, to, userId, patch);
  if (!check.ok) throw new TransitionError(check);
}

/**
 * What happens once an issue arrived in `to`: the automations on that status.
 * `assigned` says whether the same change set an assignee itself.
 */
export async function runArrivalAutomations(
  issue: {
    id: string;
    projectId: string;
    parentId: string | null;
    assigneeId: string | null;
    project: { workspaceId: string };
  },
  to: string,
  actorId: string,
  assigned = false,
): Promise<void> {
  const workspaceId = issue.project.workspaceId;
  const rules = await loadWorkflowRules(workspaceId, issue.projectId);
  const kinds = arrivalAutomations(to, issue.projectId, rules);
  if (kinds.length === 0) return;

  if (kinds.includes("assignMover") && !issue.assigneeId && !assigned)
    // Only while still unassigned: a concurrent assignment wins.
    await db.issue.updateMany({
      where: { id: issue.id, assigneeId: null },
      data: { assigneeId: actorId },
    });

  if (kinds.includes("parentFollows") && issue.parentId)
    await parentFollows(issue.parentId, workspaceId, to, actorId);
}

/** Moves the parent into `to` once all its sub-issues share `to`'s category. */
async function parentFollows(
  parentId: string,
  workspaceId: string,
  to: string,
  actorId: string,
) {
  const statuses = await db.status.findMany({
    where: { workspaceId },
    select: { key: true, category: true },
  });
  const category = new Map(statuses.map((s) => [s.key, s.category]));
  const target = category.get(to);
  if (!target) return;
  const [parent, children] = await Promise.all([
    db.issue.findUnique({
      where: { id: parentId },
      select: {
        status: true,
        closedAt: true,
        key: true,
        title: true,
        projectId: true,
        reporterId: true,
        assigneeId: true,
        storyPoints: true,
        estimateHours: true,
        dueDate: true,
        labels: true,
        project: { select: { workspaceId: true, prefix: true } },
      },
    }),
    db.issue.findMany({
      where: { parentId, archivedAt: null },
      select: { status: true },
    }),
  ]);
  if (!parent || parent.status === to) return;
  if (!children.every((c) => category.get(c.status) === target)) return;
  // The parent's project has to offer the status too.
  const offered = await projectStatuses(workspaceId, parent.projectId);
  if (!offered.some((s) => s.id === to)) return;
  // The parent moves on the actor's behalf, so only as far as the actor could
  // move it by hand: they may edit it, and its own project's rules allow it.
  // A parent in another project may well be view-only for them.
  const access = await accessFor(actorId, { projectId: parent.projectId });
  const mayEdit =
    access.has("issue.update.any") ||
    (access.has("issue.update.own") &&
      (parent.reporterId === actorId || parent.assigneeId === actorId));
  if (!mayEdit) return;
  const check = await checkStatusMove({ ...parent, id: parentId }, to, actorId);
  if (!check.ok) return;

  const closing = isClosedCategory(target);
  const moved = await db.issue.updateMany({
    where: { id: parentId, status: parent.status },
    data: {
      status: to,
      ...(closing && !parent.closedAt && { closedAt: new Date() }),
      ...(!closing && parent.closedAt && { closedAt: null }),
    },
  });
  if (moved.count === 0) return;
  await recordStatusChangeAudit(parentId, parent, actorId, parent.status, to);
}
