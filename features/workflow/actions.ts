"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit";
import type { AuditAction } from "@/lib/audit/actions";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { requirePermission } from "@/lib/permissions";
import { recordProjectChange } from "@/lib/realtime/store";
import { slugify } from "@/lib/slug";
import {
  isClosedCategory,
  STATUS_CATEGORIES,
  type StatusCategory,
} from "@/lib/status-category";
import { uid } from "@/lib/utils/id";
import { isWorkflowIcon } from "@/lib/workflow-icons";
import { NO_PRIORITY } from "@/lib/workflow-values";
import { remapReferences, type WorkflowKind } from "./references";
import type { WorkflowError, WorkflowResult } from "./types";

// A workspace's own statuses, priorities and issue types (BARY-282), and a
// project's (BARY-283). A value belongs to a scope: the workspace (every
// project offers it, unless a project hides it) or one project. Changing
// one needs `config.manage` in its scope.
//
// Keys are derived from the name when a value is created and never change:
// statuses and types are referred to by them. Priorities are referred to by
// their level and ordered by it, so reordering swaps levels and moves every
// reference along.

const LIMITS = { name: 40, short: 12, perKind: 50 } as const;
const COLOR = /^#[0-9a-f]{6}$/i;
const OPEN_CATEGORIES: StatusCategory[] = ["backlog", "unstarted", "started"];

type Tx = Prisma.TransactionClient;

const fail = (error: WorkflowError): WorkflowResult => ({ error });
const ok: WorkflowResult = { ok: true };

/** Where a value lives: the workspace (`projectId` null) or one project. */
interface Scope {
  workspaceId: string;
  projectId: string | null;
}

async function allow(scope: Scope): Promise<string> {
  return scope.projectId
    ? requirePermission("config.manage", { projectId: scope.projectId })
    : requirePermission("config.manage", { workspaceId: scope.workspaceId });
}

/** The scope a new value goes in. A project's workspace comes from the
 *  project, never from the caller. */
async function scopeFor(
  workspaceId: string,
  projectId?: string | null,
): Promise<Scope | null> {
  if (!projectId) return { workspaceId, projectId: null };
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  return project ? { workspaceId: project.workspaceId, projectId } : null;
}

const scopeOf = (row: { workspaceId: string; projectId: string | null }) => ({
  workspaceId: row.workspaceId,
  projectId: row.projectId,
});

/** The rows that belong to `scope` itself. */
const ownWhere = (scope: Scope) => ({
  workspaceId: scope.workspaceId,
  projectId: scope.projectId,
});

/** The rows `scope` offers: in a project, the workspace's it doesn't hide
 *  plus its own. */
const offeredWhere = (scope: Scope) =>
  scope.projectId
    ? {
        workspaceId: scope.workspaceId,
        OR: [
          {
            projectId: null,
            hiddenIn: { none: { projectId: scope.projectId } },
          },
          { projectId: scope.projectId },
        ],
      }
    : ownWhere(scope);

/**
 * Run `body` in a transaction holding the workspace's workflow lock: changes
 * to its values go one at a time, and every check inside reads the state
 * the change is applied to — two admins reordering at once can't apply the
 * same swap twice, two deletions can't both pass "the last done status".
 */
async function locked<T>(
  workspaceId: string,
  body: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workflow:${workspaceId}`}))`;
    return body(tx);
  });
}

/** Every page shows these values, so the whole app rerenders; open boards
 *  of the workspace pick the change up (BARY-26). */
function refresh(workspaceId: string, actorId: string) {
  revalidatePath("/", "layout");
  recordProjectChange(workspaceId, actorId);
}

const KIND_LABEL: Record<WorkflowKind, string> = {
  status: "Status",
  priority: "Priority",
  type: "Issue type",
};

async function audit(
  action: AuditAction,
  actorId: string,
  workspaceId: string,
  kind: WorkflowKind,
  value: { id: string; name: string },
) {
  await recordAudit({
    action,
    actorId,
    target: {
      type: "workflowValue",
      id: value.id,
      label: `${KIND_LABEL[kind]}: ${value.name}`,
    },
    workspaceId,
  });
}

