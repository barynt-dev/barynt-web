"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  type PanelDrag,
  WidgetPanel,
} from "@/components/ui/layout/WidgetPanel/WidgetPanel";
import {
  type IssueLayout,
  type IssueLayoutField,
  issueLayoutFieldKind,
} from "@/features/issues/issue-layout";
import { defaultIssueRowView } from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import type { IssueDetail } from "@/types";
import type { IncomingIssueWidget } from "../../issueWidgetDrop";
import {
  IssueWidgetDetail,
  issueWidgetAdding,
  issueWidgetStartBackground,
} from "./IssueWidgetDetail";
import { IssueWidgetPreview } from "./IssueWidgetPreview";
import { GROUPS, issueWidgetEntries } from "./issueWidgetEntries";
import styles from "./issueWidgetPanel.module.scss";
import { sampleIssue } from "./sampleIssue";

interface Props {
  open: boolean;
  onClose: () => void;
  layout: IssueLayout;
  /** The stored one: a hidden field returns to its place and look there. */
  saved?: IssueLayout;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  data: IssueComposerData;
  /** Applies a change; `added` is the widget to bring into view, and
   *  `incoming` all of it (for a slot kept by a drop). */
  onAdd: (
    update: (draft: IssueLayout) => IssueLayout,
    added: IssueLayoutField,
    incoming?: IncomingIssueWidget,
  ) => void;
  /** A detail was left: a slot kept for it goes. */
  onLeaveDetail?: () => void;
  /** Takes the last change back (offered after adding on a phone). */
  undo?: { label: string; run: () => void };
  /** A widget pulled out onto the issue: the issue's side of it. */
  onDragOut?: (incoming: IncomingIssueWidget) => PanelDrag | null;
}

/**
 * "Add widget" in the issue editor: the same panel as on the dashboard,
 * with this layout's offers — structure, insights, own contents, and the
 * fields that were hidden. A card leads to the widget in detail.
 */
export function IssueWidgetPanel({
  open,
  onClose,
  layout,
  saved,
  visibleFields,
  issue,
  data,
  onAdd,
  undo,
  onDragOut,
  onLeaveDetail,
}: Props) {
  const t = useTranslations();
  const [sample] = useState(() =>
    sampleIssue(
      issue,
      data,
      ([0, 1, 2, 3, 4, 5] as const).map((i) => t(`widgets.sampleTitle_${i}`)),
    ),
  );
  const entries = issueWidgetEntries(layout, visibleFields, t);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  return (
    <WidgetPanel
      open={open}
      onClose={onClose}
      title={t("issueLayout.restore")}
      groups={GROUPS.map((id) => ({
        id,
        label: t(`issueWidgets.group_${id}`),
      }))}
      items={entries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        hint: entry.hint,
        group: entry.group,
        disabled: entry.taken,
        icon: entry.icon,
        // How often it is in the layout already.
        note: entry.count ? `${entry.count}×` : undefined,
      }))}
      renderThumb={(item) => {
        const entry = byId.get(item.id);
        const field = entry?.field;
        if (!entry || !field)
          return (
            <span className={styles.tile}>
              <Icon icon={entry?.icon ?? "lucide:plus"} width={26} />
            </span>
          );
        const view = defaultIssueRowView(field);
        return (
          <span
            className={styles.frame}
            data-size={entry.initialSize}
            data-narrow={
              issueLayoutFieldKind(field) === "property" || undefined
            }
            inert
          >
            <IssueWidgetPreview
              issue={issue}
              sample={sample}
              data={data}
              field={field}
              size={entry.initialSize}
              view={view}
              warn="both"
              listStyle="modern"
              background={
                { card: "gradient", banner: "tint", list: "none" }[view] as
                  | "gradient"
                  | "tint"
                  | "none"
              }
            />
          </span>
        );
      }}
      dragOut={(item) => {
        // A card comes as it is. A group or tab group keeps its place on
        // the page while its members are picked in the detail.
        const entry = byId.get(item.id);
        if (!onDragOut || !entry || entry.taken) return;
        const { composed } = entry;
        if (composed)
          return () =>
            onDragOut({
              field: "incoming" as IssueLayoutField,
              composed,
              size: entry.initialSize,
            });
        const field = entry.field;
        if (!field) return;
        return () =>
          onDragOut({
            field,
            size: entry.initialSize,
            update: issueWidgetAdding(field, saved, {
              size: entry.initialSize,
              background: issueWidgetStartBackground(field),
            }),
          });
      }}
      renderDetail={(item, api) => {
        const entry = byId.get(item.id);
        if (!entry) return null;
        return (
          <IssueWidgetDetail
            key={entry.id}
            entry={entry}
            layout={layout}
            saved={saved}
            visibleFields={visibleFields}
            issue={issue}
            sample={sample}
            data={data}
            onAdd={onAdd}
            onDone={api.added}
            back={api.back}
            drag={api.drag}
            onDragOut={onDragOut}
          />
        );
      }}
      labels={{
        search: t("widgets.searchWidgets"),
        all: t("widgets.panelAll"),
        done: t("widgets.panelDone"),
        close: t("widgets.panelClose"),
        back: t("widgets.panelBack"),
        empty: t("widgets.panelEmpty"),
        added: (count) => t("widgets.panelAdded", { count }),
        open: (name) => t("widgets.panelOpen", { name }),
        resize: t("widgets.panelResize"),
        addedOne: (name) => t("widgets.panelAddedOne", { name }),
      }}
      undo={undo}
      onDetailLeave={onLeaveDetail}
    />
  );
}
