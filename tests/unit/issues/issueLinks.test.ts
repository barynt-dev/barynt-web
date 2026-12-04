import { describe, expect, it } from "bun:test";
import {
  cleanIssueWidgetConfig,
  ISSUE_LINKS_MAX,
  type IssueWidgetConfig,
  issueWidgetConfigSchema,
} from "@/features/issues/issue-widgets";

describe("the links widget's settings", () => {
  it("keeps its look and the options that differ from the default", () => {
    const kept: IssueWidgetConfig = {
      linkStyle: "chips",
      noFavicon: true,
      linkHost: true,
      links: [{ label: "Docs", url: "https://example.com/docs" }],
    };
    expect(cleanIssueWidgetConfig(kept)).toEqual(kept);
  });

  it("drops what isn't a plain web address, and what it doesn't know", () => {
    expect(
      issueWidgetConfigSchema.parse({
        linkStyle: "tiles",
        noFavicon: false,
        links: [{ label: "x", url: "javascript:alert(1)" }],
      }),
    ).toEqual({});
  });

  it("takes as many links as it promises", () => {
    const link = (n: number) => ({
      label: `L${n}`,
      url: `https://a${n}.example.com/`,
    });
    const many = Array.from({ length: ISSUE_LINKS_MAX }, (_, n) => link(n));
    expect(issueWidgetConfigSchema.parse({ links: many }).links).toHaveLength(
      ISSUE_LINKS_MAX,
    );
    expect(
      issueWidgetConfigSchema.parse({ links: [...many, link(99)] }).links,
    ).toBeUndefined();
  });
});
