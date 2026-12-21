import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";

// Where a workspace's statuses, priorities and issue types are referenced:
// the issues themselves, and every stored filter rule (saved views, their
// dashboard widgets, dashboard layouts, custom widgets, issue layouts' show
// rules). A filter rule is `{ field, is, value }`, with `value` the key
// (status, type) or level (priority), alone or in a list (BARY-282).

/** The filter field each kind of value is referenced by. */
export type WorkflowKind = "status" | "priority" | "type";

type Value = string | number;

type Tx = Prisma.TransactionClient;

/**
 * Rewrite the filter rules for `field` inside any JSON: each value found in
 * `map` becomes its new value. Returns the same object when nothing changed,
 * so callers can skip the write.
 */
export function remapRules(
  json: unknown,
  field: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): unknown {
  if (Array.isArray(json)) {
    let changed = false;
    const out = json.map((item) => {
      const next = remapRules(item, field, map);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? out : json;
  }
  if (!json || typeof json !== "object") return json;

  const record = json as Record<string, unknown>;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    let next = remapRules(child, field, map);
    if (key === "value" && record.field === field)
      next = remapValue(child, map);
    if (next !== child) changed = true;
    out[key] = next;
  }
  return changed ? out : json;
}

function remapValue(value: unknown, map: ReadonlyMap<Value, Value>): unknown {
  const one = (v: unknown) =>
    (typeof v === "string" || typeof v === "number") && map.has(v)
      ? map.get(v)
      : v;
  if (!Array.isArray(value)) return one(value);
  const mapped = value.map(one);
  if (mapped.every((v, i) => v === value[i])) return value;
  // Two old values that now mean the same one count once.
  return [...new Set(mapped)];
}

/** How many issues of the workspace hold each value of `kind`. */
export async function issueCounts(
  tx: Pick<Tx, "issue">,
  workspaceId: string,
  kind: WorkflowKind,
): Promise<Map<Value, number>> {
  const rows = await tx.issue.groupBy({
    by: [kind],
    where: { project: { workspaceId } },
    _count: { _all: true },
  });
  return new Map(
    rows.map((row) => [
      (row as unknown as Record<WorkflowKind, Value>)[kind],
      row._count._all,
    ]),
  );
}

/**
 * Point every reference to the old values at the new ones: the issues'
 * column and every stored filter rule in the workspace. Run inside the
 * transaction that changes the values themselves.
 *
 * A map may swap values (priority levels when reordering): the issue
 * update goes through one SQL `CASE`, which reads every row's old value
 * before writing, so a swap can't mix up rows.
 */
export async function remapReferences(
  tx: Tx,
  workspaceId: string,
  kind: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): Promise<void> {
  const changes = [...map].filter(([from, to]) => from !== to);
  if (changes.length === 0) return;
  const effective = new Map(changes);

  await remapIssues(tx, workspaceId, kind, effective);

  const [views, layouts, widgets, issueLayouts] = await Promise.all([
    tx.savedView.findMany({
      where: { workspaceId },
      select: { id: true, filter: true, display: true },
    }),
    tx.dashboardLayout.findMany({
      where: { workspaceId },
      select: { key: true, widgets: true },
    }),
    tx.customWidget.findMany({
      where: { workspaceId },
      select: { id: true, widget: true },
    }),
    tx.issueLayoutSetting.findMany({
      where: { workspaceId },
      select: { key: true, layout: true },
    }),
  ]);
  const json = (value: unknown) => value as Prisma.InputJsonValue;

  for (const view of views) {
    const filter = remapRules(view.filter, kind, effective);
    const display = remapRules(view.display, kind, effective);
    if (filter !== view.filter || display !== view.display)
      await tx.savedView.update({
        where: { id: view.id },
        data: { filter: json(filter), display: json(display) },
      });
  }
  for (const layout of layouts) {
    const widgetsNext = remapRules(layout.widgets, kind, effective);
    if (widgetsNext !== layout.widgets)
      await tx.dashboardLayout.update({
        where: { key: layout.key },
        data: { widgets: json(widgetsNext) },
      });
  }
  for (const widget of widgets) {
    const next = remapRules(widget.widget, kind, effective);
    if (next !== widget.widget)
      await tx.customWidget.update({
        where: { id: widget.id },
        data: { widget: json(next) },
      });
  }
  for (const setting of issueLayouts) {
    const next = remapRules(setting.layout, kind, effective);
    if (next !== setting.layout)
      await tx.issueLayoutSetting.update({
        where: { key: setting.key },
        data: { layout: json(next) },
      });
  }
}

/** The issues' own column, in one statement per kind. */
async function remapIssues(
  tx: Tx,
  workspaceId: string,
  kind: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): Promise<void> {
  const from = [...map.keys()];
  const where = {
    project: { workspaceId },
    [kind]: { in: from },
  } as Prisma.IssueWhereInput;

  // One target for every old value (deleting, merging): a plain update.
  const targets = new Set(map.values());
  if (targets.size === 1) {
    const [to] = targets;
    await tx.issue.updateMany({ where, data: { [kind]: to } });
    return;
  }

  // Several targets (reordering priorities): a `CASE`, so values that swap
  // don't overwrite each other halfway. `kind` is one of three fixed column
  // names, never input; the values go in as parameters.
  const cast = kind === "priority" ? "::int" : "";
  const params: Value[] = [workspaceId];
  const arg = (value: Value) => {
    params.push(value);
    return `$${params.length}${cast}`;
  };
  const cases = [...map]
    .map(([fromValue, to]) => `WHEN ${arg(fromValue)} THEN ${arg(to)}`)
    .join(" ");
  const list = from.map(arg).join(", ");
  await tx.$executeRawUnsafe(
    `UPDATE "Issue" SET "${kind}" = CASE "${kind}" ${cases} END
     WHERE "projectId" IN (SELECT "id" FROM "Project" WHERE "workspaceId" = $1)
       AND "${kind}" IN (${list})`,
    ...params,
  );
}
