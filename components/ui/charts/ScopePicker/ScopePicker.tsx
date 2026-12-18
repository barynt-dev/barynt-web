"use client";

import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import {
  DASHBOARD_SCOPES,
  type DashboardScope,
} from "@/features/dashboard/scope";

interface Props {
  value: DashboardScope;
  onChange: (scope: DashboardScope) => void;
  /** Accessible name of the group, e.g. "Scope". */
  label: string;
  /** Label per scope — the translation comes in from outside. */
  labelFor: (scope: DashboardScope) => string;
}

export function ScopePicker({ value, onChange, label, labelFor }: Props) {
  return (
    <SegmentedControl
      overflow="truncate"
      label={label}
      items={DASHBOARD_SCOPES.map((key) => ({
        value: key,
        label: labelFor(key),
      }))}
      value={value}
      onChange={(key) => onChange(key as DashboardScope)}
    />
  );
}
