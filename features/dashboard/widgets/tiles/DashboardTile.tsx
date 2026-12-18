"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  WIDGETS,
  type Widget as WidgetModel,
} from "@/features/dashboard/widgets/widgets";
import type { BucketUnit } from "@/lib/buckets";
import type { DragPointer } from "@/lib/utils/pointerDrag";
import styles from "../dashboard.module.scss";
import { Widget } from "./Widget";

interface Props {
  widget: WidgetModel;
  data?: WidgetData;
  unit: BucketUnit;
  issueBase: string;
  workspaceSlug: string;
  justAdded: boolean;
  dragging: boolean;
  dragOver: boolean;
  edit?: {
    title: string;
    atStart: boolean;
    atEnd: boolean;
    onDrag?: (element: HTMLElement, pointer: DragPointer) => void;
    onOpen: () => void;
    onRemove: () => void;
    onMove: (direction: -1 | 1) => void;
    onChange: (widget: WidgetModel) => void;
  };
}

export function DashboardTile({
  widget,
  data,
  unit,
  issueBase,
  workspaceSlug,
  justAdded,
  dragging,
  dragOver,
  edit,
}: Props) {
  const t = useTranslations("widgets");
  const sizes = WIDGETS[widget.type].sizes;
  return (
    <li
      className={styles.cell}
      data-size={widget.size}
      data-widget-id={widget.id}
      data-new={justAdded || undefined}
      data-dragging={dragging || undefined}
      data-drag-over={dragOver || undefined}
      onPointerDown={(event) => {
        if (
          edit?.onDrag &&
          event.button === 0 &&
          event.isPrimary &&
          event.target instanceof Element &&
          event.target.closest("[data-widget-cover]")
        ) {
          edit.onDrag(event.currentTarget, event);
        }
      }}
    >
      <SegmentContent>
        <Widget
          widget={widget}
          data={data}
          unit={unit}
          issueBase={issueBase}
          workspaceSlug={workspaceSlug}
        />
      </SegmentContent>
      {edit && (
        <>
          {/* The whole widget opens its settings; the two controls
      sit above that layer. */}
          <button
            type="button"
            className={styles.cover}
            data-widget-cover
            aria-label={t("settingsFor", { name: edit.title })}
            onClick={edit.onOpen}
          />
          <Button
            variant="elevated"
            size="sm"
            className={styles.remove}
            icon={<Icon icon="lucide:x" width={14} />}
            aria-label={t("removeNamed", { name: edit.title })}
            title={t("remove")}
            onClick={edit.onRemove}
          />
          <fieldset className={styles.moves} aria-label={t("move")}>
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon icon="lucide:arrow-up" width={14} />}
              aria-label={t("moveEarlier")}
              title={t("moveEarlier")}
              disabled={edit.atStart}
              onClick={() => edit.onMove(-1)}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon icon="lucide:arrow-down" width={14} />}
              aria-label={t("moveLater")}
              title={t("moveLater")}
              disabled={edit.atEnd}
              onClick={() => edit.onMove(1)}
            />
          </fieldset>
          {sizes.length > 1 && (
            <fieldset className={styles.sizes} aria-label={t("size")}>
              <SegmentedControl
                value={widget.size}
                onChange={(size) =>
                  edit.onChange({
                    ...widget,
                    size: size as WidgetModel["size"],
                  })
                }
                items={sizes.map((size) => ({
                  value: size,
                  label: t(`sizeShort_${size}`),
                }))}
              />
            </fieldset>
          )}
        </>
      )}
    </li>
  );
}
