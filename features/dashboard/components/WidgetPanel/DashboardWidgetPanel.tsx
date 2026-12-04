"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import {
  PanelChoices,
  PanelDesc,
  PanelDetail,
  type PanelDetailApi,
  type PanelDrag,
  type PanelItem,
  PanelSection,
  WidgetPanel,
} from "@/components/ui/layout/WidgetPanel/WidgetPanel";
import { deleteCustomWidget } from "@/features/dashboard/actions";
import type { WidgetData, WidgetDataMap } from "@/features/dashboard/types";
import {
  type CustomWidgetEntry,
  newWidget,
  offeredOn,
  WIDGET_TYPES,
  WIDGETS,
  type Widget as WidgetModel,
  type WidgetSize,
  type WidgetType,
} from "@/features/dashboard/widgets";
import type { FilterLabelLookups } from "@/features/issues/components/Topbar/filterLabels";
import type { BucketUnit } from "@/lib/buckets";
import { randomId } from "@/lib/utils/id";
import { Widget } from "../Widget/Widget";
import { WidgetForm } from "../WidgetForm/WidgetForm";
import { type SampleWords, sampleData } from "../WidgetGallery/sampleData";
import { CustomWidgetBuilder } from "./CustomWidgetBuilder";
import styles from "./dashboardWidgetPanel.module.scss";

const GROUPS = ["numbers", "charts", "lists", "team", "other"] as const;
const NEW_CUSTOM = "new:custom";

interface Props {
  open: boolean;
  onClose: () => void;
  unit: BucketUnit;
  issueBase: string;
  workspaceSlug: string;
  kind: "project" | "workspace" | "view";
  workspaceId: string;
  customWidgets: CustomWidgetEntry[];
  /** Replaces the list of custom widgets (after a save or a delete). */
  onCustoms: (
    update: (list: CustomWidgetEntry[]) => CustomWidgetEntry[],
  ) => void;
  /** Real numbers for a custom widget's builder. */
  load: (widgets: WidgetModel[]) => Promise<WidgetDataMap | null>;
  lookups: FilterLabelLookups;
  area: "project" | "my";
  onAdd: (widget: WidgetModel) => void;
  /** Takes the last change back (offered after adding on a phone). */
  undo?: { label: string; run: () => void };
  /** A widget pulled out onto the dashboard: the dashboard's side of it. */
  onDragOut?: (widget: WidgetModel) => PanelDrag | null;
}

/**
 * "Add widget" on the dashboard: a card per kind of widget with its preview;
 * a click leads to its detail — the sizes, and for a custom widget its
 * editing — in the same panel.
 */
