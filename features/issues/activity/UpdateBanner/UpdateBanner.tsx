"use client";

import { Button } from "@/components/ui/atoms/Button/Button";
import styles from "./updateBanner.module.scss";

interface UpdateBannerProps {
  visible: boolean;
  label: string;
  refreshLabel: string;
  onRefresh: () => void;
}

/** Pure rendering — `useProjectUpdates` decides *when* this shows. */
export function UpdateBanner({
  visible,
  label,
  refreshLabel,
  onRefresh,
}: UpdateBannerProps) {
  if (!visible) return null;

  return (
    <output className={styles.banner}>
      <span>{label}</span>
      <Button variant="outline" size="sm" type="button" onClick={onRefresh}>
        {refreshLabel}
      </Button>
    </output>
  );
}
