"use client";

import { Icon } from "@iconify/react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import widgetStyles from "@/features/dashboard/components/Widget/widget.module.scss";
import { backgroundProps } from "@/features/dashboard/widgets";
import {
  PriorityIcon,
  StatusIcon,
  TypeIcon,
} from "@/features/issues/components/IssueIcons/IssueIcons";
import {
  ISSUE_GROUP_ICONS,
  issueFieldIcon,
} from "@/features/issues/field-icons";
import {
  addIssueLayoutTab,
  addIssuePropertyToGroup,
  canGroupIssueLayoutField,
  copyIssueLayoutFields,
  dissolveIssueTabGroup,
  groupIssueLayoutFields,
  groupIssueLayoutProperties,
  ISSUE_LAYOUT_PROPERTY_FIELDS,
  ISSUE_PROPERTY_GROUP_SIZES,
  ISSUE_TAB_GROUP_SIZES,
  type IssueBuiltinField,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutRegion,
  type IssueLayoutTab,
  type IssueWidgetSize,
  isIssueDivider,
  isIssueLayoutFieldVisible,
  isIssueLayoutRegion,
  isIssueLayoutTab,
  isProtectedIssueLayoutField,
  issueBaseField,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  issueLayoutTabField,
  issueLayoutTabGroups,
  issueLayoutTabMessage,
  issueLayoutTabs,
  issuePropertyGroupMembers,
  issueTabGroupColumn,
  issueTabGroupDefaultIcons,
  issueTabGroupShowsIcons,
  issueWidgetColorParts,
  issueWidgetSize,
  issueWidgetSizes,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssuePropertyGroup,
  moveIssueTabFields,
  moveIssueTabGroup,
  moveIssueTabToGroup,
  nextIssueLayoutTab,
  removeIssueLayoutField,
  removeIssuePropertyFromGroup,
  renameIssueLayoutTab,
  setIssueLayoutTabIcon,
  stepIssueLayoutField,
  stepIssuePropertyInGroup,
  ungroupIssueProperties,
  updateIssuePropertyGroup,
  updateIssueTabGroup,
  updateIssueWidget,
} from "@/features/issues/issue-layout";
import {
  issueFieldPresent,
  issueWidgetShown,
} from "@/features/issues/issue-presence";
import {
  hasIssueValueColor,
  hasIssueValueIcon,
  hasOwnIssueCard,
  isIssueAddedField,
  isIssueCardWidget,
  isIssueRowWidget,
  isIssueSingleValueField,
  issueAddedKind,
  issueCommentView,
  issueInsightOf,
  issueListStyle,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useHasOpenModal, useModal, useSideModals } from "@/lib/context";
import type { PMDoc } from "@/lib/richtext/types";
import { ShortcutsPausedContext } from "@/lib/shortcuts/useShortcut";
import { isClosedCategory } from "@/lib/status-category";
import { startPointerDrag } from "@/lib/utils/pointerDrag";
import { fullName } from "@/lib/utils/string";
import { useHoldToEdit } from "@/lib/utils/useHoldToEdit";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { IssueDetail } from "@/types";
import { useDragAutoScroll } from "../Board/useDragAutoScroll";
import { IssueAttachments } from "./components/IssueAttachments";
import {
  IssueActivityField,
  IssueCommentField,
  IssueDiscussionTabs,
} from "./components/IssueComments";
import { IssueDescription } from "./components/IssueDescription";
import { IssueExtraWidget } from "./components/IssueExtraWidget/IssueExtraWidget";
import { IssueLabels } from "./components/IssueLabels";
import { IssueMeta } from "./components/IssueMeta";
import { IssuePlanning } from "./components/IssuePlanning";
import { IssueProperties } from "./components/IssueProperties";
import { IssueRelations, RelationCard } from "./components/IssueRelations";
import { IssueSidebar } from "./components/IssueSidebar";
import { IssueTitle } from "./components/IssueTitle";
import { IssueTitleBlock } from "./components/IssueTitleBlock/IssueTitleBlock";
import type { TabsManager } from "./components/IssueWidgetSettings/IssueTabManager";
import { IssueWidgetSettings } from "./components/IssueWidgetSettings/IssueWidgetSettings";
import type { IssueLayoutControls } from "./IssueLayoutControls";
import { useScrolledPast } from "./IssueStackedBody";
import styles from "./issueDetail.module.scss";
import type { IncomingIssueWidget } from "./issueWidgetDrop";

/** How a widget from the "add widget" panel shows its slot. */
interface IncomingLook {
  size: IssueWidgetSize;
  kind: "content" | "property" | "structure" | "group";
}

interface LayoutDrop {
  region: IssueLayoutRegion;
  before?: IssueLayoutField;
  tab?: boolean;
  tabBefore?: IssueLayoutTab;
  tabHeader?: boolean;
  groupId?: IssueLayoutTab;
  /** A property group the field joins (`fields[].group`). */
  group?: string;
}

/**
 * Where a field sits (`data-layout-placement`). Every area is a grid of
 * widgets: four columns in `main` and in tabs, two in the `sidebar`. The
 * stacked view has no sidebar column, so its sidebar fields count as `main`
 * and sit right below the title.
 */
type IssueLayoutPlacement = "main" | "tab" | "sidebar";

const TAB_DROP_MARGIN = 12;
const TAB_HOVER_DELAY = 550;
const GROUP_HOVER_DELAY = 550;
type TabGroup = ReturnType<typeof issueLayoutTabGroups>[number];

function issueLayoutScrollers(target: Element) {
  const scroller = target.closest<HTMLElement>(
    `.${styles.main}, .${styles.body}, .${styles.sidebar}`,
  );
  return scroller ? [scroller] : [];
}

function issueLayoutTabScroller(target: Element) {
  return target.closest<HTMLElement>(
    `[data-layout-tab-group] > nav.${styles.commentsTabs}`,
  );
}

