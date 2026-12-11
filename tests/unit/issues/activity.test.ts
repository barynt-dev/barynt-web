import { describe, expect, it } from "bun:test";
import {
  ACTIVITY_MERGE_WINDOW,
  activityItems,
  activityKind,
  mergeActivity,
} from "@/features/issues/activity/activity";
import type { AuditEntry, LabelsChangeMeta } from "@/lib/audit/actions";

let next = 0;
/** A log row, `minutes` ago from a fixed now. */
function entry(
  action: string,
  minutes: number,
  extra: Partial<AuditEntry> = {},
): AuditEntry {
  next += 1;
  return {
    id: `a${next}`,
    createdAt: new Date(Date.UTC(2026, 11, 2, 12, 0) - minutes * 60_000),
    action,
    actorId: "u1",
    actorLabel: "Mara Velez (owner@nimbus.io)",
    actorColor: "#6e63e6",
    actorAvatarUrl: null,
    targetType: "issue",
    targetId: "i1",
    targetLabel: "NIM-3",
    personColor: null,
    workspaceId: "w1",
    projectId: "p1",
    reason: null,
    meta: null,
    projectRef: null,
    workspaceRef: null,
    ...extra,
  };
}
const label = (id: string) => ({ id, name: id, color: "#888888" });
const labels = (added: string[], removed: string[] = []): LabelsChangeMeta => ({
  added: added.map(label),
  removed: removed.map(label),
});

describe("the activity widget's items", () => {
  it("sorts each change into a kind for the filter", () => {
    expect(activityKind("issue.status.changed")).toBe("status");
    expect(activityKind("issue.assigned")).toBe("people");
    expect(activityKind("issue.labels.changed")).toBe("labels");
    expect(activityKind("issue.dueDate.changed")).toBe("planning");
    expect(activityKind("issue.relation.added")).toBe("links");
    expect(activityKind("issue.comment.added")).toBe("comments");
    expect(activityKind("issue.title.changed")).toBe("content");
  });

  it("folds a run of label changes into what changed in the end", () => {
    const items = mergeActivity([
      entry("issue.labels.changed", 0, { meta: labels(["Bug"]) }),
      entry("issue.labels.changed", 1, { meta: labels([], ["Design"]) }),
      entry("issue.labels.changed", 2, { meta: labels(["Design", "Temp"]) }),
      entry("issue.labels.changed", 3, { meta: labels([], ["Temp", "Old"]) }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].count).toBe(4);
    // Temp removed then added back: neither. Design added then removed:
    // neither. Old removed, Bug added.
    const meta = items[0].entry.meta as LabelsChangeMeta;
    expect(meta.added.map((l) => l.id)).toEqual(["Bug"]);
    expect(meta.removed.map((l) => l.id)).toEqual(["Old"]);
  });

  it("folds a run of status changes into its first old and last new", () => {
    const items = mergeActivity([
      entry("issue.status.changed", 0, {
        targetLabel: "NIM-3: In Progress → Done",
        meta: { from: "progress", to: "done", fromColor: "#a", toColor: "#b" },
      }),
      entry("issue.status.changed", 4, {
        targetLabel: "NIM-3: Todo → In Progress",
        meta: { from: "todo", to: "progress", fromColor: "#c", toColor: "#a" },
      }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].entry.targetLabel).toBe("NIM-3: Todo → Done");
    expect(items[0].entry.meta).toEqual({
      from: "todo",
      fromColor: "#c",
      to: "done",
      toColor: "#b",
    });
  });

  it("keeps changes apart across people, actions, gaps and others between", () => {
    const window = ACTIVITY_MERGE_WINDOW / 60_000;
    const items = mergeActivity([
      entry("issue.labels.changed", 0),
      entry("issue.labels.changed", 1, { actorId: "u2" }),
      entry("issue.labels.changed", 2),
      entry("issue.status.changed", 3),
      entry("issue.labels.changed", 4),
      entry("issue.labels.changed", 4 + window + 1),
    ]);
    expect(items.map((i) => i.count)).toEqual([1, 1, 1, 1, 1, 1]);
    // Different things added: never one line naming only the last.
    const added = mergeActivity([
      entry("issue.relation.added", 0, { targetLabel: "NIM-3: NIM-11" }),
      entry("issue.relation.added", 1, { targetLabel: "NIM-3: NIM-9" }),
    ]);
    expect(added.map((i) => i.count)).toEqual([1, 1]);
    expect(activityItems(items.map((i) => i.entry))).toHaveLength(6);
  });
});
