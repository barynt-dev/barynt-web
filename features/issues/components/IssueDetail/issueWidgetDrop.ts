import type { PanelDrag } from "@/components/ui/layout/WidgetPanel/WidgetPanel";
import type {
  IssueLayout,
  IssueLayoutField,
  IssueWidgetSize,
} from "@/features/issues/issue-layout";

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