interface CustomIssueBodyProps {
  layout: IssueLayout;
  controls: IssueLayoutControls;
  issue: IssueDetail;
  data: IssueComposerData;
  identifier: string;
  visibleFields: Set<DetailFieldKey>;
  stacked: boolean;
  sidebarWidth?: number;
  onPatch: (patch: IssuePatch) => void;
  onComment: (body: PMDoc) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function CustomIssueBody({
  layout,
  controls,
  issue,
  data,
  identifier,
  visibleFields,
  stacked,
  sidebarWidth,
  onPatch,
  onComment,
  onRefresh,
}: CustomIssueBodyProps) {
  const readOnly = !issue.access.canEdit;

  const linkedComment = useSearchParams().get("comment");
  const commentRegion = layout.fields.find(
    ({ field }) => field === "comments",
  )?.region;
  const [selections, setSelections] = useState<
    Record<string, { link: string | null; tab: IssueLayoutTab }>
  >({});
  const fields = layout.fields.filter(({ field }) =>
    isIssueLayoutFieldVisible(field, visibleFields),
  );
  const tabs = issueLayoutTabs({ ...layout, fields });
  const groups = issueLayoutTabGroups(layout, tabs);
  const regions = ["main", "sidebar", ...tabs] as const;

  function selectedTab(group: TabGroup) {
    const selection = selections[group.id];
    if (selection?.link === linkedComment && group.tabs.includes(selection.tab))
      return selection.tab;
    if (
      linkedComment &&
      commentRegion &&
      isIssueLayoutTab(commentRegion) &&
      group.tabs.includes(commentRegion)
    )
      return commentRegion;
    if (group.tabs.includes("comments")) return "comments";
    return group.tabs[0];
  }

  function selectTab(id: TabGroup["id"], tab: IssueLayoutTab) {
    setSelections((current) => ({
      ...current,
      [id]: { link: linkedComment, tab },
    }));
  }

  function renderField(
    key: IssueLayoutField,
    active: boolean,
    /** The widget's name, where the field brings the header itself. */
    heading?: string,
    inTab?: boolean,
  ) {
    // Only the layout knows a divider; the issue has nothing to say in it.
    if (isIssueDivider(key)) {
      const divider = layout.fields.find(({ field }) => field === key);
      const name = divider?.title;
      return (
        <div
          className={styles.issueDivider}
          data-space={divider?.config?.spacing ?? "tight"}
          data-line={divider?.config?.line ?? "solid"}
        >
          {name ? <h4>{name}</h4> : <hr />}
        </div>
      );
    }
    if (isIssueAddedField(key)) {
      return (
        <IssueExtraWidget
          field={key}
          config={layout.fields.find(({ field }) => field === key)?.config}
          issue={issue}
          data={data}
          onRefresh={onRefresh}
          examples={controls.editing && controls.examples}
        />
      );
    }
    const base = issueBaseField(key);
    switch (base) {
      case "title":
        return (
          <IssueTitleBlock
            issue={issue}
            data={data}
            config={layout.fields.find(({ field }) => field === key)?.config}
          >
            <IssueTitle
              title={issue.title}
              readOnly={readOnly}
              onPatch={onPatch}
            />
          </IssueTitleBlock>
        );
      case "comments":
        return (
          <IssueCommentField
            issueId={issue.id}
            workspaceId={data.workspaceId}
            identifier={identifier}
            comments={issue.comments}
            members={data.members}
            me={data.me}
            data={data}
            canUpdateAnyComment={issue.access.canUpdateAnyComment}
            canDeleteAnyComment={issue.access.canDeleteAnyComment}
            onSubmit={onComment}
            onRefresh={onRefresh}
            active={active}
            showHeading
            activity={issue.activity}
            view={issueCommentView(
              layout.fields.find(({ field }) => field === key)?.config,
            )}
            repliesMode={
              layout.fields.find(({ field }) => field === key)?.config
                ?.replies ?? "last"
            }
            fullText={
              !!layout.fields.find(({ field }) => field === key)?.config
                ?.fullText
            }
            card={
              heading &&
              isIssueCardWidget(
                key,
                layout.fields.find(({ field }) => field === key)?.config,
              )
                ? { name: heading }
                : undefined
            }
          />
        );
      case "activity":
        return (
          <IssueActivityField
            activity={issue.activity}
            workspaceId={data.workspaceId}
            showHeading
            config={layout.fields.find(({ field }) => field === key)?.config}
          />
        );

      // Properties always render as rows; the placement styles them.
      // Origin and times are shown only: no button, nothing to pick.
      case "project":
      case "creator":
      case "created":
      case "updated":
      case "updatedBy":
        return (
          <IssueMeta issue={issue} data={data} layout="aside" only={base} />
        );
      case "description":
        return (
          <IssueDescription
            issueId={issue.id}
            description={issue.description}
            data={data}
            readOnly={readOnly}
            onPatch={onPatch}
            onRefresh={onRefresh}
            card={
              heading &&
              isIssueCardWidget(
                key,
                layout.fields.find(({ field }) => field === key)?.config,
              )
                ? { name: heading }
                : undefined
            }
          />
        );
      case "subIssues":
      case "relations":
        return (
          <IssueRelations
            issue={issue}
            data={data}
            onRefresh={onRefresh}
            section={base}
            name={heading}
            inTab={inTab}
            card={isIssueCardWidget(
              key,
              layout.fields.find(({ field }) => field === key)?.config,
            )}
            classic={
              issueListStyle(
                layout.fields.find(({ field }) => field === key)?.config,
              ) === "classic"
            }
          />
        );
      case "attachments":
        return (
          <IssueAttachments
            issueId={issue.id}
            attachments={issue.attachments}
            readOnly={readOnly}
            onRefresh={onRefresh}
            card={
              heading &&
              isIssueCardWidget(
                key,
                layout.fields.find(({ field }) => field === key)?.config,
              )
                ? { name: heading }
                : undefined
            }
          />
        );
      case "labels":
        return (
          <IssueLabels
            issue={issue}
            data={data}
            layout="aside"
            onPatch={onPatch}
            config={layout.fields.find(({ field }) => field === key)?.config}
            card={
              heading &&
              isIssueCardWidget(
                key,
                layout.fields.find(({ field }) => field === key)?.config,
              )
                ? { name: heading }
                : undefined
            }
            summary={narrow(key)}
            // A group's tiles stay low: one row of chips, the rest "+N".
            previewRows={inPropertyGroup(key) ? 1 : 2}
          />
        );
      case "dueDate":
      case "storyPoints":
      case "estimateHours":
        return (
          <IssuePlanning
            issue={issue}
            layout="aside"
            visibleFields={new Set([base])}
            onPatch={onPatch}
          />
        );
      default:
        return (
          <IssueProperties
            issue={issue}
            data={data}
            layout="aside"
            visibleFields={new Set([base as DetailFieldKey])}
            onPatch={onPatch}
          />
        );
    }
  }

  const t = useTranslations();
  const format = useFormatter();
  const closed = (status: string) =>
    isClosedCategory(data.statuses.find((s) => s.id === status)?.category);

  /** The due date seen from today: how far off, and whether it has passed. */
  function dueState() {
    if (issue.dueDate === null) return;
    const due = new Date(issue.dueDate);
    const now = new Date();
    // Due dates are stored as midnight UTC of their day.
    const today = new Date(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
    );
    return {
      hint: format.relativeTime(due, { now: today, unit: "day" }),
      overdue: due < today && !closed(issue.status),
    };
  }

  /** The colour of a single value, for a widget that takes it on: the
   *  status', priority's or type's own, red for a passed due date. */
  function valueColor(field: IssueLayoutField): string | undefined {
    switch (issueBaseField(field)) {
      case "status":
        return data.statuses.find(({ id }) => id === issue.status)?.color;
      case "priority":
        return data.priorities.find(({ id }) => id === issue.priority)?.color;
      case "type":
        return data.issueTypes.find(({ id }) => id === issue.type)?.color;
      case "dueDate":
        return dueState()?.overdue ? "var(--red)" : undefined;
    }
  }

  /** Where a widget is narrow: at half width, or as a tile of a property
   *  group (which sets the widths there). */
  function narrow(field: IssueLayoutField) {
    const entry = layout.fields.find((other) => other.field === field);
    if (!entry) return false;
    if (inPropertyGroup(field)) return true;
    return issueWidgetSize(entry) === "M";
  }

  function inPropertyGroup(field: IssueLayoutField) {
    const entry = layout.fields.find((other) => other.field === field);
    return !!entry?.group && !!layout.propertyGroups?.[entry.group];
  }

  /** A value as text, for a card's tooltip: only the names, which can be
   *  longer than the card is wide. Dates and numbers always fit. */
  function valueName(field: IssueLayoutField): string | undefined {
    switch (issueBaseField(field)) {
      case "type":
        return data.issueTypes.find(({ id }) => id === issue.type)?.name;
      case "status":
        return data.statuses.find(({ id }) => id === issue.status)?.name;
      case "priority":
        return data.priorities.find(({ id }) => id === issue.priority)?.name;
      case "assignee": {
        const member = data.members.find(({ id }) => id === issue.assignee);
        return member ? fullName(member) : t("fields.unassigned");
      }
    }
  }

  /** A value's own symbol, large, for a card's tile. */
  function valueHero(field: IssueLayoutField) {
    switch (issueBaseField(field)) {
      case "type":
        return (
          <TypeIcon
            type={issue.type}
            size={24}
            color={data.issueTypes.find(({ id }) => id === issue.type)?.color}
          />
        );
      case "status":
        return (
          <StatusIcon
            status={issue.status}
            size={24}
            color={data.statuses.find(({ id }) => id === issue.status)?.color}
          />
        );
      case "priority":
        return <PriorityIcon priority={issue.priority} size={24} />;
      case "assignee":
        return (
          <Avatar
            avatar={
              data.members.find(({ id }) => id === issue.assignee) ?? null
            }
            size={44}
            placeholder
          />
        );
    }
  }

  /** What a widget says beyond its value, where its size has room. */
  function renderExtra(field: IssueLayoutField) {
    if (field === "dueDate") {
      const due = dueState();
      return (
        due && (
          <span className={styles.issueWidgetHint} suppressHydrationWarning>
            {due.hint}
          </span>
        )
      );
    }
  }
  /** Standard widgets folded away behind their header, as a card folds. */
  const [folded, setFolded] = useState<ReadonlySet<IssueLayoutField>>(
    () => new Set(),
  );
  /** Property groups folded on request, by id; unset follows the layout. */
  const [groupFolds, setGroupFolds] = useState<Record<string, boolean>>({});
  // Elements, not refs: the observer starts over once either exists.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [pinTarget, setPinTarget] = useState<HTMLElement | null>(null);
  const pinned = useScrolledPast(scroller, pinTarget);
  const toggleFolded = (field: IssueLayoutField) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(field)) next.add(field);
      return next;
    });
  const [drag, setDrag] = useState<{
    field: IssueLayoutField;
    /** Set while a whole property group moves; `field` is its first one. */
    groupId?: string;
    /** Set while a whole tab group moves; `field` is its first field. */
    tabGroupId?: IssueLayoutTab;
    width: number;
    height: number;
    frameHeight?: number;
    origin: LayoutDrop;
    over?: LayoutDrop;
    openedTab?: IssueLayoutTab;
    openingTab?: IssueLayoutTab;
    grouping?: { field: IssueLayoutField; ready: boolean };
    /** A widget coming from the "add widget" panel, not on the page yet. */
    incoming?: IncomingLook;
  } | null>(null);
  /** The slot a group or tab group was dropped into, kept while its
   *  members are picked in the panel. */
  const [reserved, setReserved] = useState<
    (IncomingLook & { over: LayoutDrop; height: number }) | null
  >(null);
  const [tabDrag, setTabDrag] = useState<{
    source: IssueLayoutTab;
    width: number;
    height: number;
    frameHeight?: number;
    over?: { before?: IssueLayoutTab };
    outside?: LayoutDrop;
    /** The slot in another tab bar the pointer is on. */
    other?: { groupId: TabGroup["id"]; before?: IssueLayoutTab };
  } | null>(null);
  // With a second tab bar to aim at, a tab drag must not move anything: a
  // preview that takes room pushes that bar out from under the pointer.
  const steady =
    !!tabDrag && groups.filter((group) => group.tabs.length > 1).length > 1;
  const displayedTabDrop = useRef(tabDrag);
  displayedTabDrop.current = tabDrag;
  const label = (field: IssueLayoutField) => t(issueLayoutFieldMessage(field));

  function move(
    field: IssueLayoutField,
    region: IssueLayoutRegion,
    before?: IssueLayoutField,
    group?: string | null,
  ) {
    controls.change((draft) =>
      moveIssueLayoutField(draft, field, region, before, group),
    );
  }

  const { openModal } = useModal();
  // A widget's settings beside the page: another widget clicked swaps them.
  const side = useSideModals();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const editing = controls.editing;
  // Leaving edit mode (cancel, save) takes the settings beside the page
  // with it: clicks reach the page past them, the edit bar's too.
  useEffect(() => {
    if (!editing) side.swap();
  }, [editing, side]);
  const sizeItems = (sizes: IssueWidgetSize[]) =>
    sizes.map((size) => ({
      value: size,
      // Short: the switch sits on the widget, which may be half the sidebar.
      label: t(`issueLayout.sizeShort_${size}`),
    }));
  const step = (field: IssueLayoutField, by: -1 | 1) =>
    controls.change((draft) =>
      stepIssueLayoutField(draft, field, by, (other) =>
        isIssueLayoutFieldVisible(other, visibleFields),
      ),
    );
  const removeField = (field: IssueLayoutField) =>
    controls.change((draft) => removeIssueLayoutField(draft, field));

  function openFieldSettings(field: IssueLayoutField) {
    const entry = fields.find((entry) => entry.field === field);
    if (!entry) return;
    side.open(
      ({ close }) => (
        <IssueWidgetSettings
          name={label(field)}
          nameable={field !== "title"}
          value={{ ...entry, size: issueWidgetSize(entry) }}
          sizes={entry.group ? [] : issueWidgetSizes(field)}
          presence={
            field === "title" || isIssueDivider(field) || entry.group
              ? undefined
              : { value: entry.config?.show }
          }
          colorParts={issueWidgetColorParts(field)}
          backgrounds={!isIssueDivider(field)}
          plain={isIssueDivider(field)}
          cardAccent={(config) =>
            !isIssueCardWidget(field, config)
              ? undefined
              : issueInsightOf(field) === "blockers"
                ? "orange"
                : issueInsightOf(field) === "parent"
                  ? "teal"
                  : issueBaseField(field) === "subIssues"
                    ? "teal"
                    : "blue"
          }
          content={
            isIssueDivider(field)
              ? { kind: "divider", value: entry.config }
              : isIssueAddedField(field)
                ? { kind: issueAddedKind(field), value: entry.config, data }
                : // In a group, the group is the frame: no card of its own —
                  // but a single value still takes its own colour there.
                  field === "title" ||
                    !entry.group ||
                    hasOwnIssueCard(field) ||
                    isIssueSingleValueField(field)
                  ? {
                      kind: issueBaseField(field) as IssueBuiltinField,
                      value: entry.config,
                      grouped: inPropertyGroup(field),
                      summary:
                        issueBaseField(field) === "labels" && narrow(field),
                    }
                  : undefined
          }
          textIsTitle={field === "title"}
          openGroup={
            entry.group
              ? () => openGroupSettings(entry.group as string)
              : undefined
          }
          sheet={isPhone}
          onChange={(patch) =>
            controls.change((draft) => updateIssueWidget(draft, field, patch))
          }
          onMove={(by) => step(field, by)}
          remove={
            isProtectedIssueLayoutField(field)
              ? undefined
              : {
                  label: t("issueLayout.removeWidget"),
                  run: () => removeField(field),
                }
          }
          close={close}
        />
      ),
      isPhone ? { placement: "bottom" } : { placement: "left" },
    );
  }

  /** Where the last press on a group began: a press that travelled was a
   *  drag, not a click. */
  const pressed = useRef({ x: 0, y: 0 });
  /**
   * While arranging, everything of a group that isn't one of its widgets or
   * controls — edge, gaps, head, background — opens its settings.
   */
  const groupSurface = (open: () => void) =>
    editing
      ? {
          onPointerDownCapture: (event: React.PointerEvent) => {
            pressed.current = { x: event.clientX, y: event.clientY };
          },
          onClick: (event: React.MouseEvent<HTMLElement>) => {
            const { target, currentTarget } = event;
            // The settings window's own clicks bubble here through React.
            if (!(target instanceof Element)) return;
            if (!currentTarget.contains(target)) return;
            const own = target.closest(
              "button, a, input, select, textarea, label, [contenteditable], [role=radio], [data-layout-field]",
            );
            if (own && currentTarget.contains(own)) return;
            // A group within a group answers for itself.
            event.stopPropagation();
            const { x, y } = pressed.current;
            if (Math.hypot(event.clientX - x, event.clientY - y) > 5) return;
            if (!controls.pending) open();
          },
        }
      : undefined;

  /** A property as the group settings list it. */
  const groupMember = (field: IssueLayoutField) => ({
    field,
    name: label(field),
    icon: issueFieldIcon(field),
  });

  function openGroupSettings(id: string) {
    const config = layout.propertyGroups?.[id];
    if (!config) return;
    side.open(
      ({ close }) => (
        <IssueWidgetSettings
          name={t("issueLayout.propertyGroup")}
          value={{ ...config, size: config.size ?? "W" }}
          sizes={ISSUE_PROPERTY_GROUP_SIZES}
          colorParts={["titleColor", "iconColor", "textColor"]}
          sheet={isPhone}
          onChange={(patch) =>
            controls.change((draft) =>
              updateIssuePropertyGroup(draft, id, patch),
            )
          }
          members={{
            items: issuePropertyGroupMembers(layout, id).map(({ field }) =>
              groupMember(field),
            ),
            // Every property the project shows that isn't in this group:
            // elsewhere on the page, in another group, or removed.
            available: ISSUE_LAYOUT_PROPERTY_FIELDS.filter(
              (field) =>
                isIssueLayoutFieldVisible(field, visibleFields) &&
                layout.fields.find((entry) => entry.field === field)?.group !==
                  id,
            )
              .map(groupMember)
              .sort((a, b) => a.name.localeCompare(b.name)),
            add: (field) =>
              controls.change((draft) =>
                addIssuePropertyToGroup(draft, field as IssueLayoutField, id),
              ),
            remove: (field) =>
              controls.change((draft) =>
                removeIssuePropertyFromGroup(draft, field as IssueLayoutField),
              ),
            move: (field, by) =>
              controls.change((draft) =>
                stepIssuePropertyInGroup(draft, field as IssueLayoutField, by),
              ),
            open: (field) =>
              latestOpenFieldSettings.current(field as IssueLayoutField),
          }}
          remove={{
            label: t("issueLayout.ungroup"),
            run: () =>
              controls.change((draft) => ungroupIssueProperties(draft, id)),
          }}
          close={close}
        />
      ),
      isPhone ? { placement: "bottom" } : { placement: "left" },
    );
  }

  /** An inline tab group's tabs for its settings, read from the live
   *  layout (the settings window outlives the render that opened it). */
  function tabsManager(id: IssueLayoutTab): TabsManager {
    const visible = (current: IssueLayout) =>
      current.fields.filter(({ field }) =>
        isIssueLayoutFieldVisible(field, visibleFields),
      );
    const tabsOf = (current: IssueLayout) =>
      issueLayoutTabGroups(
        current,
        issueLayoutTabs({ ...current, fields: visible(current) }),
      ).find((group) => group.id === id)?.tabs ?? [];
    const widget = (entry: { field: IssueLayoutField; title?: string }) => ({
      field: entry.field,
      name: entry.title ?? label(entry.field),
      icon: issueFieldIcon(entry.field),
    });
    return {
      read: () => {
        const current = latestLayout.current;
        const tabs = tabsOf(current);
        const shown = visible(current);
        return {
          tabs: tabs.map((tab) => ({
            id: tab,
            placeholder: t(issueLayoutTabMessage(tab)),
            name: current.tabNames?.[tab] ?? "",
            icon: current.tabIcons?.[tab],
            defaultIcon: issueFieldIcon(issueLayoutTabField(tab)),
            widgets: shown.filter((e) => e.region === tab).map(widget),
          })),
          // Anything on the page outside this group, but the title and the
          // dividers, which no tab takes.
          addable: shown
            .filter(
              (e) =>
                e.field !== "title" &&
                !isIssueDivider(e.field) &&
                !(isIssueLayoutTab(e.region) && tabs.includes(e.region)),
            )
            .map(widget)
            .sort((a, b) => a.name.localeCompare(b.name)),
        };
      },
      rename: (tab, name) =>
        controls.change((draft) =>
          renameIssueLayoutTab(draft, tab as IssueLayoutTab, name),
        ),
      setIcon: (tab, icon) =>
        controls.change((draft) =>
          setIssueLayoutTabIcon(
            draft,
            tab as IssueLayoutTab,
            ISSUE_GROUP_ICONS.find((option) => option === icon),
          ),
        ),
      moveTab: (tab, by) =>
        controls.change((draft) => {
          const tabs = tabsOf(draft);
          const index = tabs.indexOf(tab as IssueLayoutTab);
          if (index < 0 || !tabs[index + by]) return draft;
          return moveIssueLayoutTab(
            draft,
            tab as IssueLayoutTab,
            tabs[index + (by < 0 ? -1 : 2)],
          );
        }),
      addWidget: (tab, field) =>
        controls.change((draft) => {
          const copied = copyIssueLayoutFields(draft, [
            field as IssueLayoutField,
          ]);
          return moveIssueLayoutField(
            copied.layout,
            copied.fields[0],
            tab as IssueLayoutTab,
          );
        }),
      // Out of the tab into the main column, right after the group.
      removeWidget: (field) =>
        controls.change((draft) => {
          const tabs = tabsOf(draft);
          const last = draft.fields.findLastIndex(
            ({ region }) => isIssueLayoutTab(region) && tabs.includes(region),
          );
          const next = draft.fields
            .slice(last + 1)
            .find(({ region }) => region === "main")?.field;
          return moveIssueLayoutField(
            draft,
            field as IssueLayoutField,
            "main",
            next,
          );
        }),
      openWidget: (field) =>
        latestOpenFieldSettings.current(field as IssueLayoutField),
      // One on the page elsewhere comes as a copy; that one stays.
      addTab: (field) =>
        controls.change((draft) => {
          const copied = copyIssueLayoutFields(draft, [
            field as IssueLayoutField,
          ]);
          const added = copied.fields[0];
          return addIssueLayoutTab(
            copied.layout,
            added,
            nextIssueLayoutTab(copied.layout, added),
            undefined,
            id,
          );
        }),
    };
  }

  function openTabSettings(group: TabGroup) {
    const look = layout.tabLooks?.[group.id];
    side.open(
      ({ close }) => (
        <IssueWidgetSettings
          name={t("issueLayout.tabGroup")}
          nameable={false}
          value={{
            ...look,
            size: look?.size ?? "W",
            icons: issueTabGroupShowsIcons(look, group.tabs)
              ? "shown"
              : "hidden",
          }}
          // The discussion sits below the grid, always full width.
          sizes={group.id === "discussion" ? [] : ISSUE_TAB_GROUP_SIZES}
          colorParts={["titleColor"]}
          sheet={isPhone}
          onChange={(patch) => {
            // Picking what the bar does anyway goes back to following it.
            const standard = issueTabGroupDefaultIcons(group.tabs)
              ? "shown"
              : "hidden";
            controls.change((draft) =>
              updateIssueTabGroup(
                draft,
                group.id,
                patch.icons === standard
                  ? { ...patch, icons: undefined }
                  : patch,
              ),
            );
          }}
          tabs={{
            names: group.tabs.map((tab) => ({
              id: tab,
              placeholder: t(issueLayoutTabMessage(tab)),
              value: layout.tabNames?.[tab] ?? "",
            })),
            onRename: (id, name) => {
              const tab = group.tabs.find((tab) => tab === id);
              if (tab)
                controls.change((draft) =>
                  renameIssueLayoutTab(draft, tab, name),
                );
            },
            // The discussion's tabs are arranged on the page only.
            ...(group.id !== "discussion" && {
              manage: tabsManager(group.id),
            }),
          }}
          close={close}
        />
      ),
      isPhone ? { placement: "bottom" } : { placement: "left" },
    );
  }

  const root = useRef<HTMLDivElement>(null);
  // For windows opened from here, which outlive the render that opened them.
  const latestLayout = useRef(layout);
  latestLayout.current = layout;
  // Opened from another window, after the layout may have changed there.
  const latestOpenFieldSettings = useRef(openFieldSettings);
  latestOpenFieldSettings.current = openFieldSettings;
  // Holding a widget, a group or a tab bar down opens edit mode — a tab too,
  // which stands for its bar. Fields one can write in, the title among them,
  // keep their press.
  const hold = useHoldToEdit(
    "[data-layout-field], [data-layout-property-group], [data-layout-tab-group] > nav",
    controls.start,
    {
      enabled: !editing && !controls.pending,
      // A property card, and a standard property, are one big
      // button for their value: holding it anywhere counts for the widget,
      // as on a dashboard tile.
      through: [
        "[data-layout-tab-group] > nav",
        "[data-property-card] button",
        "[data-labels-summary]",
        '[data-layout-kind="property"][data-widget-headed]:not([data-layout-field="labels"], [data-layout-as="labels"], [data-layout-placement="group"]) button[data-field-nav]',
      ].join(", "),
    },
  );
  const cleanupDrag = useRef<(() => void) | null>(null);
  // A keyboard move remounts the widget elsewhere; focus goes with it.
  const refocus = useRef<IssueLayoutField>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the arrangement changed.
  useEffect(() => {
    if (!refocus.current) return;
    root.current
      ?.querySelector<HTMLElement>(
        `[data-layout-field="${refocus.current}"] > [data-layout-cover]`,
      )
      ?.focus();
    refocus.current = null;
  }, [layout]);

  // Esc leaves edit mode like "Cancel", asking first when there is something
  // to lose — instead of closing the panel around it. At `window` level so it
  // runs before the panel's own handler.
  const confirm = useConfirm();
  const hasOpenModal = useHasOpenModal();
  const onEscape = useRef<(event: KeyboardEvent) => void>(null);
  onEscape.current = async (event) => {
    if (
      event.key !== "Escape" ||
      hasOpenModal ||
      // A running drag, an open menu and a text field each own the key.
      drag ||
      tabDrag ||
      document.querySelector("[data-popover-content]") ||
      // The add panel steps back and closes itself first.
      document.querySelector("[data-widget-panel]") ||
      (event.target as Element).closest?.("input, textarea, select")
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (
      controls.dirty &&
      !(await confirm({
        title: t("widgets.discardTitle"),
        description: t("issueLayout.discardBody"),
        confirmLabel: t("widgets.discard"),
        cancelLabel: t("widgets.keepEditing"),
        danger: true,
      }))
    )
      return;
    controls.cancel();
  };
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => onEscape.current?.(event);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editing]);

  const displayedDrop = useRef(drag?.over);
  displayedDrop.current = drag?.over;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Switching issues cancels the gesture even when the panel stays mounted.
  useEffect(() => () => cleanupDrag.current?.(), [issue.id]);
  useDragAutoScroll(
    root,
    drag || tabDrag ? "card" : null,
    issueLayoutScrollers,
    issueLayoutTabScroller,
  );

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
   * The slot inside a property group under the pointer. Only a single
   * property can join a group; content and whole groups pass over it.
   */
  function groupSlotAt(
    target: Element,
    x: number,
    y: number,
    field: IssueLayoutField,
  ): LayoutDrop | undefined {
    if (issueLayoutFieldKind(field) !== "property") return;
    const card = target.closest<HTMLElement>("[data-layout-property-group]");
    const list = card?.querySelector<HTMLElement>(
      "[data-layout-property-group-list]",
    );
    const id = card?.dataset.layoutPropertyGroup;
    const region = list?.dataset.layoutGroupRegion;
    if (!card || !list || !id || !isIssueLayoutRegion(region)) return;
    const across = card.dataset.orientation === "horizontal";
    const style = getComputedStyle(list);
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

  function expandedFrameHeight() {
    // Keep the centered dialog stable when a block leaves its original area.
    return root.current?.closest(`.${styles.expanded}`)
      ? root.current.getBoundingClientRect().height
      : undefined;
  }

  /**
   * Drags one field, or with `groupId` a whole property group by its grip
   * (`field` is then the group's first member), or with `tabGroupId` a whole
   * tab group by its bar (`field` is then its first field). A tab group
   * stays in the main column, where tab groups live.
   */
  function startFieldDrag(
    event: PointerEvent<HTMLElement>,
    field: IssueLayoutField,
    groupId?: string,
    tabGroupId?: IssueLayoutTab,
  ) {
    if (!editing || event.button !== 0 || !event.isPrimary || controls.pending)
      return;
    if (!(event.target instanceof Element)) return;
    // The whole widget drags; only its own controls don't.
    const control = event.target.closest(
      "button, a, input, select, textarea, [contenteditable]",
    );
    if (control && !control.hasAttribute("data-layout-cover")) return;
    // A field inside a group starts its own drag, not the group's.
    event.stopPropagation();
    const source = event.currentTarget;
    const origin = fields.find((entry) => entry.field === field);
    if (!origin) return;
    const kind = issueLayoutFieldKind(field);
    const rect = source.getBoundingClientRect();
    const grabX = event.clientX - rect.left;
    const grabY = event.clientY - rect.top;
    const frameHeight = expandedFrameHeight();
    const following = source.nextElementSibling;
    const nextField =
      following?.getAttribute("data-layout-field") ??
      following?.getAttribute("data-layout-group-anchor") ??
      following?.getAttribute("data-layout-property-group-anchor");
    // Dropped nowhere, a field returns to where it was, group included.
    const initial: LayoutDrop = {
      region: tabGroupId
        ? issueTabGroupColumn(layout, tabGroupId)
        : origin.region,
      before: fields.find(({ field }) => field === nextField)?.field,
      ...(!groupId && !tabGroupId && origin.group && { group: origin.group }),
    };
    let hoveredTab: IssueLayoutTab | undefined;
    let openedTab: IssueLayoutTab | undefined;
    let hoverTimer: ReturnType<typeof setTimeout> | undefined;
    let groupTarget: IssueLayoutField | undefined;
    let groupingReady = false;
    let groupTimer: ReturnType<typeof setTimeout> | undefined;
    let ghost: HTMLElement;
    const tabGroupTabs = tabGroupId
      ? (layout.tabGroups?.[tabGroupId] ?? [])
      : [];
    const moving = groupId
      ? fields.filter((entry) => entry.group === groupId).map((e) => e.field)
      : tabGroupId
        ? fields
            .filter(
              ({ region }) =>
                isIssueLayoutTab(region) && tabGroupTabs.includes(region),
            )
            .map((e) => e.field)
        : [field];

    // Content held over content becomes tabs; a property held over a
    // property becomes (or joins) a property group.
    function groupingAt(target: Element | null, x: number, y: number) {
      if (
        groupId ||
        tabGroupId ||
        (kind === "content" && !canGroupIssueLayoutField(field)) ||
        !root.current?.contains(target)
      )
        return;
      const row = target?.closest<HTMLElement>("[data-layout-groupable]");
      // Inside a group there is nothing to bundle: the pointer picks a slot.
      if (
        row?.dataset.layoutGroupable !== kind ||
        row.closest("[data-layout-property-group]")
      )
        return;
      const rect = row.getBoundingClientRect();
      // Widgets side by side are crossed sideways, so only their middle
      // counts.
      const across =
        row.offsetWidth < (row.parentElement?.clientWidth ?? 0) - 8;
      if (across) {
        const edge = Math.min(16, rect.width / 4);
        if (x < rect.left + edge || x > rect.right - edge) return;
      } else {
        const edge = Math.min(10, rect.height / 5);
        if (y < rect.top + edge || y > rect.bottom - edge) return;
      }
      const hovered = fields.find(
        (entry) =>
          entry.field !== field && entry.field === row.dataset.layoutField,
      );
      return hovered?.field;
    }

    function watchGrouping(next: IssueLayoutField | undefined) {
      if (next === groupTarget) return;
      clearTimeout(groupTimer);
      groupTarget = next;
      groupingReady = false;
      if (next) ghost.dataset.layoutGroupGhost = "waiting";
      else delete ghost.dataset.layoutGroupGhost;
      setDrag(
        (current) =>
          current && {
            ...current,
            grouping: next && { field: next, ready: false },
          },
      );
      if (!next) return;
      groupTimer = setTimeout(() => {
        groupingReady = true;
        ghost.dataset.layoutGroupGhost = "ready";
        setDrag(
          (current) =>
            current && {
              ...current,
              grouping: { field: next, ready: true },
            },
        );
      }, GROUP_HOVER_DELAY);
    }

    function watchTab(target: Element | null, x: number) {
      const header = root.current?.contains(target)
        ? target?.closest<HTMLElement>("[data-layout-sortable]")
        : undefined;
      const rect = header?.getBoundingClientRect();
      const next =
        rect && x > rect.left + 8 && x < rect.right - 8
          ? tabs.find((id) => id === header?.dataset.layoutRegion)
          : undefined;
      if (next === hoveredTab) return;
      clearTimeout(hoverTimer);
      hoveredTab = next;
      setDrag(
        (current) =>
          current && {
            ...current,
            openingTab: next === openedTab ? undefined : next,
          },
      );
      if (!next || next === openedTab) return;
      hoverTimer = setTimeout(() => {
        openedTab = next;
        setDrag(
          (current) =>
            current && {
              ...current,
              openedTab: next,
              openingTab: undefined,
              over: { region: next, tabHeader: true },
            },
        );
      }, TAB_HOVER_DELAY);
    }

    /** A whole group can't open a new tab or nest into another group; a
     *  tab group stays in the main column. */
    function dropFor(hit: LayoutDrop | undefined): LayoutDrop | undefined {
      // A tab group goes into a column, not into a tab or another bar.
      if (
        tabGroupId &&
        ((hit?.region !== "main" && hit?.region !== "sidebar") ||
          hit.tab ||
          hit.tabHeader)
      )
        return undefined;
      if ((!groupId && !tabGroupId) || !hit) return hit;
      if (hit.tab) return undefined;
      if (hit.group) {
        const anchor = fields.find((entry) => entry.group === hit.group);
        return { region: hit.region, before: anchor?.field };
      }
      return hit;
    }

    const end = () => {
      clearTimeout(hoverTimer);
      clearTimeout(groupTimer);
      cleanupDrag.current = null;
      setDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source,
      ghostClass: styles.issueLayoutGhost,
      onStart: (preview) => {
        ghost = preview;
        ghost.dataset.layoutFieldLabel = groupId
          ? (layout.propertyGroups?.[groupId]?.title ??
            t("issueLayout.propertyGroup"))
          : tabGroupId
            ? t("issueLayout.tabGroup")
            : label(field);
        ghost.style.setProperty("--layout-grab-x", `${grabX}px`);
        ghost.style.setProperty("--layout-grab-y", `${grabY}px`);
        setDrag({
          field,
          groupId,
          tabGroupId,
          width: rect.width,
          height: rect.height,
          frameHeight,
          origin: initial,
          over: initial,
        });
      },
      onMove: (x, y, target) => {
        // A tab group passing over tab bars opens none of their tabs.
        if (!tabGroupId) watchTab(target, x);
        const group = groupingAt(target, x, y);
        watchGrouping(group);
        // A moving insertion placeholder can push the field out from under
        // the pointer while the user is holding over it to create tabs.
        if (group) return;
        const over =
          dropFor(targetAt(target, x, y, field, openedTab, moving)) ?? initial;
        setDrag((current) => {
          if (
            !current ||
            (current.over?.region === over?.region &&
              current.over?.before === over?.before &&
              current.over?.tab === over?.tab &&
              current.over?.tabHeader === over?.tabHeader &&
              current.over?.tabBefore === over?.tabBefore &&
              current.over?.groupId === over?.groupId &&
              current.over?.group === over?.group)
          )
            return current;
          return { ...current, over };
        });
      },
      onDrop: (x, y, target) => {
        const group = groupingAt(target, x, y);
        if (group && group === groupTarget && groupingReady) {
          end();
          controls.change((draft) =>
            kind === "property"
              ? groupIssueLayoutProperties(draft, field, group)
              : groupIssueLayoutFields(draft, field, group),
          );
          return;
        }
        const hit = dropFor(targetAt(target, x, y, field, openedTab, moving));
        // Inserting the placeholder moves the surrounding rows. Commit the
        // displayed slot when the pointer is still in that region.
        const over =
          !group &&
          hit &&
          displayedDrop.current?.region === hit.region &&
          displayedDrop.current.tab === hit.tab &&
          displayedDrop.current.tabHeader === hit.tabHeader &&
          displayedDrop.current.group === hit.group
            ? displayedDrop.current
            : hit;
        end();
        if (tabGroupId) {
          if (over)
            controls.change((draft) =>
              moveIssueTabGroup(
                draft,
                tabGroupId,
                over.before,
                over.region === "sidebar" ? "sidebar" : "main",
              ),
            );
        } else if (over && groupId) {
          controls.change((draft) =>
            moveIssuePropertyGroup(draft, groupId, over.region, over.before),
          );
          const region = over.region;
          const tabGroup = groups.find(
            ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
          );
          if (tabGroup && isIssueLayoutTab(region))
            selectTab(tabGroup.id, region);
        } else if (over) {
          if (over.tab && isIssueLayoutTab(over.region)) {
            const tab = over.region;
            controls.change((draft) =>
              addIssueLayoutTab(
                draft,
                field,
                tab,
                over.tabBefore,
                over.groupId,
              ),
            );
            selectTab(over.groupId ?? "discussion", tab);
          } else {
            move(field, over.region, over.before, over.group ?? null);
            const region = over.region;
            const group = groups.find(
              ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
            );
            if (group && isIssueLayoutTab(region)) selectTab(group.id, region);
          }
        }
      },
      onCancel: end,
    });
  }

  /**
   * Where an added widget goes. A new group's members leave their places,
   * so a slot before one of them is the slot before the next field that
   * stays.
   */
  function placeIncoming(
    draft: IssueLayout,
    incoming: IncomingIssueWidget,
    over: LayoutDrop,
  ): IssueLayout {
    const { composed } = incoming;
    const next = incoming.update ? incoming.update(draft) : draft;
    const entry = next.fields.find((e) => e.field === incoming.field);
    if (!composed)
      return moveIssueLayoutField(
        next,
        incoming.field,
        over.region,
        over.before,
        over.group ?? null,
      );
    const members = new Set(
      next.fields
        .filter((e) =>
          composed === "group"
            ? !!entry?.group && e.group === entry.group
            : e.region === entry?.region,
        )
        .map((e) => e.field),
    );
    const order = draft.fields.filter((e) => e.region === over.region);
    const at = order.findIndex((e) => e.field === over.before);
    const before =
      at < 0
        ? undefined
        : order.slice(at).find((e) => !members.has(e.field))?.field;
    if (composed === "group") {
      if (!entry?.group) return next;
      const moved = moveIssuePropertyGroup(
        next,
        entry.group,
        over.region,
        before,
      );
      return incoming.fit
        ? updateIssuePropertyGroup(moved, entry.group, {
            orientation: over.region === "sidebar" ? "vertical" : "horizontal",
          })
        : moved;
    }
    const group = issueLayoutTabGroups(next).find(
      ({ tabs }) =>
        !!entry &&
        isIssueLayoutTab(entry.region) &&
        tabs.includes(entry.region),
    );
    return group && group.id !== "discussion"
      ? moveIssueTabGroup(
          next,
          group.id,
          before,
          over.region === "sidebar" ? "sidebar" : "main",
        )
      : next;
  }

  /**
   * A widget pulled from the "add widget" panel: the panel runs the pointer,
   * the page shows the slot under it as for a widget moved here — and on
   * the drop adds it there, in one step. Not into a tab bar (a new tab) or
   * a property group; a tab group into a column. A group or tab group
   * without its members yet keeps the slot (`reserved`) while they are
   * picked in the panel.
   */
  function startIncoming(incoming: IncomingIssueWidget) {
    if (!editing || controls.pending || drag || tabDrag) return null;
    setReserved(null);
    const { composed } = incoming;
    // A new group or tab group isn't on the page yet; its first member is,
    // and must not count as the one moving (it would vanish while aimed).
    const field = composed ? ("incoming" as IssueLayoutField) : incoming.field;
    const kind =
      composed === "group"
        ? "group"
        : composed === "tabs"
          ? "content"
          : issueLayoutFieldKind(field);
    const dropFor = (hit: LayoutDrop | undefined) => {
      if (!hit || hit.tab || hit.tabHeader) return undefined;
      if (
        composed === "tabs" &&
        hit.region !== "main" &&
        hit.region !== "sidebar"
      )
        return undefined;
      if (composed && hit.group) return undefined;
      return hit;
    };
    const aim = (target: Element | null, x: number, y: number) =>
      dropFor(targetAt(target, x, y, field));
    const height = kind === "property" ? 72 : 120;
    setDrag({
      field,
      width: 0,
      height,
      frameHeight: expandedFrameHeight(),
      origin: { region: "main" },
      incoming: { size: incoming.size, kind },
    });

    return {
      move: (x: number, y: number, target: Element | null) => {
        const over = aim(target, x, y);
        setDrag((current) => {
          if (
            !current ||
            (current.over?.region === over?.region &&
              current.over?.before === over?.before &&
              current.over?.group === over?.group)
          )
            return current;
          return { ...current, over };
        });
      },
      drop: (x: number, y: number, target: Element | null) => {
        const hit = aim(target, x, y);
        // The slot on screen, while the pointer is still in its area (the
        // placeholder moved the rows around it).
        const shown = displayedDrop.current;
        const over =
          hit && shown?.region === hit.region && shown.group === hit.group
            ? shown
            : hit;
        setDrag(null);
        if (!over) return false;
        if (!incoming.update) {
          setReserved({ over, size: incoming.size, kind, height });
          return "detail" as const;
        }
        controls.change((draft) => placeIncoming(draft, incoming, over));
        const region = over.region;
        const group = groups.find(
          ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
        );
        if (group && isIssueLayoutTab(region)) selectTab(group.id, region);
        return true;
      },
      cancel: () => setDrag(null),
    };
  }

  // The panel reaches the page through the controls they share.
  useEffect(() => {
    if (!editing) return;
    const host = controls.dropHost;
    const own = {
      start: startIncoming,
      takeReserved: (incoming: IncomingIssueWidget) => {
        if (!reserved) return undefined;
        const { over } = reserved;
        setReserved(null);
        return (draft: IssueLayout) => placeIncoming(draft, incoming, over);
      },
      release: () => setReserved(null),
    };
    host.current = own;
    return () => {
      if (host.current === own) host.current = null;
    };
  });

  function startTabDrag(
    event: PointerEvent<HTMLElement>,
    source: IssueLayoutTab,
  ) {
    if (
      !editing ||
      event.button !== 0 ||
      !event.isPrimary ||
      controls.pending ||
      drag ||
      tabDrag
    )
      return;
    const row = event.currentTarget.closest("nav");
    if (!row) return;
    const siblings =
      groups.find(({ tabs }) => tabs.includes(source))?.tabs ?? [];
    const first = layout.fields.find((field) => field.region === source);
    const { width, height: tabHeight } =
      event.currentTarget.getBoundingClientRect();
    const height =
      root.current
        ?.querySelector<HTMLElement>(
          `[data-layout-list][data-layout-region="${source}"]`,
        )
        ?.getBoundingClientRect().height || tabHeight;
    const dimensions = {
      source,
      width,
      height,
      frameHeight: expandedFrameHeight(),
    };
    const initial = { before: siblings[siblings.indexOf(source) + 1] };
    function findSlot(x: number, target: Element | null) {
      if (!row?.contains(target)) return;
      return { before: tabAt(row, x, source) };
    }
    function findOutside(x: number, y: number, target: Element | null) {
      if (!first) return;
      const hit = targetAt(
        target,
        x,
        y,
        first.field,
        undefined,
        fields.filter((entry) => entry.region === source).map((e) => e.field),
      );
      return hit && (hit.region === "main" || hit.region === "sidebar")
        ? hit
        : undefined;
    }
    /** Another group's bar under the pointer, and the slot there. */
    function findOther(x: number, y: number) {
      for (const bar of root.current?.querySelectorAll<HTMLElement>(
        `[data-layout-tab-group] > nav.${styles.commentsTabs}`,
      ) ?? []) {
        if (bar === row) continue;
        const rect = bar.getBoundingClientRect();
        if (
          x < rect.left ||
          x > rect.right ||
          y < rect.top - TAB_DROP_MARGIN ||
          y > rect.bottom + TAB_DROP_MARGIN
        )
          continue;
        const id = bar.parentElement?.dataset.layoutTabGroup;
        const group = groups.find((entry) => entry.id === id);
        if (group) return { groupId: group.id, before: tabAt(bar, x, source) };
      }
    }
    const end = () => {
      cleanupDrag.current = null;
      setTabDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source: event.currentTarget,
      ghostClass: styles.issueLayoutTabGhost,
      onStart: () => setTabDrag({ ...dimensions, over: initial }),
      onMove: (x, y, target) => {
        const other = findOther(x, y);
        const outside = other ? undefined : findOutside(x, y, target);
        const over =
          other || outside ? undefined : (findSlot(x, target) ?? initial);
        setTabDrag((current) =>
          current?.over?.before === over?.before &&
          !current?.over === !over &&
          current?.other?.groupId === other?.groupId &&
          current?.other?.before === other?.before &&
          current?.outside?.region === outside?.region &&
          current?.outside?.before === outside?.before
            ? current
            : { ...dimensions, over, outside, other },
        );
      },
      onDrop: (x, y, target) => {
        const displayed = displayedTabDrop.current;
        const found = findOther(x, y);
        if (found) {
          // The shown slot, if it is still that bar: inserting it moved the
          // tabs under the pointer.
          const { groupId, before } =
            displayed?.other?.groupId === found.groupId
              ? displayed.other
              : found;
          end();
          controls.change((draft) =>
            moveIssueTabToGroup(draft, source, groupId, before),
          );
          selectTab(groupId, source);
          return;
        }
        const slot = row.contains(target)
          ? (displayed?.over ?? findSlot(x, target))
          : undefined;
        const hit = findOutside(x, y, target);
        const outside =
          hit && displayed?.outside?.region === hit.region
            ? displayed.outside
            : hit;
        end();
        if (outside?.region === "main" || outside?.region === "sidebar") {
          const { region, before } = outside;
          controls.change((draft) =>
            moveIssueTabFields(draft, source, region, before),
          );
        } else if (slot) {
          controls.change((draft) =>
            moveIssueLayoutTab(draft, source, slot.before),
          );
        }
      },
      onCancel: end,
    });
  }

  function renderRegion(
    region: IssueLayoutRegion,
    placement: IssueLayoutPlacement,
    selected = true,
    active = true,
    singleTab = false,
    afterTitle?: React.ReactElement | null,
  ) {
    // Preserve an unfinished comment when switching groups. Other fields
    // mount only in the active group so their shortcuts target visible UI.
    const entries = fields.filter(
      (entry) =>
        entry.region === region &&
        (active || entry.field === "comments") &&
        // A widget that shows only with something to show — or only without
        // — stays in sight while arranging.
        (editing ||
          issueWidgetShown(
            entry.config?.show,
            issueFieldPresent(entry.field, issue, data, entry.config),
          )),
    );
    // Tab groups stand in the column they were put in.
    const inline =
      region === "main" || region === "sidebar"
        ? groups.filter(
            (group) =>
              group.id !== "discussion" &&
              issueTabGroupColumn(layout, group.id) === region,
          )
        : [];
    if (
      !entries.length &&
      !inline.length &&
      !drag &&
      !tabDrag &&
      reserved?.over.region !== region
    )
      return null;
    const keepSource =
      drag?.openedTab &&
      drag.over &&
      isIssueLayoutTab(drag.over.region) &&
      !isIssueLayoutTab(drag.origin.region) &&
      drag.origin.region === region;
    const kept = !drag && !tabDrag && editing ? reserved : null;
    const preview =
      tabDrag?.outside ??
      kept?.over ??
      (drag?.over?.tab || drag?.over?.tabHeader || keepSource
        ? drag?.origin
        : drag?.over);
    const over = preview?.region === region ? preview : undefined;
    // Reuse the original field as the spacer when the frozen slot is still
    // at its source, keeping the neighboring drop target in place.
    const showSource =
      !!drag?.grouping &&
      !!over &&
      over.region === drag.origin.region &&
      over.before === drag.origin.before;
    const look = drag?.incoming ?? kept ?? undefined;
    const draggedKind = look
      ? look.kind
      : drag?.groupId
        ? "group"
        : drag?.tabGroupId
          ? "content"
          : drag
            ? issueLayoutFieldKind(drag.field)
            : undefined;
    const draggedEntry = fields.find((entry) => entry.field === drag?.field);
    const draggedSize: IssueWidgetSize = look
      ? look.size
      : drag?.groupId
        ? (layout.propertyGroups?.[drag.groupId]?.size ?? "W")
        : drag?.tabGroupId
          ? (layout.tabLooks?.[drag.tabGroupId]?.size ?? "W")
          : draggedEntry
            ? issueWidgetSize(draggedEntry)
            : "W";
    // `cell`: the slot is a cell inside a horizontal group and takes its
    // line's height, not the dragged widget's.
    const makePlaceholder = (cell: boolean) =>
      over &&
      !showSource && (
        <div
          key="placeholder"
          className={styles.issueLayoutPlaceholder}
          data-layout-placeholder={!(keepSource || drag?.grouping) || undefined}
          data-layout-reserved={(!!kept && !drag) || undefined}
          data-layout-spacer={!!keepSource || undefined}
          data-layout-group-slot={!!drag?.grouping || undefined}
          data-layout-line={steady || undefined}
          data-layout-placeholder-field={drag?.field}
          data-layout-placeholder-kind={draggedKind}
          data-layout-before={over.before}
          data-size={draggedSize}
          style={{
            height:
              cell || steady
                ? undefined
                : (tabDrag?.height ?? drag?.height ?? kept?.height),
          }}
          aria-hidden="true"
        />
      );
    const placeholder = makePlaceholder(false);
    const rows: {
      field: IssueLayoutField | null;
      node: React.ReactElement;
      group?: string;
      /** A tab group's fields: any of them can mark the slot before it. */
      members?: IssueLayoutField[];
    }[] = entries.map((entry, index) => {
      const { field, group, accent, background, title } = entry;
      const grouping = drag?.grouping?.field === field ? drag : undefined;
      const inGroup = !!group && !!layout.propertyGroups?.[group];
      const kind = issueLayoutFieldKind(field);
      const source = showSource && drag?.field === field;
      // The tab bar already names a single-field tab after this field.
      const labeledByTab =
        !singleTab &&
        isIssueLayoutTab(region) &&
        !layout.tabNames?.[region] &&
        issueLayoutTabMessage(region) === issueLayoutFieldMessage(field);
      const size = issueWidgetSize(entry);
      const name = title ?? label(field);
      const colored = !!accent || !!background;
      // In a group the group is the frame: no card of its own, whatever a
      // widget brought along when it joined.
      const cardView = !inGroup && isIssueCardWidget(field, entry.config);
      // A widget without a card of its own gets the plain one around its
      // content — not in a group, which frames it already.
      const plainCard = cardView && !hasOwnIssueCard(field) && !inGroup;
      // A card or banner is its own frame, which takes the widget's
      // background: no frame around it, and no heading unless named.
      const bare = hasOwnIssueCard(field) ? cardView : plainCard;
      // The sub-issue and relation cards carry the name inside.
      const relationCard = bare && !isIssueRowWidget(field);
      // Content inside a tab is framed by the tab already.
      const framed =
        !inGroup &&
        !bare &&
        !isIssueDivider(field) &&
        (colored ||
          (field !== "title" && !(placement === "tab" && kind === "content")));
      const named =
        field !== "title" &&
        !isIssueDivider(field) &&
        (!bare || (!relationCard && !!title)) &&
        !(labeledByTab && !title && placement === "tab");
      // Sub-issues and relationships have a header line with their buttons:
      // it serves as the widget's, so the toggle sits right by the name.
      // Without anything to list or add there is no such line.
      const ownHead =
        named &&
        ((issueBaseField(field) === "subIssues" &&
          (!readOnly || issue.children.length > 0)) ||
          (issueBaseField(field) === "relations" &&
            (!readOnly || issue.relations.length > 0)));
      const headed = named && !ownHead;
      // A standard widget folds away behind its header, as a card does —
      // not a group's row, and not while arranging. Properties keep one
      // fixed height, so they line up as tiles: none of them folds.
      const singleValue = kind === "property";
      const foldable = headed && !inGroup && !singleValue && !editing;
      const collapsed = foldable && folded.has(field);
      const overdue = field === "dueDate" && dueState()?.overdue;
      // Its own colour stands in for the accent, everywhere the accent goes.
      const ownColor =
        entry.config?.valueColor && hasIssueValueColor(field)
          ? valueColor(field)
          : undefined;
      const bgProps = backgroundProps(entry, background);
      const { titleColor, iconColor, textColor } = entry;
      return {
        field,
        node: (
          <div
            key={field}
            className={`${styles.issueLayoutField} ${widgetStyles.accent}`}
            data-layout-field={field}
            data-show={entry.config?.show}
            data-show-label={
              entry.config?.show
                ? t(`issueLayout.show_badge_${entry.config.show}`)
                : undefined
            }
            data-layout-as={
              issueBaseField(field) !== field
                ? issueBaseField(field)
                : undefined
            }
            data-layout-kind={kind}
            data-size={size}
            title={
              !editing && inGroup && layout.propertyGroups?.[group]?.labels
                ? name
                : undefined
            }
            data-accent={accent}
            data-value-color={ownColor ? true : undefined}
            data-bg={bare ? undefined : background}
            data-card-bg={bare ? background : undefined}
            {...bgProps}
            style={
              ownColor
                ? ({
                    ...bgProps.style,
                    "--accent": ownColor,
                    "--bg-accent": ownColor,
                  } as CSSProperties)
                : bgProps.style
            }
            data-title-color={titleColor}
            data-icon-color={iconColor}
            data-text-color={textColor}
            data-overdue={overdue || undefined}
            data-widget-framed={framed || undefined}
            data-widget-headed={headed || undefined}
            data-widget-own-head={ownHead || undefined}
            data-widget-card={plainCard || undefined}
            data-collapsed={collapsed || undefined}
            data-layout-in-tab={
              (!singleTab && isIssueLayoutTab(region)) || undefined
            }
            // In a group, the group's orientation decides the look.
            data-layout-placement={inGroup ? "group" : placement}
            data-layout-tab-labeled={labeledByTab ? field : undefined}
            data-layout-groupable={
              kind === "property"
                ? "property"
                : (region === "main" || region === "sidebar" || singleTab) &&
                    canGroupIssueLayoutField(field)
                  ? "content"
                  : undefined
            }
            data-layout-grouping={
              grouping && (grouping.grouping?.ready ? "ready" : "waiting")
            }
            data-layout-group-source={source || undefined}
            inert={source || undefined}
            data-layout-dragging={
              drag?.field === field ||
              (!steady && tabDrag?.outside && region === tabDrag.source) ||
              undefined
            }
            onPointerDown={(event) => startFieldDrag(event, field)}
          >
            {grouping && (
              <div
                className={styles.issueLayoutGroupPreview}
                aria-hidden="true"
                inert
                style={{ animationDuration: `${GROUP_HOVER_DELAY}ms` }}
              >
                {grouping.grouping?.ready && kind === "property" && (
                  <div className={styles.issuePropertyGroupPreview}>
                    <span>{label(field)}</span>
                    <span className={styles.issueLayoutGroupIncomingTab}>
                      {label(grouping.field)}
                    </span>
                  </div>
                )}
                {grouping.grouping?.ready && kind === "content" && (
                  <Tabs
                    indicator="top"
                    label={label(field)}
                    className={styles.issueLayoutGroupTabs}
                  >
                    <Tab active>{label(field)}</Tab>
                    <Tab className={styles.issueLayoutGroupIncomingTab}>
                      {label(grouping.field)}
                    </Tab>
                  </Tabs>
                )}
              </div>
            )}
            {headed && (
              <header
                className={styles.issueWidgetHead}
                data-foldable={foldable || undefined}
                // The chevron is the control; the rest of the line is a
                // larger target for the same.
                onClickCapture={
                  foldable ? () => toggleFolded(field) : undefined
                }
              >
                <Icon icon={issueFieldIcon(field)} width={13} />
                <span>{name}</span>
                {foldable && (
                  <button
                    type="button"
                    // The sub-issues' own header has the same one.
                    className={styles.relationsToggle}
                    data-widget-toggle
                    aria-expanded={!collapsed}
                    aria-label={t(
                      collapsed
                        ? "issueWidgets.cardExpand"
                        : "issueWidgets.cardCollapse",
                    )}
                    title={t(
                      collapsed
                        ? "issueWidgets.cardExpand"
                        : "issueWidgets.cardCollapse",
                    )}
                  >
                    <Icon
                      icon="lucide:chevron-down"
                      width={13}
                      aria-hidden="true"
                    />
                  </button>
                )}
                {overdue && (
                  <span
                    className={styles.issueWidgetOverdue}
                    suppressHydrationWarning
                  >
                    {t("issueLayout.overdue")}
                  </span>
                )}
              </header>
            )}
            {/* Always wrapped, so entering edit mode never remounts a field
                and a half-written comment survives it. */}
            <div
              className={styles.issueWidgetBody}
              inert={editing || undefined}
            >
              <ShortcutsPausedContext.Provider value={editing}>
                {(() => {
                  const content = (
                    <>
                      {renderField(
                        field,
                        active &&
                          selected &&
                          (!tabDrag?.outside || region !== tabDrag.source),
                        ownHead || relationCard ? name : undefined,
                        !singleTab && isIssueLayoutTab(region),
                      )}
                      {renderExtra(field)}
                    </>
                  );
                  // A single value: tile, name and value on one line.
                  if (plainCard && isIssueSingleValueField(field)) {
                    // The whole value on hover, in case two lines cut it.
                    const whole = valueName(field);
                    return (
                      <section
                        className={`${styles.relationCard} ${styles.propertyCard}`}
                        data-tone="property"
                        data-property-card
                        title={whole ? `${name}: ${whole}` : undefined}
                      >
                        {entry.config?.heroIcon && hasIssueValueIcon(field) ? (
                          <span
                            className={styles.relationCardTile}
                            data-value-hero={field}
                            aria-hidden="true"
                          >
                            {valueHero(field)}
                          </span>
                        ) : (
                          <span
                            className={styles.relationCardTile}
                            aria-hidden="true"
                          >
                            <Icon icon={issueFieldIcon(field)} width={24} />
                          </span>
                        )}
                        <div className={styles.propertyCardBody}>
                          <span className={styles.propertyCardName}>
                            {name}
                            {overdue && (
                              <span
                                className={styles.issueWidgetOverdue}
                                suppressHydrationWarning
                              >
                                {t("issueLayout.overdue")}
                              </span>
                            )}
                          </span>
                          <div className={styles.propertyCardValue}>
                            {content}
                          </div>
                        </div>
                      </section>
                    );
                  }
                  return plainCard ? (
                    <RelationCard
                      tone="widget"
                      icon={issueFieldIcon(field)}
                      title={name}
                    >
                      <div className={styles.widgetCardBody}>{content}</div>
                    </RelationCard>
                  ) : (
                    content
                  );
                })()}
              </ShortcutsPausedContext.Provider>
            </div>
            {editing && (
              <>
                {/* The whole widget drags and, on a click, opens its
                    settings; the two controls sit above that layer. */}
                <button
                  type="button"
                  className={styles.issueWidgetCover}
                  data-layout-cover
                  aria-label={t("issueLayout.settingsFor", { name })}
                  aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
                  onClick={() => {
                    side.swap();
                    openFieldSettings(field);
                  }}
                  onKeyDown={(event) => {
                    if (controls.pending) return;
                    const direction = (
                      {
                        ArrowUp: -1,
                        ArrowDown: 1,
                        ArrowLeft: -1,
                        ArrowRight: 1,
                      } as const
                    )[event.key];
                    if (!direction) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (
                      event.key === "ArrowLeft" ||
                      event.key === "ArrowRight"
                    ) {
                      const areas = isIssueDivider(field)
                        ? regions.slice(0, 2)
                        : regions;
                      const next = areas[areas.indexOf(region) + direction];
                      if (!next) return;
                      refocus.current = field;
                      move(field, next);
                      const group = groups.find(
                        ({ tabs }) =>
                          isIssueLayoutTab(next) && tabs.includes(next),
                      );
                      if (group && isIssueLayoutTab(next))
                        selectTab(group.id, next);
                      return;
                    }
                    refocus.current = field;
                    step(field, direction);
                  }}
                />
                {!isProtectedIssueLayoutField(field) && (
                  <Button
                    variant="elevated"
                    size="sm"
                    disabled={controls.pending}
                    className={styles.issueLayoutRemove}
                    icon={<Icon icon="lucide:x" width={14} />}
                    title={t("issueLayout.remove", { field: name })}
                    aria-label={t("issueLayout.remove", { field: name })}
                    onClick={() => removeField(field)}
                  />
                )}
                {!inGroup && issueWidgetSizes(field).length > 1 && (
                  <fieldset
                    className={styles.issueWidgetSizes}
                    aria-label={t("issueLayout.size")}
                  >
                    <SegmentedControl
                      variant="surface"
                      value={size}
                      onChange={(next) =>
                        controls.change((draft) =>
                          updateIssueWidget(draft, field, {
                            size: next as IssueWidgetSize,
                          }),
                        )
                      }
                      items={sizeItems(issueWidgetSizes(field))}
                    />
                  </fieldset>
                )}
              </>
            )}
          </div>
        ),
      };
    });
    // Members of a property group render together as one card, at the place
    // of the first member.
    const memberRows = new Map<string, typeof rows>();
    const collapsed: typeof rows = [];
    rows.forEach((row, index) => {
      const group = entries[index]?.group;
      if (!group || !layout.propertyGroups?.[group]) {
        collapsed.push(row);
        return;
      }
      const list = memberRows.get(group);
      if (list) list.push(row);
      else {
        memberRows.set(group, [row]);
        collapsed.push({ field: row.field, node: row.node, group });
      }
    });
    rows.splice(
      0,
      rows.length,
      ...collapsed.map((row) =>
        row.group
          ? {
              field: row.field,
              node:
                renderPropertyGroup(
                  row.group,
                  region,
                  placement,
                  memberRows.get(row.group) ?? [],
                  over?.group === row.group ? over : undefined,
                  makePlaceholder(
                    layout.propertyGroups?.[row.group]?.orientation ===
                      "horizontal",
                  ),
                ) ?? row.node,
            }
          : row,
      ),
    );
    for (const group of inline) {
      const anchor = fields.find(
        ({ region }) => isIssueLayoutTab(region) && group.tabs.includes(region),
      );
      const node = anchor && renderTabGroup(group, anchor.field);
      if (anchor && node)
        rows.push({
          field: anchor.field,
          node,
          members: fields
            .filter(
              ({ region }) =>
                isIssueLayoutTab(region) && group.tabs.includes(region),
            )
            .map(({ field }) => field),
        });
    }
    if (inline.length) {
      const order = fields.map(({ field }) => field);
      rows.sort(
        (a, b) =>
          order.indexOf(a.field ?? "title") - order.indexOf(b.field ?? "title"),
      );
    }
    if (afterTitle) {
      const title = rows.findIndex(({ field }) => field === "title");
      // No field of its own, so no drop slot opens in front of it twice.
      rows.splice(title + 1, 0, { field: null, node: afterTitle });
    }
    return (
      <div
        key={`region:${region}`}
        className={styles.issueLayoutRegion}
        data-layout-region={region}
        data-layout-placement={placement}
        data-layout-list
      >
        {rows.flatMap(({ field, node, members }) =>
          !over?.group &&
          (field === over?.before ||
            (over?.before && members?.includes(over.before)))
            ? [placeholder, node]
            : [node],
        )}
        {over && !over.before && !over.group && placeholder}
        {(drag || tabDrag) && (
          <div className={styles.issueLayoutDropZone} aria-hidden="true" />
        )}
      </div>
    );
  }

  // The group whose attributes stay under the header once it has scrolled
  // away: the first one that asks, and that has something to show there.
  const PINNABLE = ["type", "status", "priority", "assignee"] as const;
  const pinnedGroup = (() => {
    if (!stacked || editing) return undefined;
    for (const [id, config] of Object.entries(layout.propertyGroups ?? {})) {
      if (!config.pin) continue;
      const only = new Set(
        fields
          .filter((entry) => entry.group === id)
          .map(({ field }) => field)
          .filter(
            (field) =>
              PINNABLE.some((key) => key === field) &&
              visibleFields.has(field as DetailFieldKey),
          ),
      ) as ReadonlySet<DetailFieldKey>;
      if (only.size) return { id, only };
    }
    return undefined;
  })();

  function renderPropertyGroup(
    id: string,
    region: IssueLayoutRegion,
    placement: IssueLayoutPlacement,
    members: { field: IssueLayoutField | null; node: React.ReactElement }[],
    over: LayoutDrop | undefined,
    placeholder: React.ReactNode,
  ) {
    const config = layout.propertyGroups?.[id];
    const anchor = members[0]?.field;
    if (!config || !anchor) return null;
    const title = config.title;
    const horizontal = config.orientation === "horizontal";
    const name = title ?? t("issueLayout.propertyGroup");
    // Without a side column the head can fold the group away.
    const foldable = stacked && !editing && !!config.fold;
    const closed = foldable && (groupFolds[id] ?? config.fold === "closed");
    const inside = over && members.some(({ field }) => field === over.before);
    return (
      <div
        key={`group:${id}`}
        className={`${styles.issuePropertyGroup} ${widgetStyles.accent}`}
        data-size={config.size ?? "W"}
        data-accent={config.accent}
        data-bg={config.background}
        {...backgroundProps(config, config.background)}
        data-title-color={config.titleColor}
        data-icon-color={config.iconColor}
        data-text-color={config.textColor}
        ref={id === pinnedGroup?.id ? setPinTarget : undefined}
        data-layout-property-group={id}
        data-collapsed={closed || undefined}
        data-layout-property-group-anchor={anchor}
        data-layout-placement={placement}
        data-view={config.view}
        data-orientation={config.orientation}
        data-density={
          config.orientation === "vertical" ? config.density : undefined
        }
        data-columns={horizontal ? config.columns : undefined}
        data-labels={config.labels}
        data-dividers={config.dividers}
        data-layout-dragging={drag?.groupId === id || undefined}
        onPointerDown={(event) => startFieldDrag(event, anchor, id)}
        {...groupSurface(() => {
          side.swap();
          openGroupSettings(id);
        })}
      >
        {/* While arranging, the group gets a line of its own above its
            members: the name drags it and opens its settings. */}
        {editing && (
          <header className={styles.issuePropertyGroupBar}>
            <button
              type="button"
              className={styles.issuePropertyGroupHandle}
              data-layout-cover
              title={t("issueLayout.groupSettings")}
              aria-label={t("issueLayout.groupSettings")}
              onClick={() => {
                side.swap();
                openGroupSettings(id);
              }}
            >
              {config.icon && (
                <Icon
                  icon={config.icon}
                  width={15}
                  className={styles.issuePropertyGroupIcon}
                  aria-hidden="true"
                />
              )}
              <span className={styles.issuePropertyGroupName}>{name}</span>
            </button>
            <Button
              variant="elevated"
              size="sm"
              disabled={controls.pending}
              className={styles.issueLayoutRemove}
              icon={<Icon icon="lucide:ungroup" width={14} />}
              aria-label={t("issueLayout.ungroup")}
              title={t("issueLayout.ungroup")}
              onClick={() =>
                controls.change((draft) => ungroupIssueProperties(draft, id))
              }
            />
          </header>
        )}
        {/* The card heads itself with what was given and nothing else: no
            title and no icon, no head. While arranging, the line above the
            group names it already. */}
        {foldable && (
          <button
            type="button"
            className={styles.issuePropertyGroupFold}
            aria-expanded={!closed}
            onClick={() =>
              setGroupFolds((current) => ({ ...current, [id]: !closed }))
            }
          >
            {config.icon && (
              <Icon
                icon={config.icon}
                width={15}
                className={styles.issuePropertyGroupIcon}
                aria-hidden="true"
              />
            )}
            <span className={styles.issuePropertyGroupTitle}>
              {title ?? t("issues.detailProperties")}
            </span>
            <Icon
              icon="lucide:chevron-down"
              width={16}
              className={styles.issuePropertyGroupChevron}
              aria-hidden="true"
            />
          </button>
        )}
        {!foldable &&
          config.view === "card" &&
          !editing &&
          (title || config.icon) && (
            <header className={styles.propertyCardHead}>
              {config.icon && (
                <span className={styles.relationCardTile} aria-hidden="true">
                  <Icon icon={config.icon} width={16} />
                </span>
              )}
              {title && <h3>{title}</h3>}
            </header>
          )}
        {!foldable &&
          config.view !== "card" &&
          !editing &&
          (title || config.icon) && (
            <header className={styles.issuePropertyGroupHead}>
              {config.icon && (
                <Icon
                  icon={config.icon}
                  width={15}
                  className={styles.issuePropertyGroupIcon}
                  aria-hidden="true"
                />
              )}
              {title && (
                <h4 className={styles.issuePropertyGroupTitle}>{title}</h4>
              )}
            </header>
          )}
        <div
          className={styles.issuePropertyGroupList}
          hidden={closed || undefined}
          data-layout-property-group-list={id}
          data-layout-group-region={region}
        >
          {members.flatMap(({ field, node }) =>
            over && field === over.before ? [placeholder, node] : [node],
          )}
          {over && !inside && placeholder}
        </div>
      </div>
    );
  }

  /** What a tab's badge says; nothing to count, no badge. */
  function tabCounts(group: TabGroup) {
    const done = issue.children.filter((child) => closed(child.status)).length;
    const counts: Partial<Record<IssueLayoutField, string | false>> = {
      comments: issue.comments.length > 0 && String(issue.comments.length),
      subIssues:
        issue.children.length > 0 && `${done}/${issue.children.length}`,
      relations: issue.relations.length > 0 && String(issue.relations.length),
    };
    return Object.fromEntries(
      group.tabs.flatMap((tab) => {
        const text = fields
          .filter((entry) => entry.region === tab)
          .map((entry) => counts[entry.field])
          .find(Boolean);
        return text ? [[tab, text]] : [];
      }),
    );
  }

  function renderTabGroup(group: TabGroup, anchor?: IssueLayoutField) {
    const tab = selectedTab(group);
    if (!tab) return null;
    const shownTab =
      drag?.openedTab && group.tabs.includes(drag.openedTab)
        ? drag.openedTab
        : tab;
    const hasBar = group.tabs.length > 1;
    // A single tab shows no bar, so there is nothing to style.
    const look = hasBar ? layout.tabLooks?.[group.id] : undefined;
    return (
      <section
        key={group.id}
        className={
          hasBar
            ? `${styles.comments} ${styles.issueTabGroup} ${widgetStyles.accent}`
            : undefined
        }
        data-size={
          group.id === "discussion" ? undefined : (look?.size ?? undefined)
        }
        data-accent={look?.accent}
        data-bg={look?.background}
        {...backgroundProps(look, look?.background)}
        data-title-color={look?.titleColor}
        data-tab-style={look?.style}
        data-tab-stretch={look?.stretch}
        data-layout-tab-group={group.id}
        data-layout-group-anchor={anchor}
        data-layout-region={shownTab}
        data-layout-dragging={
          (drag?.tabGroupId && drag.tabGroupId === group.id) || undefined
        }
        // The bar and the edge move the whole group; a tab moves itself,
        // a widget in it itself (both stop the press on their own).
        onPointerDown={(event) => {
          const id = group.id;
          if (hasBar && anchor && id !== "discussion")
            startFieldDrag(event, anchor, undefined, id);
        }}
        // A single tab has no bar, and with it no settings of its own.
        {...(hasBar
          ? groupSurface(() => {
              side.swap();
              openTabSettings(group);
            })
          : undefined)}
      >
        {/* The bar clicks like a widget: this layer lies under the tabs, which
            keep selecting and dragging. Gone during a drag, so the empty
            bar stays a drop target. */}
        {hasBar && editing && !drag && !tabDrag && (
          <button
            type="button"
            className={styles.issueTabGroupCover}
            // Like a widget's cover: it drags, and a click opens settings.
            data-layout-cover
            title={t("issueLayout.tabGroupSettings")}
            aria-label={t("issueLayout.tabGroupSettings")}
            disabled={controls.pending}
            onClick={() => {
              side.swap();
              openTabSettings(group);
            }}
          />
        )}
        {hasBar && editing && !drag && !tabDrag && (
          <Button
            variant="elevated"
            size="sm"
            disabled={controls.pending}
            className={styles.issueLayoutRemove}
            icon={<Icon icon="lucide:ungroup" width={14} />}
            aria-label={t("issueLayout.ungroupTabs")}
            title={t("issueLayout.ungroupTabs")}
            onClick={() =>
              controls.change((draft) =>
                dissolveIssueTabGroup(draft, group.id as IssueLayoutTab),
              )
            }
          />
        )}
        {hasBar && (
          <IssueDiscussionTabs
            tab={shownTab}
            tabs={group.tabs}
            openingTab={drag?.openingTab}
            openingDelay={TAB_HOVER_DELAY}
            reorder={{
              source:
                tabDrag?.over || tabDrag?.other ? tabDrag.source : undefined,
              slot:
                tabDrag?.over && group.tabs.includes(tabDrag.source)
                  ? { ...tabDrag.over, width: tabDrag.width }
                  : undefined,
              onPointerDown: startTabDrag,
              onStep: (id, direction) => {
                if (!editing) return;
                const index = group.tabs.indexOf(id);
                if (group.tabs[index + direction]) {
                  controls.change((draft) =>
                    moveIssueLayoutTab(
                      draft,
                      id,
                      group.tabs[index + (direction < 0 ? -1 : 2)],
                    ),
                  );
                }
              },
            }}
            insertFieldTab={
              drag?.over?.tab &&
              (drag.over.groupId ?? "discussion") === group.id
                ? { before: drag.over.tabBefore }
                : tabDrag?.other?.groupId === group.id
                  ? { before: tabDrag.other.before }
                  : undefined
            }
            onSelect={(tab) => selectTab(group.id, tab)}
            names={layout.tabNames}
            iconOverrides={layout.tabIcons}
            icons={issueTabGroupShowsIcons(look, group.tabs)}
            segmented={look?.style === "segmented"}
            counts={tabCounts(group)}
            onRename={
              !editing || controls.pending || drag || tabDrag
                ? undefined
                : (id, name) =>
                    controls.change((draft) =>
                      renameIssueLayoutTab(draft, id, name),
                    )
            }
          />
        )}
        {group.tabs.map((region) => (
          <div key={region} hidden={region !== shownTab}>
            {renderRegion(
              region,
              hasBar ? "tab" : "main",
              region === tab,
              region === shownTab,
              !hasBar,
            )}
          </div>
        ))}
      </section>
    );
  }

  const sidebar = renderRegion("sidebar", stacked ? "main" : "sidebar");
  const discussion = groups.find(({ id }) => id === "discussion");
  const titleInMain = fields.some(
    ({ field, region }) => field === "title" && region === "main",
  );
  // Without a sidebar column, its fields (mostly properties) follow the
  // title, where status and assignee stay in view without scrolling.
  const main = (
    <>
      {stacked && !titleInMain && sidebar}
      {renderRegion(
        "main",
        "main",
        true,
        true,
        false,
        stacked && titleInMain ? sidebar : undefined,
      )}
      {discussion && renderTabGroup(discussion)}
    </>
  );

  return stacked ? (
    <div
      ref={root}
      className={styles.stack}
      data-editing={editing || undefined}
      {...hold}
    >
      {pinnedGroup && (
        <div
          className={styles.pinnedProps}
          data-shown={pinned || undefined}
          inert={!pinned}
        >
          <IssueProperties
            issue={issue}
            data={data}
            layout="column"
            visibleFields={visibleFields}
            onPatch={onPatch}
            only={pinnedGroup.only}
            compact
          />
        </div>
      )}
      <div ref={setScroller} className={styles.body}>
        {main}
      </div>
    </div>
  ) : (
    <div
      ref={root}
      className={styles.split}
      data-editing={editing || undefined}
      {...hold}
      style={{ height: tabDrag?.frameHeight ?? drag?.frameHeight }}
    >
      <div className={styles.main}>{main}</div>
      {sidebar && (
        <IssueSidebar
          issue={issue}
          data={data}
          defaultWidth={sidebarWidth}
          onPatch={onPatch}
        >
          {sidebar}
        </IssueSidebar>
      )}
    </div>
  );
}
