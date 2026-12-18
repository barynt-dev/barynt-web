"use client";

import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { useRouter } from "@/i18n/navigation";

interface BackButtonProps {
  label: string;
}

/** Browser-history back — the only reason this one piece needs the client. */
export function BackButton({ label }: BackButtonProps) {
  const router = useRouter();

  return (
    <Button
      variant="outline"
      size="lg"
      type="button"
      onClick={() => router.back()}
      icon={<Icon icon="lucide:arrow-left" width={16} />}
    >
      {label}
    </Button>
  );
}