const KIND_LIST_LABEL: Record<WorkflowKind, string> = {
  status: "Statuses",
  priority: "Priorities",
  type: "Issue types",
};

async function auditReorder(
  actorId: string,
  workspaceId: string,
  kind: WorkflowKind,
) {
  await recordAudit({
    action: "workflow.reordered",
    actorId,
    target: {
      type: "workflowValue",
      id: workspaceId,
      label: KIND_LIST_LABEL[kind],
    },
    workspaceId,
  });
}

// ─── Input ───────────────────────────────────────────────────────────────────

interface CommonInput {
  name: string;
  color: string;
  icon?: string | null;
}

/** The checked common fields, or the reason they were refused. */
function clean(
  input: CommonInput,
):
  | { ok: true; name: string; color: string; icon: string | null }
  | { ok: false; error: WorkflowError } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > LIMITS.name)
    return { ok: false, error: "name_invalid" };
  if (typeof input.color !== "string" || !COLOR.test(input.color))
    return { ok: false, error: "color_invalid" };
  const icon = input.icon ?? null;
  if (icon !== null && !isWorkflowIcon(icon))
    return { ok: false, error: "icon_invalid" };
  return { ok: true, name, color: input.color.toLowerCase(), icon };
}

function cleanShort(short: unknown, name: string): string | null {
  const text = typeof short === "string" ? short.trim() : "";
  const value = text || name.slice(0, LIMITS.short);
  return value.length > LIMITS.short ? null : value;
}

function isCategory(value: unknown): value is StatusCategory {
  return (
    typeof value === "string" &&
    (STATUS_CATEGORIES as readonly string[]).includes(value)
  );
}

/** A key from the name, unique among the workspace's values of one kind. */
async function uniqueKey(
  taken: (key: string) => Promise<boolean>,
  name: string,
  fallback: string,
): Promise<string> {
  const base = slugify(name).replaceAll("-", "_") || fallback;
  let key = base;
  for (let n = 2; await taken(key); n++) key = `${base}_${n}`;
  return key;
}

// ─── Statuses ────────────────────────────────────────────────────────────────

export interface StatusInput extends CommonInput {
  short?: string;
  category: StatusCategory;
  isColumn: boolean;
  isDefault: boolean;
}

/**
 * Whether `scope` still offers a `completed` and an open status once
 * `changes` are applied (`category` null: the status is gone or hidden) —
 * without one, issues could no longer be finished, or no longer be started.
 * A workspace change counts in every project that hides some of the
 * workspace's statuses too: such a project may lean on the one that changes.
 */
async function categoriesLeft(
  tx: Tx,
  scope: Scope,
  changes:
    | { id: string; category: StatusCategory | null }
    | { id: string; category: StatusCategory | null }[],
): Promise<WorkflowError | null> {
  const next = new Map(
    (Array.isArray(changes) ? changes : [changes]).map((c) => [
      c.id,
      c.category,
    ]),
  );
  const check = async (where: Scope) => {
    const rows = await tx.status.findMany({
      where: offeredWhere(where),
      select: { id: true, category: true },
    });
    const after = rows.flatMap((r) => {
      if (!next.has(r.id)) return [r.category];
      const category = next.get(r.id);
      return category ? [category] : [];
    });
    // A new status is offered everywhere its scope reaches.
    for (const [id, category] of next)
      if (category && !rows.some((r) => r.id === id)) after.push(category);
    return categoryError(after);
  };
  const own = await check(scope);
  if (own || scope.projectId) return own;
  for (const projectId of await projectsHiding(tx, "status", scope)) {
    const left = await check({ workspaceId: scope.workspaceId, projectId });
    if (left) return left;
  }
  return null;
}

/** The projects of `scope`'s workspace that hide some of its `kind`s. */
async function projectsHiding(
  tx: Tx,
  kind: "status" | "type",
  scope: Scope,
): Promise<string[]> {
  const where = { workspaceId: scope.workspaceId };
  const rows =
    kind === "status"
      ? await tx.projectHiddenStatus.findMany({
          where: { status: where },
          select: { projectId: true },
          distinct: ["projectId"],
        })
      : await tx.projectHiddenIssueType.findMany({
          where: { issueType: where },
          select: { projectId: true },
          distinct: ["projectId"],
        });
  return rows.map((r) => r.projectId);
}

