import { describe, expect, it } from "bun:test";
import {
  addTopbarDivider,
  DEFAULT_TOPBAR_LAYOUT,
  DIVIDER_LIMIT,
  hideTopbarAction,
  ISSUE_COMMANDS,
  isTopbarDivider,
  MENU_DIVIDER_LIMIT,
  moveTopbarItem,
  parseTopbarLayout,
  pinTopbarAction,
  renameTopbarAction,
  TOPBAR_ACTIONS,
  TOPBAR_SPACER,
  unpinnedTopbarActions,
  visibleTopbarItems,
} from "@/features/issues/detail/issue-topbar-preferences";

describe("issue topbar preferences", () => {
  it("starts with the standard bar, everything else in More", () => {
    expect(parseTopbarLayout(null)).toEqual(DEFAULT_TOPBAR_LAYOUT);
    expect(unpinnedTopbarActions(DEFAULT_TOPBAR_LAYOUT)).toEqual([
      "watch",
      "copyLink",
      "copyId",
      ...ISSUE_COMMANDS.filter((command) => command !== "watch"),
    ]);
    expect(DEFAULT_TOPBAR_LAYOUT.hidden).toEqual(["title"]);
  });

  it("places every action exactly once, in the bar or the menu", () => {
    const layout = parseTopbarLayout(
      JSON.stringify({ v: 3, bar: ["delete"], menu: ["watch", "delete"] }),
    );
    const all = [...layout.bar, ...layout.menu].filter(
      (item) => !isTopbarDivider(item) && item !== TOPBAR_SPACER,
    );
    expect([...all].sort()).toEqual([...TOPBAR_ACTIONS].sort());
    expect(layout.bar).toContain("delete");
    expect(layout.menu).not.toContain("delete");
    // Missing ones join where the standard puts them.
    const at = (item: string) => layout.menu.indexOf(item as never);
    expect(at("title")).toBeLessThan(at("watch"));
    expect(at("watch")).toBeLessThan(at("parent"));
  });

  it("gives a layout from before the menu the standard menu", () => {
    const layout = parseTopbarLayout(
      JSON.stringify({ v: 2, bar: ["copyLink", "share"], names: {} }),
    );
    expect(layout.menu).not.toContain("copyLink");
    expect(layout.menu).toContain("divider:m1");
    expect(layout.menu.at(-1)).toBe("delete");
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

  it("pins to the right end and unpins to the top of More", () => {
    const pinned = pinTopbarAction(DEFAULT_TOPBAR_LAYOUT, "archive", true);
    expect(pinned.bar.at(-1)).toBe("archive");
    expect(pinned.menu).not.toContain("archive");
    const unpinned = pinTopbarAction(pinned, "share", false);
    expect(unpinned.bar).not.toContain("share");
    expect(unpinned.menu[0]).toBe("share");
  });

  it("moves items and dividers across, but never the spacer into More", () => {
    const moved = moveTopbarItem(DEFAULT_TOPBAR_LAYOUT, "divider:m1", 1, "bar");
    expect(moved.bar[1]).toBe("divider:m1");
    expect(moved.menu).not.toContain("divider:m1");
    expect(moveTopbarItem(moved, TOPBAR_SPACER, 0, "menu")).toBe(moved);
    const back = moveTopbarItem(moved, "share", 2, "menu");
    expect(back.menu[2]).toBe("share");
  });

  it("shows a divider only between shown entries", () => {
    expect(
      visibleTopbarItems(
        ["divider:a", "copyLink", "divider:b", "watch", "divider:c", "share"],
        (item) => item !== "watch",
      ),
    ).toEqual(["copyLink", "divider:b", "share"]);
    expect(
      visibleTopbarItems(["share", "divider:a", TOPBAR_SPACER], () => true),
    ).toEqual(["share", TOPBAR_SPACER]);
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
    for (let i = 0; i < MENU_DIVIDER_LIMIT + 2; i++)
      layout = addTopbarDivider(layout, "menu");
    expect(layout.menu.filter(isTopbarDivider)).toHaveLength(
      MENU_DIVIDER_LIMIT,
    );
  });

  it("hides an action from bar and menu, and shows it again in More", () => {
    const pinned = pinTopbarAction(DEFAULT_TOPBAR_LAYOUT, "watch", true);
    const hidden = hideTopbarAction(pinned, "watch", true);
    expect(hidden.bar).not.toContain("watch");
    expect(hidden.menu).not.toContain("watch");
    expect(hidden.hidden).toEqual(["title", "watch"]);
    const shown = hideTopbarAction(hidden, "watch", false);
    expect(shown.hidden).toEqual(["title"]);
    expect(shown.menu[0]).toBe("watch");
    // Pinning a hidden action takes it straight into the bar.
    expect(pinTopbarAction(hidden, "watch", true).bar.at(-1)).toBe("watch");
  });

  it("keeps the spacer and dividers out of the hidden", () => {
    expect(
      moveTopbarItem(DEFAULT_TOPBAR_LAYOUT, TOPBAR_SPACER, 0, "hidden"),
    ).toBe(DEFAULT_TOPBAR_LAYOUT);
    expect(
      moveTopbarItem(DEFAULT_TOPBAR_LAYOUT, "divider:m1", 0, "hidden"),
    ).toBe(DEFAULT_TOPBAR_LAYOUT);
  });

  it("reads hidden actions from v4, and none from older layouts", () => {
    const layout = parseTopbarLayout(
      JSON.stringify({
        v: 4,
        bar: [TOPBAR_SPACER, "delete"],
        menu: ["watch"],
        hidden: ["archive", "delete", "nonsense", "archive"],
      }),
    );
    // In the bar first, so not hidden as well; no duplicates.
    expect(layout.hidden).toEqual(["archive"]);
    expect(layout.menu).not.toContain("archive");
    const all = [...layout.bar, ...layout.menu, ...layout.hidden].filter(
      (item) => !isTopbarDivider(item) && item !== TOPBAR_SPACER,
    );
    expect([...all].sort()).toEqual([...TOPBAR_ACTIONS].sort());

    const older = parseTopbarLayout(
      JSON.stringify({ v: 3, bar: [TOPBAR_SPACER], hidden: ["archive"] }),
    );
    expect(older.hidden).toEqual([]);
    expect(older.menu).toContain("archive");
  });
});