export function DashboardWidgetPanel({
  open,
  onClose,
  unit,
  issueBase,
  workspaceSlug,
  kind,
  workspaceId,
  customWidgets,
  onCustoms,
  load,
  lookups,
  area,
  onAdd,
  undo,
  onDragOut,
}: Props) {
  const t = useTranslations("widgets");

  const words: SampleWords = {
    statuses: ([0, 1, 2, 3, 4] as const).map((i) =>
      t(`sampleStatus_${i}`),
    ) as SampleWords["statuses"],
    priorities: ([0, 1, 2, 3] as const).map((i) =>
      t(`samplePriority_${i}`),
    ) as SampleWords["priorities"],
    titles: ([0, 1, 2, 3, 4, 5] as const).map((i) => t(`sampleTitle_${i}`)),
    role: (key) => t(`sampleRole_${key}`),
    note: t("sampleNote"),
  };

  const types = WIDGET_TYPES.filter((type) => offeredOn(type, kind));
  const customs = new Map(customWidgets.map((entry) => [entry.id, entry]));
  const customOf = (item: PanelItem) =>
    customs.get(item.id.replace("custom:", ""));

  const items: PanelItem[] = [
    ...types.map((type) => ({
      id: type,
      name: t(`type_${type}`),
      hint: t(`desc_${type}`),
      group: WIDGETS[type].group,
      icon: WIDGETS[type].icon,
    })),
    ...customWidgets.map((entry) => ({
      id: `custom:${entry.id}`,
      name: entry.name,
      group: "custom",
      icon: WIDGETS[entry.widget.config.blocks?.[0]?.type ?? entry.widget.type]
        .icon,
    })),
    {
      id: NEW_CUSTOM,
      name: t("customNew"),
      group: "custom",
      icon: "lucide:plus",
    },
  ];

  /** A widget drawn with sample numbers at its real size, shrunk to fit. */
  const draw = (widget: WidgetModel, mode?: "small" | "big") => (
    <span
      className={styles.frame}
      data-size={widget.size}
      data-small={mode === "small" || undefined}
      data-big={mode === "big" || undefined}
      inert
    >
      <span className={styles.real}>
        <Widget
          widget={widget}
          data={sampleData(widget, words)}
          unit={unit}
          issueBase={issueBase}
          workspaceSlug={workspaceSlug}
        />
      </span>
    </span>
  );
  const preview = (type: WidgetType, size: WidgetSize) =>
    draw({ ...newWidget(type, "preview"), size });

  const builderProps = {
    workspaceId,
    unit,
    issueBase,
    workspaceSlug,
    load,
    lookups,
    area,
  };

  const addCopy = (entry: CustomWidgetEntry): WidgetModel => ({
    // A copy: later changes to the custom widget don't reach it.
    ...entry.widget,
    id: randomId().slice(0, 12),
    config: { ...entry.widget.config, title: entry.name },
  });

  const saved = (
    entry: CustomWidgetEntry,
    thenAdd: boolean,
    api: PanelDetailApi,
  ) => {
    onCustoms((list) =>
      [...list.filter((c) => c.id !== entry.id), entry].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    if (thenAdd) {
      onAdd(addCopy(entry));
      api.added();
    } else api.back();
  };

  return (
    <WidgetPanel
      open={open}
      onClose={onClose}
      title={t("add")}
      groups={[
        ...GROUPS.map((id) => ({ id, label: t(`group_${id}`) })),
        { id: "custom", label: t("group_custom") },
      ]}
      items={items}
      renderThumb={(item) => {
        if (item.id === NEW_CUSTOM)
          return (
            <span className={styles.tile}>
              <Icon icon="lucide:plus" width={26} />
            </span>
          );
        const custom = customOf(item);
        if (custom)
          return (
            <span
              className={styles.tile}
              data-accent={custom.widget.config.accent}
            >
              <Icon
                icon={
                  WIDGETS[
                    custom.widget.config.blocks?.[0]?.type ?? custom.widget.type
                  ].icon
                }
                width={26}
              />
            </span>
          );
        return preview(
          item.id as WidgetType,
          WIDGETS[item.id as WidgetType].size,
        );
      }}
      dragOut={(item) => {
        // A card comes as it is: the kind in its first size, a custom
        // widget as saved. A new one is built in the detail first.
        if (!onDragOut || item.id === NEW_CUSTOM) return;
        const custom = customOf(item);
        const widget = custom
          ? addCopy(custom)
          : newWidget(item.id as WidgetType, "preview");
        return () => onDragOut(widget);
      }}
      renderDetail={(item, api) => {
        if (item.id === NEW_CUSTOM)
          return (
            <CustomWidgetBuilder
              {...builderProps}
              editing={null}
              onSaved={(entry, thenAdd) => saved(entry, thenAdd, api)}
              onCancel={api.back}
            />
          );
        const custom = customOf(item);
        if (custom)
          return (
            <CustomDetail
              key={custom.id}
              entry={custom}
              builderProps={builderProps}
              onSaved={(entry, thenAdd) => saved(entry, thenAdd, api)}
              onRemoved={() => {
                onCustoms((list) => list.filter((c) => c.id !== custom.id));
                api.back();
              }}
              onAdd={() => {
                onAdd(addCopy(custom));
                api.added();
              }}
              back={api.back}
            />
          );
        const type = item.id as WidgetType;
        return (
          <TypeDetail
            key={type}
            type={type}
            draw={draw}
            sample={(widget) => sampleData(widget, words)}
            lookups={lookups}
            area={area}
            onAdd={(widget) => {
              onAdd({ ...widget, id: randomId().slice(0, 12) });
              api.added();
            }}
            back={api.back}
            drag={
              onDragOut &&
              ((event, widget) => api.drag(event, () => onDragOut(widget)))
            }
          />
        );
      }}
      labels={{
        search: t("searchWidgets"),
        all: t("panelAll"),
        done: t("panelDone"),
        close: t("panelClose"),
        back: t("panelBack"),
        empty: t("panelEmpty"),
        added: (count) => t("panelAdded", { count }),
        open: (name) => t("panelOpen", { name }),
        resize: t("panelResize"),
        addedOne: (name) => t("panelAddedOne", { name }),
      }}
      undo={undo}
    />
  );
}

/** A kind of widget in detail: how it looks in each size, and the settings
 *  that matter first — title, what it shows, background, colour. The rest is
 *  one click away under "more options". */
function TypeDetail({
  type,
  draw,
  sample,
  lookups,
  area,
  onAdd,
  back,
  drag,
}: {
  type: WidgetType;
  draw: (widget: WidgetModel, mode?: "small" | "big") => React.ReactNode;
  sample: (widget: WidgetModel) => WidgetData;
  lookups: FilterLabelLookups;
  area: "project" | "my";
  onAdd: (widget: WidgetModel) => void;
  back: () => void;
  /** Pulls the preview out onto the dashboard (`PanelDetailApi.drag`). */
  drag?: (event: React.PointerEvent<HTMLElement>, widget: WidgetModel) => void;
}) {
  const t = useTranslations("widgets");
  const [draft, setDraft] = useState<WidgetModel>(() =>
    newWidget(type, "preview"),
  );
  return (
    <PanelDetail
      footer={
        <>
          <Button variant="ghost" onClick={back}>
            {t("panelBack")}
          </Button>
          <span className={styles.spacer} />
          <Button
            variant="primary"
            icon={<Icon icon="lucide:plus" width={15} />}
            onClick={() => onAdd(draft)}
          >
            {t("addSized", { size: t(`size_${draft.size}`) })}
          </Button>
        </>
      }
    >
      {/* Pulled out onto the dashboard, it goes where it is dropped. */}
      <div
        className={styles.stage}
        data-draggable={!!drag || undefined}
        onPointerDown={(event) => drag?.(event, draft)}
      >
        {draw(draft, "big")}
      </div>
      <PanelDesc>{t(`desc_${type}`)}</PanelDesc>
      <PanelSection label={t("size")}>
        <PanelChoices
          value={draft.size}
          onChange={(size) => setDraft((d) => ({ ...d, size }))}
          // Each size pulled out onto the dashboard comes in that size.
          onDrag={drag && ((size, event) => drag(event, { ...draft, size }))}
          options={WIDGETS[type].sizes.map((s) => ({
            value: s,
            label: t(`size_${s}`),
            node: draw({ ...draft, size: s }, "small"),
          }))}
        />
      </PanelSection>
      <div className={styles.form}>
        <WidgetForm
          widget={draft}
          onChange={setDraft}
          title={t(`type_${type}`)}
          lookups={lookups}
          area={area}
          sheet
          hideSize
          variant="essential"
          data={sample(draft)}
        />
      </div>
    </PanelDetail>
  );
}

/** A saved custom widget: add it, change it, remove it. */
function CustomDetail({
  entry,
  builderProps,
  onSaved,
  onRemoved,
  onAdd,
  back,
}: {
  entry: CustomWidgetEntry;
  builderProps: Omit<
    React.ComponentProps<typeof CustomWidgetBuilder>,
    "editing" | "onSaved" | "onCancel"
  >;
  onSaved: (entry: CustomWidgetEntry, thenAdd: boolean) => void;
  onRemoved: () => void;
  onAdd: () => void;
  back: () => void;
}) {
  const t = useTranslations("widgets");
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const base = t(`type_${entry.widget.type}`);

  if (editing)
    return (
      <CustomWidgetBuilder
        {...builderProps}
        editing={entry}
        onSaved={onSaved}
        onCancel={() => setEditing(false)}
      />
    );

  const remove = async () => {
    if (
      !(await confirm({
        title: t("customDelete"),
        description: t("customDeleteHint", { name: entry.name }),
        confirmLabel: t("remove"),
        cancelLabel: t("cancel"),
        danger: true,
      }))
    )
      return;
    const result = await deleteCustomWidget(entry.id);
    if ("ok" in result) onRemoved();
  };

  return (
    <PanelDetail
      footer={
        <>
          <Button variant="ghost" onClick={back}>
            {t("panelBack")}
          </Button>
          {entry.mine && (
            <>
              <Button
                variant="text"
                className={styles.danger}
                icon={<Icon icon="lucide:trash-2" width={14} />}
                onClick={remove}
              >
                {t("remove")}
              </Button>
              <Button
                variant="elevated"
                icon={<Icon icon="lucide:pencil" width={14} />}
                onClick={() => setEditing(true)}
              >
                {t("customEdit")}
              </Button>
            </>
          )}
          <span className={styles.spacer} />
          <Button
            variant="primary"
            icon={<Icon icon="lucide:plus" width={15} />}
            onClick={onAdd}
          >
            {t("panelAddOne")}
          </Button>
        </>
      }
    >
      <PanelDesc>
        {entry.mine ? base : t("customFromOthers", { kind: base })}
        {entry.shared && ` · ${t("customShared")}`}
      </PanelDesc>
    </PanelDetail>
  );
}
