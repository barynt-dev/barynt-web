"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  AGE_SORTS,
  ATTENTION_AUDIENCES,
  ATTENTION_SORTS,
  accentOf,
  BACKGROUNDS,
  ELEMENT_SORTS,
  ELEMENTS,
  elementOf,
  elementsOf,
  ISSUE_SORTS,
  WIDGETS,
  type Widget,
  type WidgetConfig,
  type WidgetElement,
  type WidgetSort,
} from "@/features/dashboard/widgets/widgets";
import { FilterEditor } from "@/features/issues/filters/FilterEditor";
import {
  EMPTY_FILTER,
  type IssueFilter,
} from "@/features/issues/filters/filter";
import type { FilterLabelLookups } from "@/features/issues/filters/filterLabels";
import {
  BackgroundChoices,
  type ColorPart,
  ColorParts,
  colorPatch,
  PartOpacity,
  WidgetMoreOptions,
} from "@/features/widgets/edit/AppearanceControls";
import appearanceStyles from "@/features/widgets/edit/appearance.module.scss";
import { useModal } from "@/lib/context";
import { BlocksEditor } from "./BlocksEditor";
import { ElementsEditor } from "./ElementsEditor";
import { KindFields } from "./KindFields";
import { ShortcutPicker } from "./ShortcutPicker";
import styles from "./widgetSettings.module.scss";

interface Props {
  widget: Widget;
  onChange: (widget: Widget) => void;
  /** What the widget is called right now — the title field's placeholder. */
  title: string;
  lookups: FilterLabelLookups;
  area: "project" | "my";
  sheet: boolean;
  /** What the widget shows right now — the shortcuts it can choose from. */
  data?: WidgetData;
  /** The builder names a custom widget itself — no separate title field. */
  hideTitle?: boolean;
  /** The element whose settings are open — for a preview to mark it. */
  onActiveElement?: (id: string | null) => void;
  /** `essential`: title, what it shows, background and accent; the rest
   *  (filter, elements, single colours) folds away under "more options".
   *  The add panel uses it. */
  variant?: "full" | "essential";
  /** The size is chosen elsewhere (the add panel shows it as previews). */
  hideSize?: boolean;
}

/**
 * A widget's settings as fields — what it counts, how it splits and draws,
 * its own filter, labels, background and accent. The settings panel and the
 * custom-widget builder (BARY-170) both show it.
 */
