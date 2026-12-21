import { describe, expect, it } from "bun:test";
import { isWorkflowIcon } from "@/lib/workflow-icons";
import {
  attentionLevels,
  defaultStatusId,
  firstStatusIn,
  isNoPriority,
  offeredIn,
  PRIORITY_ICONS,
  priorityIcon,
  priorityTone,
  reviewStatusId,
  STATUS_CATEGORY_ICONS,
  statusIcon,
} from "@/lib/workflow-values";
import {
  DEFAULT_ISSUE_TYPES,
  DEFAULT_PRIORITIES,
  DEFAULT_STATUSES,
} from "@/lib/workspace-defaults";

// The rules that replace hard-coded status keys and priority levels
// (BARY-281). Each one is checked against the defaults (it must keep
// today's behavior) and against a workspace with values of its own.

const statuses = DEFAULT_STATUSES.map(({ id, category, icon }) => ({
  id,
  category,
  icon,
}));
const priorities = DEFAULT_PRIORITIES.map(({ id }) => ({
  id,
  urgent: id >= 4,
}));

describe("offeredIn", () => {
  it("offers a workspace value unless the project hides it", () => {
    expect(offeredIn({ projectId: null, hiddenIn: ["p2"] }, "p1")).toBe(true);
    expect(offeredIn({ projectId: null, hiddenIn: ["p2"] }, "p2")).toBe(false);
  });

  it("offers a project value only in its project", () => {
    expect(offeredIn({ projectId: "p1" }, "p1")).toBe(true);
    expect(offeredIn({ projectId: "p1" }, "p2")).toBe(false);
    expect(offeredIn({ projectId: "p1" })).toBe(false);
  });
});

describe("defaultStatusId", () => {
  it("starts in the backlog with the defaults", () => {
    expect(defaultStatusId(statuses)).toBe("backlog");
  });

  it("prefers the status marked as default", () => {
    expect(
      defaultStatusId([
        { id: "inbox", category: "backlog" },
        { id: "ready", category: "unstarted", isDefault: true },
      ]),
    ).toBe("ready");
  });

  it("falls back to the first unstarted, then to the first status", () => {
    expect(
      defaultStatusId([
        { id: "doing", category: "started" },
        { id: "ready", category: "unstarted" },
      ]),
    ).toBe("ready");
    expect(defaultStatusId([{ id: "doing", category: "started" }])).toBe(
      "doing",
    );
    expect(defaultStatusId([])).toBeUndefined();
  });

  it("skips statuses the project doesn't offer", () => {
    const list = [
      { id: "inbox", category: "backlog" as const, hiddenIn: ["p1"] },
      { id: "ready", category: "unstarted" as const },
    ];
    expect(defaultStatusId(list, "p1")).toBe("ready");
    expect(defaultStatusId(list, "p2")).toBe("inbox");
  });
});

describe("firstStatusIn / reviewStatusId", () => {
  it("finds the first status of a category", () => {
    expect(firstStatusIn(statuses, "completed")).toBe("done");
    expect(firstStatusIn(statuses, "started")).toBe("in_progress");
  });

  it("takes the last started status as review, only if there are two", () => {
    expect(reviewStatusId(statuses)).toBe("in_review");
    expect(
      reviewStatusId([
        { id: "todo", category: "unstarted" },
        { id: "doing", category: "started" },
      ]),
    ).toBeUndefined();
  });
});

describe("priorities", () => {
  it("treats level 0 as no priority", () => {
    expect(isNoPriority(0)).toBe(true);
    expect(isNoPriority(2)).toBe(false);
  });

  it("needs attention for High and Urgent with the defaults", () => {
    expect(attentionLevels(priorities).sort()).toEqual([3, 4]);
  });

  it("goes by the urgent flag, not by the level", () => {
    expect(
      attentionLevels([
        { id: 0 },
        { id: 10 },
        { id: 20 },
        { id: 30, urgent: true },
        { id: 40, urgent: true },
      ]).sort((a, b) => a - b),
    ).toEqual([20, 30, 40]);
  });
});

describe("icons", () => {
  it("gives the default statuses their icons (BARY-298)", () => {
    expect(statuses.map(statusIcon)).toEqual([
      "lucide:inbox",
      "lucide:list-todo",
      "lucide:timer",
      "lucide:scan-eye",
      "lucide:circle-check-big",
      "lucide:ban",
    ]);
  });

  it("gives the default types icons one can pick again", () => {
    for (const type of DEFAULT_ISSUE_TYPES)
      expect(isWorkflowIcon(type.icon)).toBe(true);
    for (const icon of [
      ...Object.values(STATUS_CATEGORY_ICONS),
      ...Object.values(PRIORITY_ICONS),
    ])
      expect(isWorkflowIcon(icon)).toBe(true);
  });

  it("gives a status without an icon its category's", () => {
    expect(statusIcon({ category: "canceled", icon: null })).toBe(
      STATUS_CATEGORY_ICONS.canceled,
    );
    expect(statusIcon({ category: "started", icon: "lucide:rocket" })).toBe(
      "lucide:rocket",
    );
  });

  it("gives the default priorities their icons (BARY-298)", () => {
    expect(priorities.map((p) => priorityIcon(p.id, priorities))).toEqual([
      "lucide:minus",
      "lucide:chevron-down",
      "lucide:equal",
      "lucide:chevron-up",
      "lucide:flame",
    ]);
  });

  it("ranks other levels into the arrows", () => {
    const own = [
      { id: 0 },
      { id: 10 },
      { id: 20 },
      { id: 30 },
      { id: 40 },
      { id: 50, urgent: true },
    ];
    expect(own.map((p) => priorityIcon(p.id, own))).toEqual([
      PRIORITY_ICONS.none,
      PRIORITY_ICONS.low,
      PRIORITY_ICONS.medium,
      PRIORITY_ICONS.medium,
      PRIORITY_ICONS.high,
      PRIORITY_ICONS.urgent,
    ]);
  });

  it("tones a priority by its flags", () => {
    expect(priorityTone(0)).toBe("none");
    expect(priorityTone(4, { id: 4, urgent: true })).toBe("urgent");
    expect(priorityTone(3, { id: 3 })).toBe("level");
  });
});
