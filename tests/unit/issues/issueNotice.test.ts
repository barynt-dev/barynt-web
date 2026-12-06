import { describe, expect, it } from "bun:test";
import {
  type NoticeContext,
  type NoticeIssue,
  noticeFingerprint,
  noticeVerdict,
} from "@/features/issues/widgets/model/issue-notice";
import {
  cleanIssueWidgetConfig,
  defaultIssueRowView,
  hasOwnIssueCard,
  ISSUE_RETIRED_KINDS,
  type IssueNoticeRule,
  type IssueWidgetConfig,
  isIssueCardWidget,
  isIssueNoticeField,
  isIssueRowWidget,
  issueCustomKind,
  issueRowView,
  issueWidgetConfigSchema,
} from "@/features/issues/widgets/model/issue-widgets";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 2, 12);
const context: NoticeContext = {
  categories: new Map([
    ["todo", "unstarted"],
    ["doing", "started"],
    ["done", "completed"],
  ]),
  now,
};

const issue = (patch: Partial<NoticeIssue> = {}): NoticeIssue => ({
  status: "doing",
  priority: 2,
  type: "bug",
  assignee: "u1",
  reporter: "u2",
  labels: ["l1"],
  dueDate: null,
  description: { type: "doc", content: [{ type: "paragraph" }] },
  storyPoints: null,
  estimateHours: null,
  parent: null,
  children: [],
  relations: [],
  ...patch,
});

const verdict = (config: Parameters<typeof noticeVerdict>[0], i = issue()) =>
  noticeVerdict(config, i, context, "2026-12-02");

describe("a notice's kind", () => {
  it("is a row widget with a banner by default", () => {
    expect(issueCustomKind("notice-1")).toBe("notice");
    expect(isIssueNoticeField("notice-3")).toBe(true);
    expect(isIssueRowWidget("notice-1")).toBe(true);
    expect(isIssueRowWidget("note-1")).toBe(false);
    expect(defaultIssueRowView("notice-1")).toBe("banner");
    expect(defaultIssueRowView("blockers")).toBe("card");
    expect(issueRowView("notice-1", undefined)).toBe("banner");
    expect(issueRowView("notice-1", { view: "card" })).toBe("card");
    expect(issueRowView("blockers", undefined)).toBe("card");
  });

  it("draws a card or banner unless it is set to the plain list", () => {
    expect(isIssueCardWidget("notice-1", undefined)).toBe(true);
    expect(isIssueCardWidget("notice-1", { view: "list" })).toBe(false);
    expect(hasOwnIssueCard("notice-1")).toBe(true);
  });

  it("retires the note without breaking the ones saved", () => {
    expect(ISSUE_RETIRED_KINDS).toContain("note");
    expect(issueCustomKind("note-2")).toBe("note");
  });
});

