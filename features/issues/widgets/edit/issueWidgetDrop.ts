import type { RefObject } from "react";
import {
  canJoinIssuePropertyGroup,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutRegion,
  type IssueLayoutTab,
  type IssueWidgetSize,
  isIssueDivider,
  isIssueLayoutRegion,
  isIssueLayoutTab,
  type issueLayoutTabGroups,
  nextIssueLayoutTab,
} from "@/features/issues/widgets/model/issue-layout";
import type { PanelDrag } from "@/features/widgets/gallery/WidgetPanel";
import styles from "../../detail/issueDetail.module.scss";

/**
 * A widget pulled from the "add widget" panel onto the issue: what the
 * panel would add, and the page puts it where it is dropped.
 */
export interface IncomingIssueWidget {
  /** The widget — for a new group or tab group, its first member. */
  field: IssueLayoutField;
  composed?: "group" | "tabs";
  /** A group whose arrangement wasn't picked: it follows where it lands
   *  (side by side in the main column, as rows in the sidebar). */
  fit?: boolean;
  size: IssueWidgetSize;
  /** Adds it, as the panel's button would: at its usual place. Left out
   *  for a group or tab group whose members are still to be picked: the
   *  page keeps the slot for it (`takeReserved`). */
  update?: (draft: IssueLayout) => IssueLayout;
}

/** The issue in edit mode, taking widgets from the panel (`CustomIssueBody`). */
export interface IssueWidgetDropHost {
  start: (incoming: IncomingIssueWidget) => PanelDrag | null;
  /** Adds into the slot kept by a drop without members, if one is kept. */
  takeReserved: (
    incoming: IncomingIssueWidget,
  ) => ((draft: IssueLayout) => IssueLayout) | undefined;
  /** Lets the kept slot go (its detail was left without adding). */
  release: () => void;
}

export interface LayoutDrop {
  region: IssueLayoutRegion;
  before?: IssueLayoutField;
  tab?: boolean;
  tabBefore?: IssueLayoutTab;
  tabHeader?: boolean;
  groupId?: IssueLayoutTab;
  /** A property group the field joins (`fields[].group`). */
  group?: string;
}

export const TAB_DROP_MARGIN = 12;

interface DropTargetContext {
  root: RefObject<HTMLDivElement | null>;
  layout: IssueLayout;
  fields: IssueLayout["fields"];
  groups: ReturnType<typeof issueLayoutTabGroups>;
  tabs: IssueLayoutTab[];
}

