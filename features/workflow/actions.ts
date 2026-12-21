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
// issues, filters and the API refer to them. Priorities are ordered by their
// level, so reordering renumbers the levels and moves every reference along.

const LIMITS = { name: 40, short: 12, perKind: 50 } as const;
const COLOR = /^#[0-9a-f]{6}$/i;
const OPEN_CATEGORIES: StatusCategory[] = ["backlog", "unstarted", "started"];

type Tx = Prisma.TransactionClient;

const fail = (error: WorkflowError): WorkflowResult => ({ error });
const ok: WorkflowResult = { ok: true };

async function allow(workspaceId: string): Promise<string> {
  return requirePermission("config.manage", { workspaceId });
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
  tx: Tx | typeof db,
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
  if (!after.includes("completed")) return "last_completed";
  if (!after.some((c) => OPEN_CATEGORIES.includes(c))) return "last_open";
  return null;
}

/** Only one status is the default for new issues. */
async function clearDefault(tx: Tx, workspaceId: string, except: string) {
  await tx.status.updateMany({
    where: { workspaceId, isDefault: true, id: { not: except } },
    data: { isDefault: false },
  });
}

/**
 * An issue's `closedAt` follows its status's category (BARY-161). When a
 * status moves between open and closed, its issues follow.
 */
async function syncClosedAt(
  tx: Tx,
  workspaceId: string,
  key: string,
  category: StatusCategory,
) {
  const where = { project: { workspaceId }, status: key };
  if (isClosedCategory(category))
    await tx.issue.updateMany({
      where: { ...where, closedAt: null },
      data: { closedAt: new Date() },
    });
  else
    await tx.issue.updateMany({
      where: { ...where, closedAt: { not: null } },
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
  const count = await db.status.count({ where: { workspaceId } });
  if (count >= LIMITS.perKind) return fail("limit_reached");

  const key = await uniqueKey(
    async (k) =>
      !!(await db.status.findUnique({
        where: { workspaceId_key: { workspaceId, key: k } },
        select: { id: true },
      })),
    common.name,
    "status",
  );
  // At the end of its category, so it lands where it belongs on the board:
  // after the last status of the same or an earlier category.
  const rows = await db.status.findMany({
    where: { workspaceId, projectId: null },
    select: { position: true, category: true },
  });
  const rank = (c: StatusCategory) => STATUS_CATEGORIES.indexOf(c);
  const before = rows.filter((r) => rank(r.category) <= rank(input.category));
  const position = before.length
    ? Math.max(...before.map((r) => r.position)) + 1
    : 0;
  const id = uid("st");
  await db.$transaction(async (tx) => {
    // Make room: everything from there on moves one down.
    await tx.status.updateMany({
      where: { workspaceId, projectId: null, position: { gte: position } },
      data: { position: { increment: 1 } },
    });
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
        position,
      },
    });
    if (input.isDefault) await clearDefault(tx, workspaceId, id);
  });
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
  const row = await db.status.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const actorId = await allow(row.workspaceId);
  const common = clean(input);
  if (!common.ok) return fail(common.error);
  const short = cleanShort(input.short, common.name);
  if (short === null) return fail("short_invalid");
  if (!isCategory(input.category)) return fail("category_invalid");
  if (input.category !== row.category) {
    const left = await categoriesLeft(db, row.workspaceId, {
      id,
      category: input.category,
    });
    if (left) return fail(left);
  }

  await db.$transaction(async (tx) => {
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
    if (input.isDefault) await clearDefault(tx, row.workspaceId, id);
    if (isClosedCategory(input.category) !== isClosedCategory(row.category))
      await syncClosedAt(tx, row.workspaceId, row.key, input.category);
  });
  await audit("workflow.updated", actorId, row.workspaceId, "status", {
    id,
    name: common.name,
  });
  refresh(row.workspaceId, actorId);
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
  const rows = await db.status.findMany({
    where: { workspaceId, projectId: null },
    select: { id: true, key: true, category: true },
  });
  const ids = new Set(order.map((o) => o.id));
  if (
    ids.size !== rows.length ||
    !rows.every((r) => ids.has(r.id)) ||
    !order.every((o) => isCategory(o.category))
  )
    return fail("not_found");
  const categories = order.map((o) => o.category);
  if (!categories.includes("completed")) return fail("last_completed");
  if (!categories.some((c) => OPEN_CATEGORIES.includes(c)))
    return fail("last_open");

  await db.$transaction(async (tx) => {
    for (const [position, { id, category }] of order.entries()) {
      const before = rows.find((r) => r.id === id);
      await tx.status.update({
        where: { id },
        data: { position, category },
      });
      if (
        before &&
        isClosedCategory(before.category) !== isClosedCategory(category)
      )
        await syncClosedAt(tx, workspaceId, before.key, category);
    }
  });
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
  const row = await db.status.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const actorId = await allow(row.workspaceId);
  const left = await categoriesLeft(db, row.workspaceId, {
    id,
    category: null,
  });
  if (left) return fail(left);

  const inUse = await db.issue.count({
    where: { project: { workspaceId: row.workspaceId }, status: row.key },
  });
  const target = replacement
    ? await db.status.findUnique({
        where: {
          workspaceId_key: { workspaceId: row.workspaceId, key: replacement },
        },
      })
    : null;
  if (inUse > 0 && (!target || target.id === id || target.projectId))
    return fail("replacement_invalid");

  await db.$transaction(async (tx) => {
    if (target && target.id !== id) {
      await remapReferences(
        tx,
        row.workspaceId,
        "status",
        new Map([[row.key, target.key]]),
      );
      if (isClosedCategory(target.category) !== isClosedCategory(row.category))
        await syncClosedAt(tx, row.workspaceId, target.key, target.category);
    }
    await tx.status.delete({ where: { id } });
  });
  await audit("workflow.deleted", actorId, row.workspaceId, "status", row);
  refresh(row.workspaceId, actorId);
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
  const count = await db.priority.count({ where: { workspaceId } });
  if (count >= LIMITS.perKind) return fail("limit_reached");

  const key = await uniqueKey(
    async (k) =>
      !!(await db.priority.findUnique({
        where: { workspaceId_key: { workspaceId, key: k } },
        select: { id: true },
      })),
    common.name,
    "priority",
  );
  const top = await db.priority.findFirst({
    where: { workspaceId },
    orderBy: { level: "desc" },
    select: { level: true },
  });
  const id = uid("pr");
  await db.priority.create({
    data: {
      id,
      workspaceId,
      key,
      level: (top?.level ?? NO_PRIORITY) + 1,
      name: common.name,
      color: common.color,
      icon: common.icon,
      urgent: input.urgent === true,
    },
  });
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
  const rows = await db.priority.findMany({
    where: { workspaceId, projectId: null },
    select: { id: true, level: true },
  });
  const movable = rows.filter((r) => r.level !== NO_PRIORITY);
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
  if ([...map].every(([from, to]) => from === to)) return ok;

  await db.$transaction(async (tx) => {
    // Levels are unique per workspace: park them out of the way first.
    for (const r of movable)
      await tx.priority.update({
        where: { id: r.id },
        data: { level: -1000 - r.level },
      });
    for (const r of movable)
      await tx.priority.update({
        where: { id: r.id },
        data: { level: levelOf.get(r.id) ?? r.level },
      });
    await remapReferences(tx, workspaceId, "priority", map);
  });
  refresh(workspaceId, actorId);
  return ok;
}