export function WidgetForm({
  widget,
  onChange,
  title,
  lookups,
  area,
  sheet,
  data,
  hideTitle = false,
  onActiveElement,
  variant = "full",
  hideSize = false,
}: Props) {
  const t = useTranslations("widgets");
  const { openModal } = useModal();
  const def = WIDGETS[widget.type];
  const [openElement, setOpenElement] = useState<string | null>(null);
  const openOne = (id: string | null) => {
    setOpenElement(id);
    onActiveElement?.(id);
  };
  const { config } = widget;

  // The filter window keeps the `set` it was opened with: reading the
  // latest widget from a ref keeps a change of order there from undoing a
  // filter change made a moment before, and vice versa.
  const latest = useRef(widget);
  latest.current = widget;
  const apply = (next: Widget) => {
    latest.current = next;
    onChange(next);
  };
  const set = (patch: Partial<WidgetConfig>) =>
    apply({
      ...latest.current,
      config: { ...latest.current.config, ...patch },
    });

  const filterCount = config.filter?.rules.length ?? 0;

  /** The filter editor in its own window — for the widget's filter and
   *  for an element's (the second number). */
  const openFilter = (
    current: IssueFilter | undefined,
    save: (filter: IssueFilter | undefined) => void,
    sort?: { extra: React.ReactNode; onCancel: () => void },
  ) =>
    openModal(
      ({ close: done }) => (
        <Modal width={640} variant={sheet ? "sheet" : "dialog"}>
          <ModalHeader
            title={t("filterFor", { name: title })}
            leading={<Icon icon="lucide:filter" width={16} />}
            onClose={done}
            closeLabel={t("done")}
          />
          <ModalBody>
            <FilterEditor
              filter={current ?? EMPTY_FILTER}
              onChange={(filter) =>
                save(filter.rules.length ? filter : undefined)
              }
              lookups={lookups}
              area={area}
              onDone={done}
              extra={sort?.extra}
              onCancel={sort?.onCancel}
            />
          </ModalBody>
        </Modal>
      ),
      sheet ? { placement: "bottom" } : undefined,
    );
  // Every widget that lists issues sets their order right beside its
  // filter (BARY-182): the widget's own order, or — for a number with a
  // mini list — that element's (the same setting as in its panel).
  const miniList =
    widget.type === "kpi" ? elementOf(widget, "miniList") : undefined;
  const setMiniSort = (sort: string | undefined) =>
    set({
      elements: elementsOf(latest.current).map((e) => {
        if (e.kind !== "miniList") return e;
        const { sort: _old, ...rest } = e;
        return sort && sort !== "priority"
          ? { ...rest, sort: sort as WidgetElement["sort"] }
          : rest;
      }),
      labels: undefined,
    });
  const listSort: {
    options: readonly string[];
    value: string | undefined;
    save: (sort: string | undefined) => void;
  } | null =
    widget.type === "attention" ||
    widget.type === "issues" ||
    widget.type === "age"
      ? {
          options:
            widget.type === "attention"
              ? ATTENTION_SORTS
              : widget.type === "age"
                ? AGE_SORTS
                : ISSUE_SORTS,
          value: config.sort ?? def.config.sort,
          save: (sort) => set({ sort: sort as WidgetConfig["sort"] }),
        }
      : miniList
        ? { options: ELEMENT_SORTS, value: miniList.sort, save: setMiniSort }
        : null;
  const editFilter = () =>
    openFilter(
      config.filter,
      (filter) => set({ filter }),
      listSort
        ? {
            extra: (
              <>
                {/* Whose issues (BARY-346): the person's own by default. */}
                {widget.type === "attention" && (
                  <SortSelect
                    label={t("audience")}
                    initial={config.audience ?? "relevant"}
                    options={ATTENTION_AUDIENCES.map((a) => ({
                      value: a,
                      label: t(`audience_${a}`),
                    }))}
                    onChange={(a) =>
                      set({
                        audience: a === "all" ? "all" : undefined,
                      })
                    }
                  />
                )}
                <SortSelect
                  label={t("sort")}
                  initial={listSort.value ?? listSort.options[0]}
                  options={listSort.options.map((s) => ({
                    value: s,
                    label: t(`sort_${s as WidgetSort}`),
                  }))}
                  onChange={listSort.save}
                />
              </>
            ),
            onCancel: () => {
              listSort.save(listSort.value);
              if (widget.type === "attention")
                set({ audience: config.audience });
            },
          }
        : undefined,
    );

  // Named like the other fields of the panel, not as a form's input.
  const titleField = !hideTitle && (
    <div className={appearanceStyles.field}>
      <span className={appearanceStyles.label} aria-hidden="true">
        {t("title")}
      </span>
      <Input
        aria-label={t("title")}
        value={config.title ?? ""}
        placeholder={title}
        maxLength={80}
        onChange={(e) => set({ title: e.target.value || undefined })}
      />
    </div>
  );

  const sizeField = !hideSize && def.sizes.length > 1 && (
    <div className={appearanceStyles.field}>
      <span className={appearanceStyles.label}>{t("size")}</span>
      <span className={styles.full}>
        <SegmentedControl
          variant="surface"
          value={widget.size}
          onChange={(size) =>
            apply({ ...widget, size: size as Widget["size"] })
          }
          items={def.sizes.map((s) => ({
            value: s,
            label: t(`size_${s}`),
          }))}
        />
      </span>
    </div>
  );

  const shortcutsField = widget.type === "shortcuts" &&
    data?.type === "shortcuts" && (
      <ShortcutPicker
        offered={data.items.map((item) => ({
          key: item.key,
          icon: item.icon,
          default: item.default,
        }))}
        chosen={config.shortcuts}
        links={config.links}
        sheet={sheet}
        onChange={({ shortcuts, links }) => set({ shortcuts, links })}
      />
    );

  const filterField = def.issues && (
    <div className={appearanceStyles.field}>
      <span className={appearanceStyles.label}>{t("filter")}</span>
      <div className={styles.filterRow}>
        <Button
          variant="elevated"
          size="sm"
          icon={<Icon icon="lucide:filter" width={14} />}
          onClick={editFilter}
        >
          {filterCount
            ? t("filterCount", { count: filterCount })
            : t("filterAdd")}
        </Button>
        {filterCount > 0 && (
          <Button
            variant="text"
            size="sm"
            onClick={() => set({ filter: undefined })}
          >
            {t("filterClear")}
          </Button>
        )}
      </div>
      <span className={appearanceStyles.help}>{t("filterHelp")}</span>
    </div>
  );

  // A custom widget: its blocks, each with its extras.
  const blocksField = widget.type === "blocks" && (
    <div className={appearanceStyles.field}>
      <span className={appearanceStyles.label}>{t("blocks")}</span>
      <BlocksEditor
        widget={widget}
        onChange={(blocks) => set({ blocks })}
        editFilter={openFilter}
        open={openElement}
        onOpen={openOne}
      />
    </div>
  );

  // What sits around it (BARY-170).
  const elementsField = ELEMENTS[widget.type] && (
    <div className={appearanceStyles.field}>
      <span className={appearanceStyles.label}>{t("elements")}</span>
      <ElementsEditor
        widget={widget}
        onChange={(elements) => set({ elements, labels: undefined })}
        editFilter={openFilter}
        open={openElement}
        onOpen={openOne}
      />
    </div>
  );

  const backgroundField = (
    <fieldset className={appearanceStyles.field}>
      <legend className={appearanceStyles.label}>{t("background")}</legend>
      <BackgroundChoices
        options={BACKGROUNDS}
        value={config.background ?? "plain"}
        look={config}
        label={(bg) => t(`bg_${bg}`)}
        accent={() => accentOf(widget)}
        disabled={(bg) =>
          bg === "fill" && !def.fill ? t("fillNotHere") : undefined
        }
        onChange={(background) => set({ background })}
      />
      {!def.fill && (
        <span className={appearanceStyles.help}>{t("fillNotHere")}</span>
      )}
    </fieldset>
  );

  const backgroundParts = [
    ...((config.background ?? "plain") !== "plain"
      ? (["backgroundColor"] as const)
      : []),
    ...(config.background === "gradient" ? (["gradientColor"] as const) : []),
  ];
  const colors = (parts: readonly ColorPart[]) => (
    <ColorParts
      parts={parts}
      value={widget.config}
      accentFallback={accentOf(widget)}
      onChange={(part, color) => set(colorPatch(part, color))}
      extra={(part) => (
        <PartOpacity part={part} value={config} onChange={set} />
      )}
    />
  );

  if (variant === "essential")
    return (
      <>
        {titleField}
        {sizeField}
        {/* What it shows */}
        <KindFields widget={widget} set={set} />
        {backgroundField}
        {colors([
          "accent",
          ...backgroundParts,
          "titleColor",
          "iconColor",
          "textColor",
        ])}
        <WidgetMoreOptions>
          {shortcutsField}
          {filterField}
          {blocksField}
          {elementsField}
        </WidgetMoreOptions>
      </>
    );

  return (
    <>
      {titleField}
      {sizeField}
      {/* What it shows */}
      <KindFields widget={widget} set={set} />
      {shortcutsField}
      {filterField}
      {blocksField}
      {elementsField}
      {/* How it looks */}
      {backgroundField}
      {colors([
        "accent",
        ...backgroundParts,
        "titleColor",
        "iconColor",
        "textColor",
      ])}
    </>
  );
}

/** The order inside the filter window — its own state, since the window
 *  doesn't re-render with the widget. */
function SortSelect({
  label,
  initial,
  options,
  onChange,
}: {
  label: string;
  initial: string;
  options: { value: string; label: string }[];
  onChange: (sort: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className={styles.row}>
      <span>{label}</span>
      <NativeSelect
        label={label}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
        items={options}
      />
    </div>
  );
}