export function issueWidgetDropTargets({
  root,
  layout,
  fields,
  groups,
  tabs,
}: DropTargetContext) {
  function tabAt(row: HTMLElement, x: number, source?: IssueLayoutTab) {
    const slot = row.querySelector<HTMLElement>("[data-layout-tab-slot]");
    if (slot) {
      const { left, right } = slot.getBoundingClientRect();
      if (x >= left - 2 && x <= right + 2) {
        return tabs.find((tab) => tab === slot.dataset.layoutSlotBefore);
      }
    }
    const before = Array.from(
      row.querySelectorAll<HTMLElement>("[data-layout-sortable]"),
    )
      .filter((element) => element.dataset.layoutRegion !== source)
      .find((element) => {
        const rect = element.getBoundingClientRect();
        return x < rect.left + rect.width / 2;
      });
    return tabs.find((tab) => tab === before?.dataset.layoutRegion);
  }

  /**
   * The region level with a pointer in the gutter beside the fields. The
   * grip sits there, left of its field, so a drag that starts on it would
   * otherwise fall back to the end of the whole pane on its first move.
   */
  function regionBeside(pane: HTMLElement | null, x: number, y: number) {
    const list = pane?.querySelector<HTMLElement>("[data-layout-list]");
    if (!pane || !list) return null;
    const { left, right } = list.getBoundingClientRect();
    if (x >= left && x <= right) return null;
    const probe = document.elementFromPoint(
      Math.min(Math.max(x, left + 1), right - 1),
      y,
    );
    return pane.contains(probe)
      ? (probe?.closest<HTMLElement>("[data-layout-region]") ?? null)
      : null;
  }

  /**
   * The slot inside the widget group under the pointer.
   */
  function groupSlotAt(
    target: Element,
    x: number,
    y: number,
    field: IssueLayoutField,
  ): LayoutDrop | undefined {
    if (!canJoinIssuePropertyGroup(field)) return;
    const card = target.closest<HTMLElement>("[data-layout-property-group]");
    const list = card?.querySelector<HTMLElement>(
      "[data-layout-property-group-list]",
    );
    const id = card?.dataset.layoutPropertyGroup;
    const region = list?.dataset.layoutGroupRegion;
    if (!card || !list || !id || !isIssueLayoutRegion(region)) return;
    const style = getComputedStyle(list);
    const across =
      card.dataset.orientation === "horizontal" &&
      style.gridTemplateColumns.split(" ").filter((width) => width !== "0px")
        .length > 1;
    const rowGap = Number.parseFloat(style.rowGap) || 0;
    const columnGap = Number.parseFloat(style.columnGap) || 0;
    const children = Array.from(list.children);
    const slot = children.find((child) =>
      child.hasAttribute("data-layout-placeholder"),
    );
    if (slot) {
      const r = slot.getBoundingClientRect();
      if (
        y >= r.top - rowGap / 2 &&
        y <= r.bottom + rowGap / 2 &&
        (!across ||
          (x >= r.left - columnGap / 2 && x <= r.right + columnGap / 2))
      ) {
        const before = fields.find(
          (entry) => entry.field === slot.getAttribute("data-layout-before"),
        )?.field;
        return { region, before, group: id };
      }
    }
    for (const child of children) {
      if (
        child.hasAttribute("data-layout-dragging") ||
        child.getAttribute("data-layout-field") === field
      )
        continue;
      const before = fields.find(
        (entry) => entry.field === child.getAttribute("data-layout-field"),
      )?.field;
      if (!before) continue;
      const r = child.getBoundingClientRect();
      if (r.height <= 0) continue;
      const ahead = across
        ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2)
        : y < r.top + r.height / 2;
      if (ahead) return { region, before, group: id };
    }
    return { region, group: id };
  }

  function targetAt(
    target: Element | null,
    x: number,
    y: number,
    field: IssueLayoutField,
    openedTab?: IssueLayoutTab,
    /** Everything that moves along with `field`. */
    moving: readonly IssueLayoutField[] = [field],
  ): LayoutDrop | undefined {
    if (!target || !root.current?.contains(target)) return;
    const divider = isIssueDivider(field);
    const inGroup = groupSlotAt(target, x, y, field);
    if (inGroup) return inGroup;
    const pane = target.closest<HTMLElement>(
      `.${styles.sidebar}, .${styles.main}, .${styles.body}`,
    );
    // A divider goes between the widgets of an area, never into a tab.
    const row =
      pane &&
      !divider &&
      Array.from(
        pane.querySelectorAll<HTMLElement>(
          `[data-layout-tab-group] > nav.${styles.commentsTabs}`,
        ),
      ).find((row) => {
        const rect = row.getBoundingClientRect();
        return (
          y >= rect.top - TAB_DROP_MARGIN && y <= rect.bottom + TAB_DROP_MARGIN
        );
      });
    if (row && pane) {
      const rect = row.getBoundingClientRect();
      const viewport = pane.getBoundingClientRect();
      if (
        rect.bottom > viewport.top &&
        rect.top < viewport.bottom &&
        x >= rect.left &&
        x <= rect.right &&
        y >= Math.max(viewport.top, rect.top - TAB_DROP_MARGIN) &&
        y <= Math.min(viewport.bottom, rect.bottom + TAB_DROP_MARGIN)
      ) {
        const header = target.closest<HTMLElement>("[data-layout-sortable]");
        if (header && openedTab && header.dataset.layoutRegion === openedTab) {
          return { region: openedTab, tabHeader: true };
        }
        return {
          region: nextIssueLayoutTab(layout, field),
          tab: true,
          tabBefore: tabAt(row, x),
          groupId: groups.find(
            ({ id }) =>
              id === row.parentElement?.dataset.layoutTabGroup &&
              id !== "discussion",
          )?.id as IssueLayoutTab | undefined,
        };
      }
    }
    const area =
      target.closest<HTMLElement>(
        divider
          ? '[data-layout-list]:is([data-layout-region="main"], [data-layout-region="sidebar"])'
          : "[data-layout-region]",
      ) ?? regionBeside(pane, x, y);
    const region =
      (isIssueLayoutRegion(area?.dataset.layoutRegion)
        ? area.dataset.layoutRegion
        : undefined) ??
      (pane?.classList.contains(styles.sidebar)
        ? "sidebar"
        : pane
          ? "main"
          : undefined);
    if (!region) return;

    const list = root.current.querySelector<HTMLElement>(
      `[data-layout-list][data-layout-region="${region}"]`,
    );
    if (!list) return { region };

    // Read the insertion slot from the region as a whole. The placeholder and
    // its surrounding gaps belong to one slot, even when the cursor moves
    // between DOM children or the preview shifts the neighboring fields.
    // The grid fills gaps with later widgets, so read it as it looks: row
    // by row, left to right. A widget narrower than its area has neighbors
    // beside it, so its slot depends on the horizontal position too.
    const children = Array.from(list.children).sort((a, b) => {
      const first = a.getBoundingClientRect();
      const second = b.getBoundingClientRect();
      return first.top - second.top || first.left - second.left;
    });
    const wide = list.clientWidth - 8;
    const inline = (child: Element) =>
      child.getBoundingClientRect().width < wide;
    const slot = children.find((child) =>
      child.hasAttribute("data-layout-placeholder"),
    );
    if (slot) {
      const { top, bottom, left, right } = slot.getBoundingClientRect();
      const style = getComputedStyle(list);
      const gap = Number.parseFloat(style.rowGap) || 0;
      const columnGap = Number.parseFloat(style.columnGap) || 0;
      if (
        y >= top - gap / 2 &&
        y <= bottom + gap / 2 &&
        (!inline(slot) ||
          (x >= left - columnGap / 2 && x <= right + columnGap / 2))
      ) {
        const before = fields.find(
          ({ field }) => field === slot.getAttribute("data-layout-before"),
        )?.field;
        return { region, before };
      }
    }
    for (const child of children) {
      if (
        child.hasAttribute("data-layout-dragging") ||
        child.getAttribute("data-layout-field") === field
      )
        continue;
      // A tab group is addressed by its first field that stays: "before the
      // dragged field itself" would mean not moving at all.
      const tabGroup = groups.find(
        ({ id }) => id === child.getAttribute("data-layout-tab-group"),
      );
      const before = tabGroup
        ? fields.find(
            (entry) =>
              !moving.includes(entry.field) &&
              isIssueLayoutTab(entry.region) &&
              tabGroup.tabs.includes(entry.region),
          )?.field
        : fields.find(
            ({ field }) =>
              field ===
              (child.getAttribute("data-layout-field") ??
                child.getAttribute("data-layout-property-group-anchor")),
          )?.field;
      if (!before) continue;
      const rect = child.getBoundingClientRect();
      if (rect.height <= 0) continue;
      const ahead = inline(child)
        ? y < rect.top || (y <= rect.bottom && x < rect.left + rect.width / 2)
        : y < rect.top + rect.height / 2;
      if (ahead) return { region, before };
    }
    return { region };
  }

  return { tabAt, targetAt };
}
