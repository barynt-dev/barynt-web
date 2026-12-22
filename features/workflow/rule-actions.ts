"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { requirePermission } from "@/lib/permissions";
import { recordProjectChange } from "@/lib/realtime/store";
import { STATUS_ORDER } from "@/lib/statuses";
import { uid } from "@/lib/utils/id";
import {
  cleanConfig,
  isRuleKind,
  isTemplateKey,
  needsConfig,
  type RuleConfig,
  type RuleKind,
  templateRules,
} from "@/lib/workflow-rules";
import type { WorkflowError, WorkflowResult } from "./types";

// Editing a scope's workflow rules (BARY-285). The page holds one rule per
// status and kind: adding a kind a status already has merges the choices
// into it, so a status never shows the same block twice. Changing rules
// needs `config.manage` in the scope, like the statuses themselves.

type Tx = Prisma.TransactionClient;

interface Scope {
  workspaceId: string;
  projectId: string | null;
}

const fail = (error: WorkflowError): WorkflowResult => ({ error });
const ok: WorkflowResult = { ok: true };

async function scopeFor(
  workspaceId: string,
  projectId?: string | null,
): Promise<Scope | null> {
  if (!projectId) return { workspaceId, projectId: null };
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  return project?.workspaceId === workspaceId
    ? { workspaceId, projectId }
    : null;
}

function allow(scope: Scope): Promise<string> {
  return scope.projectId
    ? requirePermission("config.manage", { projectId: scope.projectId })
    : requirePermission("config.manage", { workspaceId: scope.workspaceId });
}

/** One rule change at a time per workspace, like the values. */
function locked<T>(workspaceId: string, body: (tx: Tx) => Promise<T>) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workflow:${workspaceId}`}))`;
    return body(tx);
  });
}

/** The statuses a scope offers, in board order. */
async function scopeStatuses(tx: Tx, scope: Scope) {
  const rows = await tx.status.findMany({
    where: scope.projectId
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
      : { workspaceId: scope.workspaceId, projectId: null },
    orderBy: STATUS_ORDER,
    select: { key: true, category: true },
  });
  return rows.map((s) => ({ id: s.key, category: s.category }));
}

async function projectRoleKeys(tx: Tx, scope: Scope): Promise<Set<string>> {
  const rows = await tx.role.findMany({
    where: {
      scope: "PROJECT",
      key: { not: "blocked" },
      OR: [
        { system: true },
        { workspaceId: scope.workspaceId, projectId: null },
        ...(scope.projectId ? [{ projectId: scope.projectId }] : []),
      ],
    },
    select: { key: true },
  });
  return new Set(rows.map((r) => r.key));
}

/**
 * The config with only statuses and roles the scope has. `null` when a kind
 * that needs a choice is left without one.
 */
async function validConfig(
  tx: Tx,
  scope: Scope,
  kind: RuleKind,
  raw: unknown,
  statusKeys: Set<string>,
): Promise<RuleConfig | null> {
  const config = cleanConfig(kind, raw);
  if (config.targets)
    config.targets = config.targets.filter((k) => statusKeys.has(k));
  if (config.from) config.from = config.from.filter((k) => statusKeys.has(k));
  if (config.roles) {
    const roles = await projectRoleKeys(tx, scope);
    config.roles = config.roles.filter((k) => roles.has(k));
  }
  const list = config.targets ?? config.from ?? config.roles ?? config.fields;
  if (needsConfig(kind) && (!list || list.length === 0)) return null;
  return config;
}

const merge = (a: string[] = [], b: string[] = []) => [
  ...new Set([...a, ...b]),
];

function mergeConfig(a: RuleConfig, b: RuleConfig): RuleConfig {
  return {
    ...(a.targets || b.targets ? { targets: merge(a.targets, b.targets) } : {}),
    ...(a.from || b.from ? { from: merge(a.from, b.from) } : {}),
    ...(a.roles || b.roles ? { roles: merge(a.roles, b.roles) } : {}),
    ...(a.fields || b.fields
      ? { fields: merge(a.fields, b.fields) as RuleConfig["fields"] }
      : {}),
  };
}

async function done(scope: Scope, actorId: string, label: string) {
  await recordAudit({
    action: "workflow.rules.changed",
    actorId,
    target: {
      type: "workflowRule",
      id: scope.projectId ?? scope.workspaceId,
      label,
    },
    workspaceId: scope.workspaceId,
  });
  revalidatePath("/", "layout");
  recordProjectChange(scope.workspaceId, actorId);
}

