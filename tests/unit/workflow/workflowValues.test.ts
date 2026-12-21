import { describe, expect, it } from "bun:test";
import {
  attentionLevels,
  defaultStatusId,
  firstStatusIn,
  isNoPriority,
  moveFallbacks,
  offeredIn,
  PRIORITY_ICONS,
  patchOffered,
  pickable,
  priorityIcon,
  priorityTone,
  reviewStatusId,
  STATUS_CATEGORY_ICONS,
  statusIcon,
} from "@/lib/workflow-values";
import { DEFAULT_PRIORITIES, DEFAULT_STATUSES } from "@/lib/workspace-defaults";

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
  it("keeps the old status icons for the defaults", () => {
    expect(statuses.map(statusIcon)).toEqual([
      "lucide:circle-dashed",
      "lucide:circle",
      "lucide:circle-dot",
      "lucide:circle-ellipsis",
      "lucide:circle-check",
      "lucide:circle-x",
    ]);
  });

  it("gives a status without an icon its category's", () => {
    expect(statusIcon({ category: "canceled", icon: null })).toBe(
      STATUS_CATEGORY_ICONS.canceled,
    );
    expect(statusIcon({ category: "started", icon: "lucide:rocket" })).toBe(
      "lucide:rocket",
    );
  });

  it("keeps the old priority icons for the defaults", () => {
    expect(priorities.map((p) => priorityIcon(p.id, priorities))).toEqual([
      "lucide:ellipsis",
      "lucide:signal-low",
      "lucide:signal-medium",
      "lucide:signal-high",
      "lucide:triangle-alert",
    ]);
  });

  it("ranks other levels into the signal bars", () => {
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

// BARY-283: pickers offer what the issue's project offers, plus the
// value the issue already has (it keeps a hidden one).
describe("pickable", () => {
  const values = [
    { id: "ws", projectId: null, hiddenIn: [] },
    { id: "hidden", projectId: null, hiddenIn: ["P"] },
    { id: "own", projectId: "P", hiddenIn: [] },
    { id: "other", projectId: "Q", hiddenIn: [] },
  ];

  it("offers the project's values and keeps the current one", () => {
    expect(pickable(values, "P").map((v) => v.id)).toEqual(["ws", "own"]);
    expect(pickable(values, "P", "hidden").map((v) => v.id)).toEqual([
      "ws",
      "hidden",
      "own",
    ]);
  });

  it("offers only workspace values without a project", () => {
    expect(pickable(values, null).map((v) => v.id)).toEqual(["ws", "hidden"]);
  });
});

// BARY-283: an issue moving into a project that doesn't offer its values.
describe("moveFallbacks / patchOffered", () => {
  const values = {
    statuses: [
      {
        id: "todo",
        category: "unstarted" as const,
        projectId: null,
        hiddenIn: [],
      },
      {
        id: "review",
        category: "started" as const,
        projectId: "A",
        hiddenIn: [],
      },
      {
        id: "doing",
        category: "started" as const,
        projectId: null,
        hiddenIn: [],
      },
      { id: "qa", category: "started" as const, projectId: "B", hiddenIn: [] },
    ],
    issueTypes: [
      { id: "task", projectId: null, hiddenIn: ["B"] },
      { id: "bug", projectId: null, hiddenIn: [] },
    ],
    priorities: [
      { id: 0, projectId: null, hiddenIn: [] },
      { id: 5, projectId: "A", hiddenIn: [] },
    ],
  };
  const issue = { status: "review", type: "task", priority: 5 };

  it("keeps what the target offers and replaces the rest", () => {
    // A status of the same category first; the first type; no priority.
    expect(moveFallbacks(issue, "B", values)).toEqual({
      status: "doing",
      type: "bug",
      priority: 0,
    });
    expect(
      moveFallbacks(
        { ...issue, status: "todo", type: "bug", priority: 0 },
        "B",
        values,
      ),
    ).toEqual({});
  });

  it("refuses a patch with a value the issue's project doesn't offer", () => {
    const own = { ...issue, status: "todo", project: "B" };
    expect(patchOffered(own, { status: "review" }, values)).toBe(false);
    expect(patchOffered(own, { status: "qa" }, values)).toBe(true);
    // Keeping a value the project hides since is fine.
    expect(patchOffered(own, { type: "task" }, values)).toBe(true);
    expect(
      patchOffered({ ...own, type: "bug" }, { type: "task" }, values),
    ).toBe(false);
    // Unknown values are left to the server.
    expect(patchOffered(own, { status: "gone" }, values)).toBe(true);
  });
});
