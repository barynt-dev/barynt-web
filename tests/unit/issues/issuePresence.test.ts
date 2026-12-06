import { describe, expect, it } from "bun:test";
import type { IssueComposerData } from "@/features/issues/types";
import {
  issueFieldPresent,
  issueWidgetShown,
} from "@/features/issues/widgets/model/issue-presence";
import { issueWidgetConfigSchema } from "@/features/issues/widgets/model/issue-widgets";
import type { IssueDetail } from "@/types";

const issue = {
  description: { type: "doc", content: [{ type: "paragraph" }] },
  labels: [],
  assignee: null,
  priority: 0,
  dueDate: null,
  storyPoints: null,
  estimateHours: null,
  attachments: [],
  children: [],
  relations: [],
  comments: [],
  activity: [],
  parent: null,
} as unknown as IssueDetail;
const data = { statuses: [] } as unknown as IssueComposerData;

describe("when a widget shows", () => {
  it("shows always unless it asks for something to show or for nothing", () => {
    expect(issueWidgetShown(undefined, false)).toBe(true);
    expect(issueWidgetShown("filled", true)).toBe(true);
    expect(issueWidgetShown("filled", false)).toBe(false);
    expect(issueWidgetShown("empty", false)).toBe(true);
    expect(issueWidgetShown("empty", true)).toBe(false);
  });

  it("finds an issue without much as empty, what every issue has as there", () => {
    for (const field of [
      "description",
      "labels",
      "assignee",
      "priority",
      "dueDate",
      "storyPoints",
      "estimateHours",
      "attachments",
      "subIssues",
      "relations",
      "comments",
      "activity",
      "updatedBy",
      "parent",
    ] as const)
      expect(issueFieldPresent(field, issue, data)).toBe(false);
    for (const field of [
      "title",
      "type",
      "status",
      "created",
      "divider-1",
    ] as const)
      expect(issueFieldPresent(field, issue, data)).toBe(true);
  });

  it("counts a numbered field like the field itself", () => {
    const labelled = { ...issue, labels: ["bug"] } as unknown as IssueDetail;
    expect(issueFieldPresent("labels-2", labelled, data)).toBe(true);
    expect(issueFieldPresent("labels-2", issue, data)).toBe(false);
  });

  it("keeps the rule in a widget's settings, and drops a stray value", () => {
    expect(issueWidgetConfigSchema.parse({ show: "filled" }).show).toBe(
      "filled",
    );
    expect(issueWidgetConfigSchema.parse({ show: "sometimes" }).show).toBe(
      undefined,
    );
  });
});
