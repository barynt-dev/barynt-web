import { describe, expect, it } from "bun:test";
import {
  addTopbarDivider,
  DEFAULT_TOPBAR_LAYOUT,
  DIVIDER_LIMIT,
  isTopbarDivider,
  moveTopbarItem,
  parseTopbarLayout,
  pinTopbarAction,
  renameTopbarAction,
  TOPBAR_SPACER,
  unpinnedTopbarActions,
} from "@/features/issues/detail/issue-topbar-preferences";

describe("issue topbar preferences", () => {
  it("starts with the standard bar, everything else in More", () => {
    expect(parseTopbarLayout(null)).toEqual(DEFAULT_TOPBAR_LAYOUT);
    expect(unpinnedTopbarActions(DEFAULT_TOPBAR_LAYOUT)).toEqual([
      "title",
      "copyLink",
      "copyId",
    ]);
  });

  it("takes over the earlier format: groups give up their members, the spacer goes to the middle", () => {
    const old = JSON.stringify({
      bar: [
        { id: "back", at: 0 },
        { id: "identifier", at: 0 },
        { id: "space:a", at: 0 },
        { id: "group:g", at: 1 },
        { id: "divider:d", at: 1 },
        { id: "more", at: 1 },
      ],
      groups: { "group:g": ["share", "copyLink"] },
      overflow: [],
    });
    expect(parseTopbarLayout(old).bar).toEqual([
      "back",
      "identifier",
      TOPBAR_SPACER,
      "share",
      "copyLink",
      "divider:d",
    ]);
  });

  it("cleans a stored layout: no doubles, one spacer, known names only", () => {
    const layout = parseTopbarLayout(
      JSON.stringify({
        v: 2,
        bar: ["share", "share", "nope", "previous"],
        names: { share: "Senden", nope: "x", next: "   " },
        labels: "text",
      }),
    );
    expect(layout.bar).toEqual(["share", "previous", TOPBAR_SPACER]);
    expect(layout.names).toEqual({ share: "Senden" });
    expect(layout.labels).toBe("text");
    expect(parseTopbarLayout("{oops")).toEqual(DEFAULT_TOPBAR_LAYOUT);
  });

  it("pins to the right end and unpins into More", () => {
    const pinned = pinTopbarAction(DEFAULT_TOPBAR_LAYOUT, "copyLink", true);
    expect(pinned.bar.at(-1)).toBe("copyLink");
    const unpinned = pinTopbarAction(pinned, "share", false);
    expect(unpinned.bar).not.toContain("share");
    expect(unpinnedTopbarActions(unpinned)).toContain("share");
  });

  it("moves an item, and across the spacer to the other side", () => {
    const moved = moveTopbarItem(DEFAULT_TOPBAR_LAYOUT, "share", 0);
    expect(moved.bar[0]).toBe("share");
    expect(moved.bar.indexOf("share")).toBeLessThan(
      moved.bar.indexOf(TOPBAR_SPACER),
    );
    expect(moveTopbarItem(moved, "share", 0)).toBe(moved);
  });

  it("keeps an own name until it is cleared", () => {
    const named = renameTopbarAction(DEFAULT_TOPBAR_LAYOUT, "share", "Senden");
    expect(named.names.share).toBe("Senden");
    expect(
      renameTopbarAction(named, "share", "  ").names.share,
    ).toBeUndefined();
  });

  it("adds dividers up to the limit", () => {
    let layout = DEFAULT_TOPBAR_LAYOUT;
    for (let i = 0; i < DIVIDER_LIMIT + 2; i++)
      layout = addTopbarDivider(layout);
    expect(layout.bar.filter(isTopbarDivider)).toHaveLength(DIVIDER_LIMIT);
  });
});
