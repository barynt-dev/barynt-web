"use client";

import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { RANGES, type RangeKey } from "@/lib/buckets";

interface Props {
  value: RangeKey;
  onChange: (range: RangeKey) => void;
  /** Accessible name of the group, e.g. "Time range". */
  label: string;
  /** Label per range — the translation comes in from outside. */
  labelFor: (range: RangeKey) => string;
}

export function RangePicker({ value, onChange, label, labelFor }: Props) {
  return (
    <SegmentedControl
      overflow="truncate"
      label={label}
      items={RANGES.map((key) => ({ value: key, label: labelFor(key) }))}
      value={value}
      onChange={(key) => onChange(key as RangeKey)}
    />
  );
}