/** Whether every project `scope` reaches keeps another type than `id`. */
async function typesLeft(tx: Tx, scope: Scope, id: string): Promise<boolean> {
  const scopes = scope.projectId
    ? [scope]
    : [
        scope,
        ...(await projectsHiding(tx, "type", scope)).map((projectId) => ({
          workspaceId: scope.workspaceId,
          projectId,
        })),
      ];
  for (const each of scopes) {
    const others = await tx.issueType.count({
      where: { ...offeredWhere(each), id: { not: id } },
    });
    if (others === 0) return false;
  }
  return true;
}

function categoryError(categories: StatusCategory[]): WorkflowError | null {
  if (!categories.includes("completed")) return "last_completed";
  if (!categories.some((c) => OPEN_CATEGORIES.includes(c))) return "last_open";
  return null;
}

/** Only one status per scope is the default for new issues. */
async function clearDefault(tx: Tx, scope: Scope, except: string) {
  await tx.status.updateMany({
    where: { ...ownWhere(scope), isDefault: true, id: { not: except } },
    data: { isDefault: false },
  });
}

/**
 * Put status `id` at the end of `category` among its scope's statuses —
 * after the last one of the same or an earlier category — and number them
 * from 0 again. (The board sorts by category first, so a project's
 * statuses only need an order among themselves.)
 */
async function placeStatus(
  tx: Tx,
  scope: Scope,
  id: string,
  category: StatusCategory,
) {
  const rows = await tx.status.findMany({
    where: ownWhere(scope),
    orderBy: { position: "asc" },
    select: { id: true, category: true, position: true },
  });
  const self = rows.find((r) => r.id === id);
  if (!self) return;
  const others = rows.filter((r) => r.id !== id);
  const rank = (c: StatusCategory) => STATUS_CATEGORIES.indexOf(c);
  let at = 0;
  others.forEach((r, i) => {
    if (rank(r.category) <= rank(category)) at = i + 1;
  });
  const order = [...others.slice(0, at), self, ...others.slice(at)];
  for (const [position, row] of order.entries())
    if (row.position !== position)
      await tx.status.update({ where: { id: row.id }, data: { position } });
}

/**
 * Issues in status `from` now stand in `to` (another status, or the same
 * one in another category): close or reopen them as the category says
 * (BARY-161), and note the move for the flow metrics (BARY-171).
 */
async function moveIssues(
  tx: Tx,
  workspaceId: string,
  from: { key: string; category: StatusCategory },
  to: { key: string; category: StatusCategory },
) {
  const issues = await tx.issue.findMany({
    where: { project: { workspaceId }, status: from.key },
    select: { id: true },
  });
  if (issues.length === 0) return;
  const ids = issues.map((i) => i.id);
  await tx.issueStatusEvent.createMany({
    data: ids.map((issueId) => ({
      issueId,
      fromStatus: from.key,
      toStatus: to.key,
      fromCategory: from.category,
      toCategory: to.category,
    })),
  });
  if (isClosedCategory(from.category) === isClosedCategory(to.category)) return;
  if (isClosedCategory(to.category))
    await tx.issue.updateMany({
      where: { id: { in: ids }, closedAt: null },
      data: { closedAt: new Date() },
    });
  else
    await tx.issue.updateMany({
      where: { id: { in: ids }, closedAt: { not: null } },
      data: { closedAt: null },
    });
}