/** Delete a priority; issues with it move to `replacement` (a level). */
export async function deletePriority(
  id: string,
  replacement?: number,
): Promise<WorkflowResult> {
  const row = await db.priority.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  if (row.level === NO_PRIORITY) return fail("no_priority_locked");
  const actorId = await allow(row.workspaceId);

  // With no replacement given, issues fall back to "no priority".
  const to = replacement ?? NO_PRIORITY;
  const target = await db.priority.findUnique({
    where: { workspaceId_level: { workspaceId: row.workspaceId, level: to } },
  });
  if (to !== NO_PRIORITY && (!target || target.id === id || target.projectId))
    return fail("replacement_invalid");

  await db.$transaction(async (tx) => {
    await remapReferences(
      tx,
      row.workspaceId,
      "priority",
      new Map([[row.level, to]]),
    );
    await tx.priority.delete({ where: { id } });
  });
  await audit("workflow.deleted", actorId, row.workspaceId, "priority", row);
  refresh(row.workspaceId, actorId);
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
  const count = await db.issueType.count({ where: { workspaceId } });
  if (count >= LIMITS.perKind) return fail("limit_reached");

  const key = await uniqueKey(
    async (k) =>
      !!(await db.issueType.findUnique({
        where: { workspaceId_key: { workspaceId, key: k } },
        select: { id: true },
      })),
    common.name,
    "type",
  );
  const last = await db.issueType.findFirst({
    where: { workspaceId, projectId: null },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  const id = uid("it");
  await db.issueType.create({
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
  const rows = await db.issueType.findMany({
    where: { workspaceId, projectId: null },
    select: { id: true },
  });
  const unique = new Set(ids);
  if (
    unique.size !== ids.length ||
    ids.length !== rows.length ||
    !rows.every((r) => unique.has(r.id))
  )
    return fail("not_found");

  await db.$transaction(
    ids.map((id, position) =>
      db.issueType.update({ where: { id }, data: { position } }),
    ),
  );
  refresh(workspaceId, actorId);
  return ok;
}

/** Delete an issue type; issues of it become `replacement` (a key). */
export async function deleteIssueType(
  id: string,
  replacement?: string,
): Promise<WorkflowResult> {
  const row = await db.issueType.findUnique({ where: { id } });
  if (!row || row.projectId) return fail("not_found");
  const actorId = await allow(row.workspaceId);
  const others = await db.issueType.count({
    where: { workspaceId: row.workspaceId, projectId: null, id: { not: id } },
  });
  if (others === 0) return fail("last_type");

  const inUse = await db.issue.count({
    where: { project: { workspaceId: row.workspaceId }, type: row.key },
  });
  const target = replacement
    ? await db.issueType.findUnique({
        where: {
          workspaceId_key: { workspaceId: row.workspaceId, key: replacement },
        },
      })
    : null;
  if (inUse > 0 && (!target || target.id === id || target.projectId))
    return fail("replacement_invalid");

  await db.$transaction(async (tx) => {
    if (target && target.id !== id)
      await remapReferences(
        tx,
        row.workspaceId,
        "type",
        new Map([[row.key, target.key]]),
      );
    await tx.issueType.delete({ where: { id } });
  });
  await audit("workflow.deleted", actorId, row.workspaceId, "type", row);
  refresh(row.workspaceId, actorId);
  return ok;
}
