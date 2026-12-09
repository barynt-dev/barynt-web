import { describe, expect, it } from "bun:test";
import {
  addIssueWidget,
  issueLayoutSchema,
  sameIssueLayout,
  updateIssueWidget,
} from "@/features/issues/widgets/model/issue-layout";
import {
  cleanIssueWidgetConfig,
  ISSUE_LINKS_MAX,
  type IssueWidgetConfig,
  issueWidgetConfigSchema,
} from "@/features/issues/widgets/model/issue-widgets";
import { BASIC_ISSUE_LAYOUT } from "./fixtures/basicIssueLayout";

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

  it("keeps changes to existing links across a layout save and reload", () => {
    const field = "links-1";
    const original = updateIssueWidget(
      addIssueWidget(BASIC_ISSUE_LAYOUT, field),
      field,
      {
        config: { links: [{ label: "Docs", url: "https://example.com/docs" }] },
      },
    );
    const links = [{ label: "Guide", url: "https://example.com/guide" }];
    const edited = updateIssueWidget(original, field, { config: { links } });

    expect(sameIssueLayout(original, edited)).toBe(false);
    const reloaded = issueLayoutSchema.parse(
      JSON.parse(JSON.stringify(edited)),
    );
    expect(
      reloaded.fields.find((entry) => entry.field === field)?.config?.links,
    ).toEqual(links);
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
