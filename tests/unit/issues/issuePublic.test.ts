import { describe, expect, it } from "bun:test";
import {
  canBePublic,
  isWidgetPublic,
  publicIssueFields,
} from "@/features/issues/widgets/model/issue-public";

describe("issue-public", () => {
  it("has the switch for public-capable widgets only", () => {
    expect(canBePublic("description")).toBe(true);
    expect(canBePublic("labels")).toBe(true);
    expect(canBePublic("cf:abc")).toBe(true);
    expect(canBePublic("activity")).toBe(false);
    expect(canBePublic("attachments")).toBe(false);
    expect(canBePublic("subIssues")).toBe(false);
  });

  it("defaults to on for what an outsider needs, off for the rest", () => {
    for (const field of [
      "title",
      "description",
      "assignee",
      "status",
      "type",
      "priority",
      "project",
      "creator",
      "created",
      "updated",
      "comments",
    ] as const)
      expect(isWidgetPublic(field, undefined)).toBe(true);
    expect(isWidgetPublic("labels", undefined)).toBe(false);
    expect(isWidgetPublic("dueDate", undefined)).toBe(false);
    expect(isWidgetPublic("cf:abc", undefined)).toBe(false);
  });

  it("follows the switch, but never for a widget without one", () => {
    expect(isWidgetPublic("description", { public: false })).toBe(false);
    expect(isWidgetPublic("labels", { public: true })).toBe(true);
    expect(isWidgetPublic("activity", { public: true })).toBe(false);
  });

  it("collects a layout's public fields, custom fields in order", () => {
    const fields = publicIssueFields({
      fields: [
        { field: "title", region: "main" },
        { field: "comments", region: "main", config: { public: false } },
        { field: "cf:b", region: "side", config: { public: true } },
        { field: "cf:a", region: "side", config: { public: true } },
        { field: "cf:c", region: "side" },
      ],
    } as never);
    expect([...fields.builtins]).toEqual(["title"]);
    expect(fields.customFields).toEqual(["b", "a"]);
  });
});
