"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { ISSUE_PARAM, isBrowserClick, useIssueOpen } from "./issue-links";

/**
 * Issue chips in rich text (`RichText`, domain-free) link to `?issue=REF` on
 * the current address. A plain click on one opens the issue the person's
 * way instead (`useIssueOpen`): on an issue page, which has no panel, that
 * is the page of the other issue, and over a view the panel keeps the
 * view's filters (BARY-347). Modified clicks stay the browser's.
 */
export function IssueChipLinks() {
  const pathname = usePathname();
  const workspaceId = pathname.split("/")[1] ?? "";
  const { open } = useIssueOpen(workspaceId);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (isBrowserClick(event as unknown as React.MouseEvent)) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href");
      if (!href?.startsWith(`?${ISSUE_PARAM}=`)) return;
      const identifier = new URLSearchParams(href.slice(1)).get(ISSUE_PARAM);
      if (!identifier) return;
      event.preventDefault();
      open(identifier);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  });

  return null;
}
