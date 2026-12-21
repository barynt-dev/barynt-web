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

// A workspace's own statuses, priorities and issue types (BARY-282). Every
// action needs `config.manage` in the workspace and works on its
// workspace-wide values; project-only values come with BARY-283.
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

async function allow(workspaceId: string): Promise<string> {
  return requirePermission("config.manage", { workspaceId });
}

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
 * Whether the workspace still has a `completed` and an open status once
 * `change` is applied — without one, issues could no longer be finished, or
 * no longer be started.
 */
async function categoriesLeft(
  tx: Tx,
  workspaceId: string,
  change: { id: string; category: StatusCategory | null },
): Promise<WorkflowError | null> {
  const rows = await tx.status.findMany({
    where: { workspaceId, projectId: null },
    select: { id: true, category: true },
  });
  const after = rows.flatMap((r) =>
    r.id === change.id
      ? change.category
        ? [change.category]
        : []
      : [r.category],
  );
  return categoryError(after);
}

function categoryError(categories: StatusCategory[]): WorkflowError | null {
  if (!categories.includes("completed")) return "last_completed";
  if (!categories.some((c) => OPEN_CATEGORIES.includes(c))) return "last_open";
  return null;
}

/** Only one workspace-wide status is the default for new issues. */
async function clearDefault(tx: Tx, workspaceId: string, except: string) {
  await tx.status.updateMany({
    where: {
      workspaceId,
      projectId: null,
      isDefault: true,
      id: { not: except },
    },
    data: { isDefault: false },
  });
}

/**
 * Put status `id` at the end of `category` on the board — after the last
 * status of the same or an earlier category — and number the workspace's
 * statuses from 0 again.
 */
