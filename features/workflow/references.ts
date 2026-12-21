import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";

// Where a workspace's statuses, priorities and issue types are referenced:
// the issues themselves, and every stored filter rule (saved views, their
// dashboard widgets, dashboard layouts, custom widgets, issue layouts' show
// rules). A filter rule is `{ field, is, value }`, with `value` the key
// (status, type) or level (priority), alone or in a list; an issue layout's
// notice rule is `{ field, values }` with the same ids as strings. Grouped
// views also remember groups by `"<groupKey>:<groupId>"` entries (hidden,
// reordered, collapsed groups and lanes), optionally with a `+` in front
// (BARY-282).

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
    if (record.field === field) {
      if (key === "value") next = remapValue(child, map);
      if (key === "values") next = remapValue(child, asStrings(map));
    }
    if (GROUP_LISTS.has(key)) next = remapGroupEntries(child, field, map);
    if (next !== child) changed = true;
    out[key] = next;
  }
  return changed ? out : json;
}

/** Keys of the `"<groupKey>:<groupId>"` lists inside a view's display. */
const GROUP_LISTS = new Set([
  "hiddenGroups",
  "groupOrder",
  "collapsedGroups",
  "collapsedLanes",
]);

/** The same map, with ids as strings (notice rules, group entries). */
function asStrings(map: ReadonlyMap<Value, Value>): Map<Value, Value> {
  return new Map([...map].map(([from, to]) => [String(from), String(to)]));
}

/**
 * Rewrite `"<groupKey>:<groupId>"` entries (each maybe with a `+` in front)
 * whose group key is `field`. Returns the same list when nothing changed.
 */
export function remapGroupEntries(
  list: unknown,
  field: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): unknown {
  if (!Array.isArray(list)) return list;
  const strings = asStrings(map);
  let changed = false;
  const mapped = list.map((entry) => {
    if (typeof entry !== "string") return entry;
    const plus = entry.startsWith("+") ? "+" : "";
    const body = entry.slice(plus.length);
    const colon = body.indexOf(":");
    if (colon < 0 || body.slice(0, colon) !== field) return entry;
    const id = body.slice(colon + 1);
    if (!strings.has(id)) return entry;
    changed = true;
    return `${plus}${field}:${strings.get(id)}`;
  });
  return changed ? [...new Set(mapped)] : list;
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

/** How many issues of the workspace (or of `projectId` alone) hold each
 *  value of `kind`. */
export async function issueCounts(
  tx: Pick<Tx, "issue">,
  workspaceId: string,
  kind: WorkflowKind,
  projectId?: string | null,
): Promise<Map<Value, number>> {
  const rows = await tx.issue.groupBy({
    by: [kind],
    where: projectId ? { projectId } : { project: { workspaceId } },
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

  // Lock the stored documents before reading them, so a save that lands
  // meanwhile waits for this transaction instead of being overwritten by
  // the copy read here.
  await tx.$executeRaw`SELECT 1 FROM "SavedView" WHERE "workspaceId" = ${workspaceId} FOR UPDATE`;
  await tx.$executeRaw`SELECT 1 FROM "DashboardLayout" WHERE "workspaceId" = ${workspaceId} FOR UPDATE`;
  await tx.$executeRaw`SELECT 1 FROM "CustomWidget" WHERE "workspaceId" = ${workspaceId} FOR UPDATE`;
  await tx.$executeRaw`SELECT 1 FROM "IssueLayoutSetting" WHERE "workspaceId" = ${workspaceId} FOR UPDATE`;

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
        data: {
          ...(filter !== view.filter && { filter: json(filter) }),
          ...(display !== view.display && { display: json(display) }),
        },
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

  await remapPreferences(tx, workspaceId, kind, effective);
}

/** A list of group entries, as a list of strings when it changed. */
function entries(
  list: string[],
  kind: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): string[] | undefined {
  const next = remapGroupEntries(list, kind, map);
  return next === list ? undefined : (next as string[]);
}

/** Each person's own hidden, reordered and collapsed groups and lanes. */
async function remapPreferences(
  tx: Tx,
  workspaceId: string,
  kind: WorkflowKind,
  map: ReadonlyMap<Value, Value>,
): Promise<void> {
  const groupLists = {
    hiddenGroups: true,
    groupOrder: true,
    collapsedLanes: true,
  } as const;
  const [projectPrefs, myPrefs, viewStates] = await Promise.all([
    tx.issueViewPreference.findMany({
      where: { project: { workspaceId } },
      select: { userId: true, projectId: true, view: true, ...groupLists },
    }),
    tx.myIssuesViewPreference.findMany({
      where: { workspaceId },
      select: { userId: true, workspaceId: true, view: true, ...groupLists },
    }),
    tx.savedViewUserState.findMany({
      where: {
        view: { workspaceId },
        NOT: { collapsedGroups: { isEmpty: true } },
      },
      select: { userId: true, viewId: true, collapsedGroups: true },
    }),
  ]);

  const changes = (row: {
    hiddenGroups: string[];
    groupOrder: string[];
    collapsedLanes: string[];
  }) => {
    const data = {
      hiddenGroups: entries(row.hiddenGroups, kind, map),
      groupOrder: entries(row.groupOrder, kind, map),
      collapsedLanes: entries(row.collapsedLanes, kind, map),
    };
    return Object.values(data).some(Boolean) ? data : null;
  };

  for (const row of projectPrefs) {
    const data = changes(row);
    if (data)
      await tx.issueViewPreference.update({
        where: {
          userId_projectId_view: {
            userId: row.userId,
            projectId: row.projectId,
            view: row.view,
          },
        },
        data,
      });
  }
  for (const row of myPrefs) {
    const data = changes(row);
    if (data)
      await tx.myIssuesViewPreference.update({
        where: {
          userId_workspaceId_view: {
            userId: row.userId,
            workspaceId: row.workspaceId,
            view: row.view,
          },
        },
        data,
      });
  }
  for (const row of viewStates) {
    const collapsedGroups = entries(row.collapsedGroups, kind, map);
    if (collapsedGroups)
      await tx.savedViewUserState.update({
        where: { userId_viewId: { userId: row.userId, viewId: row.viewId } },
        data: { collapsedGroups },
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
