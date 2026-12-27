"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useUI } from "@/lib/ui-store";

/**
 * For a write that failed inside a transition (BARY-317): a toast instead of
 * the error boundary. An uncaught throw in `startTransition` goes to the
 * nearest `error.tsx` and replaces the whole page — for a dropped connection
 * during a drag, an issue someone else just deleted, a value the server
 * refused. The optimistic state reverts on its own once the transition ends.
 *
 * Next's own control flow (`redirect()`, `notFound()`) is passed on.
 */
export function useReportError() {
  const { toast } = useUI();
  const t = useTranslations("toast");
  return (error: unknown) => {
    unstable_rethrow(error);
    console.error(error);
    toast(t("saveFailed"));
  };
}