async function placeStatus(
  tx: Tx,
  workspaceId: string,
  id: string,
  category: StatusCategory,
) {
  const rows = await tx.status.findMany({
    where: { workspaceId, projectId: null },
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

export async function createStatus(
  workspaceId: string,
  input: StatusInput,
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  const short = cleanShort(input.short, common.name);
  if (short === null) return fail("short_invalid");
  if (!isCategory(input.category)) return fail("category_invalid");

  const id = uid("st");
  const result = await locked(workspaceId, async (tx) => {
    const count = await tx.status.count({ where: { workspaceId } });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.status.findUnique({
          where: { workspaceId_key: { workspaceId, key: k } },
          select: { id: true },
        })),
      common.name,
      "status",
    );
    await tx.status.create({
      data: {
        id,
        workspaceId,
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
    await placeStatus(tx, workspaceId, id, input.category);
    if (input.isDefault) await clearDefault(tx, workspaceId, id);
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.created", actorId, workspaceId, "status", {
    id,
    name: common.name,
  });
  refresh(workspaceId, actorId);
  return ok;
}

export async function updateStatus(
  id: string,
  input: StatusInput,
): Promise<WorkflowResult> {
  const found = await db.status.findUnique({ where: { id } });
  if (!found || found.projectId) return fail("not_found");
  const workspaceId = found.workspaceId;
  const actorId = await allow(workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  const short = cleanShort(input.short, common.name);
  if (short === null) return fail("short_invalid");
  if (!isCategory(input.category)) return fail("category_invalid");

  const result = await locked(workspaceId, async (tx) => {
    const row = await tx.status.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    const moved = input.category !== row.category;
    if (moved) {
      const left = await categoriesLeft(tx, workspaceId, {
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
    if (input.isDefault) await clearDefault(tx, workspaceId, id);
    if (moved) {
      await placeStatus(tx, workspaceId, id, input.category);
      await moveIssues(tx, workspaceId, row, {
        key: row.key,
        category: input.category,
      });
    }
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.updated", actorId, workspaceId, "status", {
    id,
    name: common.name,
  });
  refresh(workspaceId, actorId);
  return ok;
}

/**
 * The statuses in their new board order, each with its category — dragging
 * a status into another category's group moves it there.
 */
export async function reorderStatuses(
  workspaceId: string,
  order: { id: string; category: StatusCategory }[],
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  if (!Array.isArray(order) || !order.every((o) => isCategory(o?.category)))
    return fail("not_found");

  const result = await locked(workspaceId, async (tx) => {
    const rows = await tx.status.findMany({
      where: { workspaceId, projectId: null },
      select: { id: true, key: true, category: true, position: true },
    });
    const ids = new Set(order.map((o) => o.id));
    if (
      ids.size !== order.length ||
      order.length !== rows.length ||
      !rows.every((r) => ids.has(r.id))
    )
      return fail("not_found");
    const left = categoryError(order.map((o) => o.category));
    if (left) return fail(left);

    for (const [position, { id, category }] of order.entries()) {
      const before = rows.find((r) => r.id === id);
      if (!before) continue;
      if (before.position === position && before.category === category)
        continue;
      await tx.status.update({ where: { id }, data: { position, category } });
      if (before.category !== category)
        await moveIssues(tx, workspaceId, before, {
          key: before.key,
          category,
        });
    }
    return ok;
  });
  if ("error" in result) return result;
  await auditReorder(actorId, workspaceId, "status");
  refresh(workspaceId, actorId);
  return ok;
}

/**
 * Delete a status. Issues in it — and filters naming it — move to
 * `replacement` (a key); without issues, none is needed.
 */
export async function deleteStatus(
  id: string,
  replacement?: string,
): Promise<WorkflowResult> {
  const found = await db.status.findUnique({ where: { id } });
  if (!found || found.projectId) return fail("not_found");
  const workspaceId = found.workspaceId;
  const actorId = await allow(workspaceId);

  const result = await locked(workspaceId, async (tx) => {
    const row = await tx.status.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    const left = await categoriesLeft(tx, workspaceId, {
      id,
      category: null,
    });
    if (left) return fail(left);

    const target = replacement
      ? await tx.status.findUnique({
          where: { workspaceId_key: { workspaceId, key: replacement } },
        })
      : null;
    // A replacement, when given, has to be another workspace-wide status.
    if (replacement && (!target || target.id === id || target.projectId))
      return fail("replacement_invalid");
    const inUse = await tx.issue.count({
      where: { project: { workspaceId }, status: row.key },
    });
    if (inUse > 0 && !target) return fail("replacement_invalid");

    if (target) {
      await moveIssues(tx, workspaceId, row, target);
      await remapReferences(
        tx,
        workspaceId,
        "status",
        new Map([[row.key, target.key]]),
      );
    }
    await tx.status.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.deleted", actorId, workspaceId, "status", found);
  refresh(workspaceId, actorId);
  return ok;
}

// ─── Priorities ──────────────────────────────────────────────────────────────

export interface PriorityInput extends CommonInput {
  urgent: boolean;
}

/** A new priority goes on top: the next level up. */
export async function createPriority(
  workspaceId: string,
  input: PriorityInput,
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  const id = uid("pr");
  const result = await locked(workspaceId, async (tx) => {
    const count = await tx.priority.count({ where: { workspaceId } });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.priority.findUnique({
          where: { workspaceId_key: { workspaceId, key: k } },
          select: { id: true },
        })),
      common.name,
      "priority",
    );
    const top = await tx.priority.findFirst({
      where: { workspaceId },
      orderBy: { level: "desc" },
      select: { level: true },
    });
    await tx.priority.create({
      data: {
        id,
        workspaceId,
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
  await audit("workflow.created", actorId, workspaceId, "priority", {
    id,
    name: common.name,
  });
  refresh(workspaceId, actorId);
  return ok;
}

export async function updatePriority(
  id: string,
  input: PriorityInput,
): Promise<WorkflowResult> {
  const row = await db.priority.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const actorId = await allow(row.workspaceId);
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
  await audit("workflow.updated", actorId, row.workspaceId, "priority", {
    id,
    name: common.name,
  });
  refresh(row.workspaceId, actorId);
  return ok;
}

/**
 * The workspace-wide priorities from lowest to highest, without "no
 * priority", which stays at level 0. They trade the levels they already hold
 * among themselves (so a project's own priorities keep theirs), and issues
 * and filters move with them.
 */
export async function reorderPriorities(
  workspaceId: string,
  ids: string[],
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  if (!Array.isArray(ids)) return fail("not_found");

  const result = await locked(workspaceId, async (tx) => {
    const all = await tx.priority.findMany({
      where: { workspaceId },
      select: { id: true, level: true, projectId: true },
    });
    const movable = all.filter(
      (r) => r.projectId === null && r.level !== NO_PRIORITY,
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
    await remapReferences(tx, workspaceId, "priority", map);
    return { ok: true };
  });
  if ("error" in result) return result;
  if (result.ok) {
    await auditReorder(actorId, workspaceId, "priority");
    refresh(workspaceId, actorId);
  }
  return ok;
}

/**
 * Delete a priority; issues with it move to `replacementId` (a priority's
 * row id, which — unlike its level — a reorder meanwhile doesn't change),
 * or to "no priority" without one.
 */
export async function deletePriority(
  id: string,
  replacementId?: string,
): Promise<WorkflowResult> {
  const found = await db.priority.findUnique({ where: { id } });
  if (!found || found.projectId) return fail("not_found");
  if (found.level === NO_PRIORITY) return fail("no_priority_locked");
  const workspaceId = found.workspaceId;
  const actorId = await allow(workspaceId);

  const result = await locked(workspaceId, async (tx) => {
    const row = await tx.priority.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    let to = NO_PRIORITY;
    if (replacementId) {
      const target = await tx.priority.findUnique({
        where: { id: replacementId },
      });
      if (
        !target ||
        target.id === id ||
        target.workspaceId !== workspaceId ||
        target.projectId
      )
        return fail("replacement_invalid");
      to = target.level;
    }
    await remapReferences(
      tx,
      workspaceId,
      "priority",
      new Map([[row.level, to]]),
    );
    await tx.priority.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.deleted", actorId, workspaceId, "priority", found);
  refresh(workspaceId, actorId);
  return ok;
}

// ─── Issue types ─────────────────────────────────────────────────────────────

export async function createIssueType(
  workspaceId: string,
  input: CommonInput,
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  const id = uid("it");
  const result = await locked(workspaceId, async (tx) => {
    const count = await tx.issueType.count({ where: { workspaceId } });
    if (count >= LIMITS.perKind) return fail("limit_reached");
    const key = await uniqueKey(
      async (k) =>
        !!(await tx.issueType.findUnique({
          where: { workspaceId_key: { workspaceId, key: k } },
          select: { id: true },
        })),
      common.name,
      "type",
    );
    const last = await tx.issueType.findFirst({
      where: { workspaceId, projectId: null },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    await tx.issueType.create({
      data: {
        id,
        workspaceId,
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
  await audit("workflow.created", actorId, workspaceId, "type", {
    id,
    name: common.name,
  });
  refresh(workspaceId, actorId);
  return ok;
}

export async function updateIssueType(
  id: string,
  input: CommonInput,
): Promise<WorkflowResult> {
  const row = await db.issueType.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const actorId = await allow(row.workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);

  await db.issueType.update({
    where: { id },
    data: { name: common.name, color: common.color, icon: common.icon },
  });
  await audit("workflow.updated", actorId, row.workspaceId, "type", {
    id,
    name: common.name,
  });
  refresh(row.workspaceId, actorId);
  return ok;
}

export async function reorderIssueTypes(
  workspaceId: string,
  ids: string[],
): Promise<WorkflowResult> {
  const actorId = await allow(workspaceId);
  if (!Array.isArray(ids)) return fail("not_found");

  const result = await locked(workspaceId, async (tx) => {
    const rows = await tx.issueType.findMany({
      where: { workspaceId, projectId: null },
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
  await auditReorder(actorId, workspaceId, "type");
  refresh(workspaceId, actorId);
  return ok;
}

/** Delete an issue type; issues of it become `replacement` (a key). */
export async function deleteIssueType(
  id: string,
  replacement?: string,
): Promise<WorkflowResult> {
  const found = await db.issueType.findUnique({ where: { id } });
  if (!found || found.projectId) return fail("not_found");
  const workspaceId = found.workspaceId;
  const actorId = await allow(workspaceId);

  const result = await locked(workspaceId, async (tx) => {
    const row = await tx.issueType.findUnique({ where: { id } });
    if (!row) return fail("not_found");
    const others = await tx.issueType.count({
      where: { workspaceId, projectId: null, id: { not: id } },
    });
    if (others === 0) return fail("last_type");

    const target = replacement
      ? await tx.issueType.findUnique({
          where: { workspaceId_key: { workspaceId, key: replacement } },
        })
      : null;
    if (replacement && (!target || target.id === id || target.projectId))
      return fail("replacement_invalid");
    const inUse = await tx.issue.count({
      where: { project: { workspaceId }, type: row.key },
    });
    if (inUse > 0 && !target) return fail("replacement_invalid");

    if (target)
      await remapReferences(
        tx,
        workspaceId,
        "type",
        new Map([[row.key, target.key]]),
      );
    await tx.issueType.delete({ where: { id } });
    return ok;
  });
  if ("error" in result) return result;
  await audit("workflow.deleted", actorId, workspaceId, "type", found);
  refresh(workspaceId, actorId);
  return ok;
}
