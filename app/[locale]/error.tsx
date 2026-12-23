"use client";

import { ErrorState } from "@/components/ui/layout/ErrorState/ErrorState";

export default function ErrorBoundary({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorState error={error} retry={retry} />;
}
