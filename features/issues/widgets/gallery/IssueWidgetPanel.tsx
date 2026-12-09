"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { IssueComposerData } from "@/features/issues/types";
import {
  type IssueLayout,
  type IssueLayoutField,
  issueLayoutFieldKind,
} from "@/features/issues/widgets/model/issue-layout";
import { defaultIssueRowView } from "@/features/issues/widgets/model/issue-widgets";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import {
  type PanelDrag,
  type PanelItem,
  WidgetPanel,
} from "@/features/widgets/gallery/WidgetPanel";
import type { IssueDetail } from "@/types";
import type { IncomingIssueWidget } from "../edit/issueWidgetDrop";
import { IssueWidgetDetail, issueWidgetAdding } from "./IssueWidgetDetail";
import { IssueWidgetPreview } from "./IssueWidgetPreview";
import { GROUPS, issueWidgetEntries } from "./issueWidgetEntries";
import styles from "./issueWidgetPanel.module.scss";
import { sampleIssue } from "./sampleIssue";

/** The card that makes a custom field instead of adding a widget. */
const CREATE_CUSTOM_FIELD = "createCustomField";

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
  /** Switching a field the project has off back on; unset without the
   *  right to. */
  switchFieldOn?: (field: DetailFieldKey) => Promise<boolean>;
  /** Opens the window for a new custom field; unset without the right. */
  createCustomField?: () => void;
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
  switchFieldOn,
  createCustomField,
}: Props) {
  const t = useTranslations();
  const [sample] = useState(() =>
    sampleIssue(
      issue,
      data,
      ([0, 1, 2, 3, 4, 5] as const).map((i) => t(`widgets.sampleTitle_${i}`)),
    ),
  );
  const entries = issueWidgetEntries(
    layout,
    visibleFields,
    t,
    data.customFields,
  );
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  return (
    <WidgetPanel
      open={open}
      onClose={onClose}
      title={t("issueLayout.restore")}
      className={styles.panel}
      groups={GROUPS.map((id) => ({
        id,
        label: t(`issueWidgets.group_${id}`),
      }))}
      items={entries
        .map(
          (entry): PanelItem => ({
            id: entry.id,
            name: entry.name,
            hint: entry.hint,
            group: entry.group,
            disabled: entry.taken,
            // Off in the project: there, greyed, to be switched on.
            muted: !!entry.off,
            icon: entry.icon,
            // How often it is in the layout already.
            note: entry.off
              ? t("issueWidgets.offNote")
              : entry.count
                ? `${entry.count}×`
                : undefined,
          }),
        )
        .concat(
          // A field of one's own, defined right here; it joins the page.
          createCustomField
            ? [
                {
                  id: CREATE_CUSTOM_FIELD,
                  name: t("issueWidgets.createCustomField"),
                  hint: t("issueWidgets.hint_createCustomField"),
                  group: "properties",
                  icon: "lucide:circle-plus",
                  action: createCustomField,
                },
              ]
            : [],
        )}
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
            data-gallery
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
                saved?.fields.find((entry) => entry.field === field)?.background
              }
            />
          </span>
        );
      }}
      dragOut={(item) => {
        // A card comes as it is. A group or tab group keeps its place on
        // the page while its members are picked in the detail.
        const entry = byId.get(item.id);
        // A field the project has off is switched on in its detail first.
        if (!onDragOut || !entry || entry.taken || entry.off) return;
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
            switchFieldOn={switchFieldOn}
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
