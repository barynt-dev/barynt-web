/**
 * The issue's activity as its widget shows it: what kind each change is
 * (for the filter), and runs of the same change folded into one item.
 * Pure — no React, no server — so the rules are testable on their own.
 */
import type {
  AuditEntry,
  LabelChangeItem,
  LabelsChangeMeta,
  PriorityChangeMeta,
  StatusChangeMeta,
} from "@/lib/audit/actions";

/** What the widget's filter tells apart. */
export const ACTIVITY_KINDS = [
  "status",
  "people",
  "labels",
  "planning",
  "links",
  "content",
  "comments",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

const KIND_OF: Record<string, ActivityKind> = {
  "issue.status.changed": "status",
  "issue.assigned": "people",
  "issue.unassigned": "people",
  "issue.labels.changed": "labels",
  "issue.priority.changed": "planning",
  "issue.type.changed": "planning",
  "issue.dueDate.changed": "planning",
  "issue.storyPoints.changed": "planning",
  "issue.estimateHours.changed": "planning",
  "issue.parent.set": "links",
  "issue.parent.cleared": "links",
  "issue.child.added": "links",
  "issue.child.removed": "links",
  "issue.cloned": "links",
  "issue.moved": "planning",
  "issue.archived": "status",
  "issue.unarchived": "status",
  "issue.relation.added": "links",
  "issue.relation.removed": "links",
  "issue.comment.added": "comments",
  "issue.comment.removed": "comments",
};

/** Anything else — created, title, description, attachments, sharing — is
 *  about the issue's content. */
export function activityKind(action: string): ActivityKind {
  return KIND_OF[action] ?? "content";
}

/** One line of the widget: a change, or a run of the same one folded. */
export interface ActivityItem {
  /** What the line shows: the change itself, or the run as one change. */
  entry: AuditEntry;
  /** How many changes it stands for. */
  count: number;
  kind: ActivityKind;
}

/** Changes to one value, which a run sums up as from-where-to-where. Adding
 *  or removing different things (relations, sub-issues, attachments,
 *  comments, people) never folds: one line would name only the last. */
const FOLDABLE = new Set([
  "issue.labels.changed",
  "issue.status.changed",
  "issue.priority.changed",
  "issue.type.changed",
  "issue.dueDate.changed",
  "issue.storyPoints.changed",
  "issue.estimateHours.changed",
  "issue.title.changed",
  "issue.description.changed",
]);

/** How close together the same change by the same person has to be to fold
 *  into one line. */
export const ACTIVITY_MERGE_WINDOW = 10 * 60 * 1000;

/**
 * Folds runs: the same change by the same person, one right after the other
 * and within `window` of the run's newest, becomes one item. `entries` come
 * newest first, as the log gives them; so do the items.
 */
export function mergeActivity(
  entries: readonly AuditEntry[],
  window = ACTIVITY_MERGE_WINDOW,
): ActivityItem[] {
  const runs: AuditEntry[][] = [];
  for (const entry of entries) {
    const run = runs.at(-1);
    const newest = run?.[0];
    if (
      run &&
      newest &&
      FOLDABLE.has(entry.action) &&
      entry.actorId &&
      entry.actorId === newest.actorId &&
      entry.action === newest.action &&
      newest.createdAt.getTime() - entry.createdAt.getTime() <= window
    )
      run.push(entry);
    else runs.push([entry]);
  }
  return runs.map((run) => ({
    entry: run.length > 1 ? foldRun(run) : run[0],
    count: run.length,
    kind: activityKind(run[0].action),
  }));
}

/** Every change as its own item: nothing folded. */
export function activityItems(entries: readonly AuditEntry[]): ActivityItem[] {
  return entries.map((entry) => ({
    entry,
    count: 1,
    kind: activityKind(entry.action),
  }));
}

/** A run (newest first) as one change: from where it started to where it
 *  ended. */
function foldRun(run: AuditEntry[]): AuditEntry {
  const newest = run[0];
  const oldest = run[run.length - 1];
  if (newest.action === "issue.labels.changed")
    return { ...newest, meta: foldLabels(run) };

  // "old → new" in the text: the run's first old, its last new.
  const from = arrowParts(oldest.targetLabel);
  const to = arrowParts(newest.targetLabel);
  const targetLabel =
    from && to ? `${to.head}${from.before} → ${to.after}` : newest.targetLabel;

  if (newest.action === "issue.status.changed") {
    const first = oldest.meta as StatusChangeMeta | undefined;
    const last = newest.meta as StatusChangeMeta | undefined;
    return {
      ...newest,
      targetLabel,
      meta:
        first && last
          ? {
              from: first.from,
              fromColor: first.fromColor,
              fromIcon: first.fromIcon,
              to: last.to,
              toColor: last.toColor,
              toIcon: last.toIcon,
            }
          : newest.meta,
    };
  }
  if (newest.action === "issue.priority.changed") {
    const first = oldest.meta as PriorityChangeMeta | undefined;
    const last = newest.meta as PriorityChangeMeta | undefined;
    return {
      ...newest,
      targetLabel,
      meta:
        first && last
          ? {
              from: first.from,
              fromIcon: first.fromIcon,
              to: last.to,
              toIcon: last.toIcon,
            }
          : newest.meta,
    };
  }
  return { ...newest, targetLabel };
}

/** `REF: old → new` taken apart, the `REF: ` kept as it was. */
function arrowParts(text: string | null) {
  if (!text) return;
  const arrow = text.indexOf(" → ");
  if (arrow < 0) return;
  const colon = text.indexOf(": ");
  const start = colon >= 0 && colon < arrow ? colon + 2 : 0;
  return {
    head: text.slice(0, start),
    before: text.slice(start, arrow),
    after: text.slice(arrow + 3),
  };
}

/** The labels a run added and removed in the end: one added and taken
 *  away again in the same run is neither. */
function foldLabels(run: AuditEntry[]): LabelsChangeMeta {
  const net = new Map<string, { label: LabelChangeItem; sign: 1 | -1 }>();
  for (const entry of [...run].reverse()) {
    const meta = entry.meta as LabelsChangeMeta | undefined;
    for (const label of meta?.added ?? []) {
      if (net.get(label.id)?.sign === -1) net.delete(label.id);
      else net.set(label.id, { label, sign: 1 });
    }
    for (const label of meta?.removed ?? []) {
      if (net.get(label.id)?.sign === 1) net.delete(label.id);
      else net.set(label.id, { label, sign: -1 });
    }
  }
  const of = (sign: 1 | -1) =>
    [...net.values()].filter((e) => e.sign === sign).map((e) => e.label);
  return { added: of(1), removed: of(-1) };
}
