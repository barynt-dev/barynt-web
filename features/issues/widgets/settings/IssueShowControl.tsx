"use client";

import { useTranslations } from "next-intl";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import {
  ISSUE_WIDGET_SHOWS,
  type IssueWidgetShow,
} from "@/features/issues/widgets/model/issue-widgets";

/**
 * When a widget shows: always, only when it has something to show, or only
 * when it has not — the filter's "is not empty" and "is empty". Every
 * widget has it, first in its settings.
 */
export function IssueShowControl({
  value,
  onChange,
  className,
  legendClassName,
}: {
  value: IssueWidgetShow | undefined;
  onChange: (next: IssueWidgetShow | undefined) => void;
  className?: string;
  legendClassName?: string;
}) {
  const t = useTranslations("issueLayout");
  return (
    <fieldset className={className}>
      <legend className={legendClassName}>{t("show")}</legend>
      <SegmentedControl
        fill
        variant="surface"
        value={value ?? "always"}
        onChange={(next) =>
          onChange(ISSUE_WIDGET_SHOWS.find((show) => show === next))
        }
        items={[
          { value: "always", label: t("show_always") },
          ...ISSUE_WIDGET_SHOWS.map((show) => ({
            value: show,
            label: t(`show_${show}`),
          })),
        ]}
      />
    </fieldset>
  );
}