describe("when a notice shows", () => {
  it("always, without rules", () => {
    expect(verdict({ text: "x" })).toBe("show");
  });

  it("only where every rule holds, or any one with matchAny", () => {
    const rules: IssueNoticeRule[] = [
      { field: "status", values: ["doing"] },
      { field: "priority", values: ["1"] },
    ];
    expect(verdict({ rules })).toBe("rules");
    expect(verdict({ rules, matchAny: true })).toBe("show");
    expect(verdict({ rules }, issue({ priority: 1 }))).toBe("show");
  });

  it("negates a rule", () => {
    const rules: IssueNoticeRule[] = [
      { field: "status", values: ["done"], not: true },
    ];
    expect(verdict({ rules })).toBe("show");
    expect(verdict({ rules }, issue({ status: "done" }))).toBe("rules");
  });

  it("never shows for a rule with no values", () => {
    expect(verdict({ rules: [{ field: "label", values: [] }] })).toBe("rules");
    expect(verdict({ rules: [{ field: "label" }] })).toBe("rules");
  });

  it("matches people, nobody and labels", () => {
    expect(verdict({ rules: [{ field: "assignee", values: ["none"] }] })).toBe(
      "rules",
    );
    expect(
      verdict(
        { rules: [{ field: "assignee", values: ["none"] }] },
        issue({ assignee: null }),
      ),
    ).toBe("show");
    expect(verdict({ rules: [{ field: "reporter", values: ["u2"] }] })).toBe(
      "show",
    );
    expect(verdict({ rules: [{ field: "label", values: ["l9", "l1"] }] })).toBe(
      "show",
    );
  });

  it("reads the due date, but not on a closed issue", () => {
    const overdue = { rules: [{ field: "overdue" }] } as const;
    const soon = { rules: [{ field: "dueSoon" }] } as const;
    expect(verdict({ rules: [...overdue.rules] })).toBe("rules");
    const late = issue({ dueDate: now - DAY });
    expect(verdict({ rules: [...overdue.rules] }, late)).toBe("show");
    expect(
      verdict(
        { rules: [...overdue.rules] },
        issue({ status: "done", dueDate: now - DAY }),
      ),
    ).toBe("rules");
    expect(
      verdict({ rules: [...soon.rules] }, issue({ dueDate: now + 2 * DAY })),
    ).toBe("show");
    expect(
      verdict({ rules: [...soon.rules] }, issue({ dueDate: now + 9 * DAY })),
    ).toBe("rules");
    expect(verdict({ rules: [{ field: "noDueDate" }] })).toBe("show");
  });

  it("knows blocked, sub-issues, empty descriptions and estimates", () => {
    const blocked = issue({
      relations: [
        { type: "BLOCKS", direction: "incoming", issue: { status: "todo" } },
      ],
    });
    expect(verdict({ rules: [{ field: "blocked" }] })).toBe("rules");
    expect(verdict({ rules: [{ field: "blocked" }] }, blocked)).toBe("show");
    // A done blocker no longer blocks.
    expect(
      verdict(
        { rules: [{ field: "blocked" }] },
        issue({
          relations: [
            {
              type: "BLOCKS",
              direction: "incoming",
              issue: { status: "done" },
            },
          ],
        }),
      ),
    ).toBe("rules");
    expect(
      verdict({ rules: [{ field: "isSubIssue" }] }, issue({ parent: {} })),
    ).toBe("show");
    expect(
      verdict(
        { rules: [{ field: "hasSubIssues" }] },
        issue({ children: [{}] }),
      ),
    ).toBe("show");
    expect(verdict({ rules: [{ field: "noDescription" }] })).toBe("show");
    expect(
      verdict(
        { rules: [{ field: "noDescription" }] },
        issue({
          description: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Hi" }] },
            ],
          },
        }),
      ),
    ).toBe("rules");
    expect(verdict({ rules: [{ field: "noEstimate" }] })).toBe("show");
    expect(
      verdict({ rules: [{ field: "noEstimate" }] }, issue({ storyPoints: 3 })),
    ).toBe("rules");
    expect(verdict({ rules: [{ field: "unassigned" }] })).toBe("rules");
  });

  it("ends on its date and skips closed issues when asked", () => {
    expect(verdict({ until: "2026-12-02" })).toBe("until");
    expect(verdict({ until: "2026-12-03" })).toBe("show");
    expect(verdict({ openOnly: true }, issue({ status: "done" }))).toBe(
      "closed",
    );
    expect(verdict({ openOnly: true })).toBe("show");
  });
});

describe("a notice's stored form", () => {
  it("keeps what it holds and drops what it doesn't know", () => {
    const kept: IssueWidgetConfig = {
      text: "Mind the review",
      headline: "Note",
      tone: "warning",
      rules: [{ field: "status", values: ["doing"], not: true }],
      matchAny: true,
      dismissible: true,
      openOnly: true,
      until: "2027-01-31",
      button: { label: "Guide", url: "https://example.com/guide" },
    };
    expect(cleanIssueWidgetConfig(kept)).toEqual(kept);
    expect(
      issueWidgetConfigSchema.parse({
        tone: "loud",
        until: "soon",
        rules: [{ field: "nonsense" }],
        button: { label: "x", url: "javascript:alert(1)" },
      }),
    ).toEqual({});
  });
});

describe("closing a notice", () => {
  it("holds until the text changes", () => {
    expect(noticeFingerprint({ text: "a" })).toBe(
      noticeFingerprint({ text: "a" }),
    );
    expect(noticeFingerprint({ text: "a" })).not.toBe(
      noticeFingerprint({ text: "b" }),
    );
    expect(noticeFingerprint({ text: "a", headline: "x" })).not.toBe(
      noticeFingerprint({ text: "a" }),
    );
  });
});
