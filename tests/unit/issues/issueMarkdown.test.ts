import { describe, expect, it } from "bun:test";
import { issueToMarkdown } from "@/features/issues/detail/issueMarkdown";
import type { IssueDetail } from "@/types";

const data = {
  projects: [{ id: "p1", name: "Web App", prefix: "WEB" }],
  members: [{ id: "u1", firstName: "Mara", lastName: "Velez", handle: "mara" }],
  labels: [{ id: "l1", name: "Bug" }],
  statuses: [
    { id: "todo", name: "Todo", category: "unstarted" },
    { id: "done", name: "Done", category: "completed" },
  ],
  priorities: [{ id: 2, key: "high", name: "High" }],
  issueTypes: [{ id: "feature", name: "Feature" }],
} as never;

const issue = {
  id: "i1",
  key: 7,
  title: "Shortcuts",
  status: "todo",
  priority: 2,
  type: "feature",
  assignee: "u1",
  reporter: "u1",
  labels: ["l1"],
  project: "p1",
  created: 0,
  updated: 0,
  dueDate: null,
  storyPoints: 3,
  estimateHours: null,
  description: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Fast." }] },
    ],
  },
  parent: null,
  children: [
    { id: "c1", key: 8, title: "Child", status: "done", project: "p1" },
  ],
  relations: [],
  attachments: [],
  comments: [],
} as unknown as IssueDetail;

const words = {
  field: (key: string) => key,
  relation: (type: string) => type,
  date: () => "1. Jan.",
  archived: "Archived",
};

describe("issueToMarkdown()", () => {
  it("follows the layout's order, properties as one list", () => {
    const md = issueToMarkdown(
      issue,
      data,
      {
        fields: [
          { field: "title", region: "main" },
          { field: "subIssues", region: "main" },
          { field: "description", region: "main" },
          { field: "status", region: "sidebar" },
          { field: "labels", region: "sidebar" },
        ],
      } as never,
      words,
    );
    expect(md).toBe(
      [
        "# WEB-7 Shortcuts",
        "## subIssues\n\n- [x] WEB-8 Child",
        "## description\n\nFast.",
        "- **status:** Todo\n- **labels:** Bug",
      ].join("\n\n") + "\n",
    );
  });

  it("has a standard order without a layout, and leaves empty sections out", () => {
    const md = issueToMarkdown(issue, data, null, words);
    expect(md.indexOf("## description")).toBeLessThan(
      md.indexOf("**status:**"),
    );
    expect(md).not.toContain("## attachments");
    expect(md).toContain("- **storyPoints:** 3");
  });
});