/** Puts a block on a status; merges into the rule of the same kind there. */
export async function addWorkflowRule(
  workspaceId: string,
  projectId: string | null,
  status: string,
  kind: string,
  config: unknown = {},
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  if (!isRuleKind(kind)) return fail("rule_invalid");
  const actorId = await allow(scope);

  const result = await locked(workspaceId, async (tx) => {
    const statuses = await scopeStatuses(tx, scope);
    const keys = new Set(statuses.map((s) => s.id));
    if (!keys.has(status)) return fail("rule_invalid");
    const clean = await validConfig(tx, scope, kind, config, keys);
    if (!clean) return fail("rule_invalid");

    const existing = await tx.workflowRule.findFirst({
      where: { ...scope, status, kind },
    });
    if (existing) {
      await tx.workflowRule.update({
        where: { id: existing.id },
        data: {
          config: mergeConfig(
            cleanConfig(kind, existing.config),
            clean,
          ) as Prisma.InputJsonValue,
          template: null,
        },
      });
    } else {
      await tx.workflowRule.create({
        data: {
          id: uid("wr"),
          ...scope,
          status,
          kind,
          config: clean as Prisma.InputJsonValue,
        },
      });
    }
    return ok;
  });
  if ("error" in result) return result;
  await done(scope, actorId, `Workflow: ${kind} on ${status}`);
  return ok;
}

async function ownRule(id: string) {
  const rule = await db.workflowRule.findUnique({ where: { id } });
  if (!rule || !isRuleKind(rule.kind)) return null;
  return {
    rule,
    kind: rule.kind,
    scope: { workspaceId: rule.workspaceId, projectId: rule.projectId },
  };
}

/** Replaces a rule's choices. An empty choice removes the rule. */
export async function updateWorkflowRule(
  id: string,
  config: unknown,
): Promise<WorkflowResult> {
  const found = await ownRule(id);
  if (!found) return fail("not_found");
  const { rule, kind, scope } = found;
  const actorId = await allow(scope);

  const result = await locked(scope.workspaceId, async (tx) => {
    const keys = new Set((await scopeStatuses(tx, scope)).map((s) => s.id));
    const clean = await validConfig(tx, scope, kind, config, keys);
    if (!clean) {
      await tx.workflowRule.deleteMany({ where: { id } });
      return ok;
    }
    await tx.workflowRule.update({
      where: { id },
      data: { config: clean as Prisma.InputJsonValue, template: null },
    });
    return ok;
  });
  if ("error" in result) return result;
  await done(scope, actorId, `Workflow: ${kind} on ${rule.status}`);
  return ok;
}

export async function deleteWorkflowRule(id: string): Promise<WorkflowResult> {
  const found = await ownRule(id);
  if (!found) return fail("not_found");
  const { rule, kind, scope } = found;
  const actorId = await allow(scope);
  await db.workflowRule.deleteMany({ where: { id } });
  await done(scope, actorId, `Workflow: ${kind} removed from ${rule.status}`);
  return ok;
}

/**
 * Locks or unlocks the move from `status` to `target` — the chips under
 * "Moves on to". Kept as the status's one `block` rule.
 */
export async function setTransitionLocked(
  workspaceId: string,
  projectId: string | null,
  status: string,
  target: string,
  lockedMove: boolean,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  const actorId = await allow(scope);

  const result = await locked(workspaceId, async (tx) => {
    const keys = new Set((await scopeStatuses(tx, scope)).map((s) => s.id));
    if (!keys.has(status) || !keys.has(target) || status === target)
      return fail("rule_invalid");
    const existing = await tx.workflowRule.findFirst({
      where: { ...scope, status, kind: "block" },
    });
    const current = existing
      ? (cleanConfig("block", existing.config).targets ?? [])
      : [];
    const targets = lockedMove
      ? merge(current, [target])
      : current.filter((k) => k !== target);
    if (existing && targets.length === 0)
      await tx.workflowRule.delete({ where: { id: existing.id } });
    else if (existing)
      await tx.workflowRule.update({
        where: { id: existing.id },
        data: { config: { targets }, template: null },
      });
    else if (targets.length > 0)
      await tx.workflowRule.create({
        data: {
          id: uid("wr"),
          ...scope,
          status,
          kind: "block",
          config: { targets },
        },
      });
    return ok;
  });
  if ("error" in result) return result;
  await done(
    scope,
    actorId,
    `Workflow: ${status} → ${target} ${lockedMove ? "locked" : "allowed"}`,
  );
  return ok;
}

/**
 * Replaces the scope's own rules with a template's. In a project only the
 * project's rules change; the workspace's keep applying.
 */
export async function applyWorkflowTemplate(
  workspaceId: string,
  projectId: string | null,
  template: string,
): Promise<WorkflowResult> {
  const scope = await scopeFor(workspaceId, projectId);
  if (!scope) return fail("not_found");
  if (!isTemplateKey(template)) return fail("rule_invalid");
  const actorId = await allow(scope);

  await locked(workspaceId, async (tx) => {
    const statuses = await scopeStatuses(tx, scope);
    await tx.workflowRule.deleteMany({ where: { ...scope } });
    const drafts = templateRules(template, statuses);
    if (drafts.length > 0)
      await tx.workflowRule.createMany({
        data: drafts.map((d) => ({
          id: uid("wr"),
          ...scope,
          status: d.status,
          kind: d.kind,
          config: d.config as Prisma.InputJsonValue,
          template,
        })),
      });
  });
  await done(scope, actorId, `Workflow template: ${template}`);
  return ok;
}