/** A new status in the workspace, or in `projectId` only. */
export async function createStatus(
  workspaceId: string,
  input: StatusInput,
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  const short = cleanShort(input.short, common.name);
  if (short === null) return fail("short_invalid");
  if (!isCategory(input.category)) return fail("category_invalid");

  const id = uid("st");
  const result = await locked(scope.workspaceId, async (tx) => {
    const count = await tx.status.count({ where: ownWhere(scope) });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.status.findUnique({
          where: {
            workspaceId_key: { workspaceId: scope.workspaceId, key: k },
          },
          select: { id: true },
        })),
      common.name,
      "status",
    );
    await tx.status.create({
      data: {
        id,
        ...ownWhere(scope),
        key,
        name: common.name,
        short,
        color: common.color,
        icon: common.icon,
        category: input.category,
        isColumn: input.isColumn !== false,
        isDefault: input.isDefault === true,
        position: count,
      },
    });
    await placeStatus(tx, scope, id, input.category);
    if (input.isDefault) await clearDefault(tx, scope, id);
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.created", actorId, scope.workspaceId, "status", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

export async function updateStatus(
  id: string,
  input: StatusInput,
): Promise<WorkflowResult> {
  const found = await db.status.findUnique({ where: { id } });
  if (!found) return fail("not_found");
  const scope = scopeOf(found);
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  const short = cleanShort(input.short, common.name);
  if (short === null) return fail("short_invalid");
  if (!isCategory(input.category)) return fail("category_invalid");

  const result = await locked(scope.workspaceId, async (tx) => {
    const row = await tx.status.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    const moved = input.category !== row.category;
    if (moved) {
      const left = await categoriesLeft(tx, scope, {
        id,
        category: input.category,
      });
      if (left) return fail(left);
    }
    await tx.status.update({
      where: { id },
      data: {
        name: common.name,
        short,
        color: common.color,
        icon: common.icon,
        category: input.category,
        isColumn: input.isColumn !== false,
        isDefault: input.isDefault === true,
      },
    });
    if (input.isDefault) await clearDefault(tx, scope, id);
    if (moved) {
      await placeStatus(tx, scope, id, input.category);
      await moveIssues(tx, scope.workspaceId, row, {
        key: row.key,
        category: input.category,
      });
    }
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.updated", actorId, scope.workspaceId, "status", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

/**
 * The statuses of the workspace (or of `projectId` alone) in their new
 * order, each with its category — dragging a status into another
 * category's group moves it there.
 */
export async function reorderStatuses(
  workspaceId: string,
  order: { id: string; category: StatusCategory }[],
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  if (!Array.isArray(order) || !order.every((o) => isCategory(o?.category)))
    return fail("not_found");

  const result = await locked(scope.workspaceId, async (tx) => {
    const rows = await tx.status.findMany({
      where: ownWhere(scope),
      select: { id: true, key: true, category: true, position: true },
    });
    const ids = new Set(order.map((o) => o.id));
    if (
      ids.size !== order.length ||
      order.length !== rows.length ||
      !rows.every((r) => ids.has(r.id))
    )
      return fail("not_found");
    // In a project, the workspace's statuses it offers count too; in the
    // workspace, so do the projects that hide some of them.
    const left = await categoriesLeft(tx, scope, order);
    if (left) return fail(left);

    for (const [position, { id, category }] of order.entries()) {
      const before = rows.find((r) => r.id === id);
      if (!before) continue;
      if (before.position === position && before.category === category)
        continue;
      await tx.status.update({ where: { id }, data: { position, category } });
      if (before.category !== category)
        await moveIssues(tx, scope.workspaceId, before, {
          key: before.key,
          category,
        });
    }
    return ok;
  });
  if ("error" in result) return result;
  await auditReorder(actorId, scope.workspaceId, "status");
  refresh(scope.workspaceId, actorId);
  return ok;
}

/**
 * Delete a status. Issues in it — and filters naming it — move to
 * `replacement` (a key the status's scope offers); without issues, none is
 * needed.
 */
export async function deleteStatus(
  id: string,
  replacement?: string,
): Promise<WorkflowResult> {
  const found = await db.status.findUnique({ where: { id } });
  if (!found) return fail("not_found");
  const scope = scopeOf(found);
  const actorId = await allow(scope);

  const result = await locked(scope.workspaceId, async (tx) => {
    const row = await tx.status.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    const left = await categoriesLeft(tx, scope, { id, category: null });
    if (left) return fail(left);

    const target = replacement
      ? await tx.status.findFirst({
          where: { ...offeredWhere(scope), key: replacement },
        })
      : null;
    if (replacement && (!target || target.id === id))
      return fail("replacement_invalid");
    const inUse = await tx.issue.count({
      where: { project: { workspaceId: scope.workspaceId }, status: row.key },
    });
    if (inUse > 0 && !target) return fail("replacement_invalid");

    if (target) {
      await moveIssues(tx, scope.workspaceId, row, target);
      await remapReferences(
        tx,
        scope.workspaceId,
        "status",
        new Map([[row.key, target.key]]),
      );
    }
    // Rules on the status go with it; one naming it elsewhere just stops
    // matching (BARY-285).
    await tx.workflowRule.deleteMany({
      where: { workspaceId: scope.workspaceId, status: row.key },
    });
    await tx.status.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.deleted", actorId, scope.workspaceId, "status", found);
  refresh(scope.workspaceId, actorId);
  return ok;
}

// ─── Priorities ──────────────────────────────────────────────────────────────

export interface PriorityInput extends CommonInput {
  urgent: boolean;
}

/** A new priority goes on top: the next level up in the workspace. */
export async function createPriority(
  workspaceId: string,
  input: PriorityInput,
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  const id = uid("pr");
  const result = await locked(scope.workspaceId, async (tx) => {
    const count = await tx.priority.count({ where: ownWhere(scope) });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.priority.findUnique({
          where: {
            workspaceId_key: { workspaceId: scope.workspaceId, key: k },
          },
          select: { id: true },
        })),
      common.name,
      "priority",
    );
    // Levels are unique across the workspace, its projects' included.
    const top = await tx.priority.findFirst({
      where: { workspaceId: scope.workspaceId },
      orderBy: { level: "desc" },
      select: { level: true },
    });
    await tx.priority.create({
      data: {
        id,
        ...ownWhere(scope),
        key,
        level: Math.max(top?.level ?? NO_PRIORITY, NO_PRIORITY) + 1,
        name: common.name,
        color: common.color,
        icon: common.icon,
        urgent: input.urgent === true,
      },
    });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.created", actorId, scope.workspaceId, "priority", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

export async function updatePriority(
  id: string,
  input: PriorityInput,
): Promise<WorkflowResult> {
  const row = await db.priority.findUnique({ where: { id } });
  if (!row) return fail("not_found");
  const scope = scopeOf(row);
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  // "No priority" is never urgent.
  const urgent = row.level !== NO_PRIORITY && input.urgent === true;

  await db.priority.update({
    where: { id },
    data: {
      name: common.name,
      color: common.color,
      icon: common.icon,
      urgent,
    },
  });
  await audit("workflow.updated", actorId, scope.workspaceId, "priority", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

/**
 * The scope's own priorities from lowest to highest, without "no priority",
 * which stays at level 0. They trade the levels they already hold among
 * themselves (so other scopes keep theirs), and issues and filters move
 * with them.
 */
export async function reorderPriorities(
  workspaceId: string,
  ids: string[],
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  if (!Array.isArray(ids)) return fail("not_found");

  const result = await locked(scope.workspaceId, async (tx) => {
    const all = await tx.priority.findMany({
      where: { workspaceId: scope.workspaceId },
      select: { id: true, level: true, projectId: true },
    });
    const movable = all.filter(
      (r) => r.projectId === scope.projectId && r.level !== NO_PRIORITY,
    );
    const unique = new Set(ids);
    if (
      unique.size !== ids.length ||
      ids.length !== movable.length ||
      !movable.every((r) => unique.has(r.id))
    )
      return fail("not_found");

    const levels = movable.map((r) => r.level).sort((a, b) => a - b);
    const levelOf = new Map(ids.map((id, i) => [id, levels[i]]));
    const map = new Map(
      movable.map((r) => [r.level, levelOf.get(r.id) ?? r.level]),
    );
    if ([...map].every(([from, to]) => from === to)) return { ok: false };

    // Levels are unique per workspace: park the moving ones below every
    // level in use first.
    const floor = Math.min(NO_PRIORITY, ...all.map((r) => r.level));
    for (const [i, r] of movable.entries())
      await tx.priority.update({
        where: { id: r.id },
        data: { level: floor - 1 - i },
      });
    for (const r of movable)
      await tx.priority.update({
        where: { id: r.id },
        data: { level: levelOf.get(r.id) ?? r.level },
      });
    await remapReferences(tx, scope.workspaceId, "priority", map);
    return { ok: true };
  });
  if ("error" in result) return result;
  if (result.ok) {
    await auditReorder(actorId, scope.workspaceId, "priority");
    refresh(scope.workspaceId, actorId);
  }
  return ok;
}

/**
 * Delete a priority; issues with it move to `replacementId` (a priority's
 * row id, which — unlike its level — a reorder meanwhile doesn't change,
 * offered in the priority's scope), or to "no priority" without one.
 */
export async function deletePriority(
  id: string,
  replacementId?: string,
): Promise<WorkflowResult> {
  const found = await db.priority.findUnique({ where: { id } });
  if (!found) return fail("not_found");
  if (found.level === NO_PRIORITY) return fail("no_priority_locked");
  const scope = scopeOf(found);
  const actorId = await allow(scope);

  const result = await locked(scope.workspaceId, async (tx) => {
    const row = await tx.priority.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    let to = NO_PRIORITY;
    if (replacementId) {
      const target = await tx.priority.findFirst({
        where: { ...offeredWhere(scope), id: replacementId },
      });
      if (!target || target.id === id) return fail("replacement_invalid");
      to = target.level;
    }
    await remapReferences(
      tx,
      scope.workspaceId,
      "priority",
      new Map([[row.level, to]]),
    );
    await tx.priority.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit(
    "workflow.deleted",
    actorId,
    scope.workspaceId,
    "priority",
    found,
  );
  refresh(scope.workspaceId, actorId);
  return ok;
}

// ─── Issue types ─────────────────────────────────────────────────────────────

export async function createIssueType(
  workspaceId: string,
  input: CommonInput,
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  const id = uid("it");
  const result = await locked(scope.workspaceId, async (tx) => {
    const count = await tx.issueType.count({ where: ownWhere(scope) });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.issueType.findUnique({
          where: {
            workspaceId_key: { workspaceId: scope.workspaceId, key: k },
          },
          select: { id: true },
        })),
      common.name,
      "type",
    );
    const last = await tx.issueType.findFirst({
      where: ownWhere(scope),
      orderBy: { position: "desc" },
      select: { position: true },
    });
    await tx.issueType.create({
      data: {
        id,
        ...ownWhere(scope),
        key,
        name: common.name,
        color: common.color,
        icon: common.icon,
        position: (last?.position ?? -1) + 1,
      },
    });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.created", actorId, scope.workspaceId, "type", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

export async function updateIssueType(
  id: string,
  input: CommonInput,
): Promise<WorkflowResult> {
  const row = await db.issueType.findUnique({ where: { id } });
  if (!row) return fail("not_found");
  const scope = scopeOf(row);
  const actorId = await allow(scope);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  await db.issueType.update({
    where: { id },
    data: { name: common.name, color: common.color, icon: common.icon },
  });
  await audit("workflow.updated", actorId, scope.workspaceId, "type", {
    id,
    name: common.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

export async function reorderIssueTypes(
  workspaceId: string,
  ids: string[],
  projectId?: string | null,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);
  if (!Array.isArray(ids)) return fail("not_found");

  const result = await locked(scope.workspaceId, async (tx) => {
    const rows = await tx.issueType.findMany({
      where: ownWhere(scope),
      select: { id: true, position: true },
    });
    const unique = new Set(ids);
    if (
      unique.size !== ids.length ||
      ids.length !== rows.length ||
      !rows.every((r) => unique.has(r.id))
    )
      return fail("not_found");
    for (const [position, id] of ids.entries())
      if (rows.find((r) => r.id === id)?.position !== position)
        await tx.issueType.update({ where: { id }, data: { position } });
    return ok;
  });
  if ("error" in result) return result;
  await auditReorder(actorId, scope.workspaceId, "type");
  refresh(scope.workspaceId, actorId);
  return ok;
}

/** Delete an issue type; issues of it become `replacement` (a key its
 *  scope offers). */
export async function deleteIssueType(
  id: string,
  replacement?: string,
): Promise<WorkflowResult> {
  const found = await db.issueType.findUnique({ where: { id } });
  if (!found) return fail("not_found");
  const scope = scopeOf(found);
  const actorId = await allow(scope);

  const result = await locked(scope.workspaceId, async (tx) => {
    const row = await tx.issueType.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    if (!(await typesLeft(tx, scope, id))) return fail("last_type");

    const target = replacement
      ? await tx.issueType.findFirst({
          where: { ...offeredWhere(scope), key: replacement },
        })
      : null;
    if (replacement && (!target || target.id === id))
      return fail("replacement_invalid");
    const inUse = await tx.issue.count({
      where: { project: { workspaceId: scope.workspaceId }, type: row.key },
    });
    if (inUse > 0 && !target) return fail("replacement_invalid");

    if (target)
      await remapReferences(
        tx,
        scope.workspaceId,
        "type",
        new Map([[row.key, target.key]]),
      );
    await tx.issueType.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.deleted", actorId, scope.workspaceId, "type", found);
  refresh(scope.workspaceId, actorId);
  return ok;
}

// ─── Hiding workspace values in a project ────────────────────────────────────

/**
 * Whether `projectId` offers the workspace value `id` (BARY-283). Hidden, it
 * is no longer offered there; issues that carry it keep it, like a hidden
 * workspace label. The project still has to offer a done and an open
 * status, and at least one type; "no priority" can't be hidden.
 */
export async function setWorkflowValueHidden(
  kind: WorkflowKind,
  id: string,
  projectId: string,
  hidden: boolean,
): Promise<WorkflowResult> {
  // Called from the client: check what TypeScript can't promise.
  if (
    !["status", "priority", "type"].includes(kind) ||
    typeof id !== "string" ||
    typeof projectId !== "string" ||
    !projectId ||
    typeof hidden !== "boolean"
  )
    return fail("not_found");
  const row =
    kind === "status"
      ? await db.status.findUnique({ where: { id } })
      : kind === "priority"
        ? await db.priority.findUnique({ where: { id } })
        : await db.issueType.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const scope = await scopeFor(row.workspaceId, projectId);
  if (!scope || scope.workspaceId !== row.workspaceId) return fail("not_found");
  const actorId = await allow(scope);
  if (kind === "priority" && "level" in row && row.level === NO_PRIORITY)
    return fail("no_priority_locked");

  const result = await locked(scope.workspaceId, async (tx) => {
    if (hidden && kind === "status") {
      const left = await categoriesLeft(tx, scope, { id, category: null });
      if (left) return fail(left);
    }
    if (hidden && kind === "type" && !(await typesLeft(tx, scope, id)))
      return fail("last_type");
    const key = { projectId, ...hiddenKey(kind, id) };
    if (kind === "status") {
      if (hidden)
        await tx.projectHiddenStatus.upsert({
          where: { projectId_statusId: { projectId, statusId: id } },
          create: { projectId, statusId: id },
          update: {},
        });
      else await tx.projectHiddenStatus.deleteMany({ where: key });
    } else if (kind === "priority") {
      if (hidden)
        await tx.projectHiddenPriority.upsert({
          where: { projectId_priorityId: { projectId, priorityId: id } },
          create: { projectId, priorityId: id },
          update: {},
        });
      else await tx.projectHiddenPriority.deleteMany({ where: key });
    } else if (hidden)
      await tx.projectHiddenIssueType.upsert({
        where: { projectId_issueTypeId: { projectId, issueTypeId: id } },
        create: { projectId, issueTypeId: id },
        update: {},
      });
    else await tx.projectHiddenIssueType.deleteMany({ where: key });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.updated", actorId, scope.workspaceId, kind, {
    id,
    name: row.name,
  });
  refresh(scope.workspaceId, actorId);
  return ok;
}

function hiddenKey(kind: WorkflowKind, id: string) {
  return kind === "status"
    ? { statusId: id }
    : kind === "priority"
      ? { priorityId: id }
      : { issueTypeId: id };
}
