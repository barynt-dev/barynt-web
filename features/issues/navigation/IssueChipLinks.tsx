"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { isBrowserClick, useIssueOpen } from "./issue-links";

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
      // Only the chips `RichText` renders — a pasted link that happens to
      // point at `?issue=` stays a link, and nothing inside an editor is
      // taken over.
      const link = (event.target as Element | null)?.closest?.(
        "a[data-issue-chip]",
      );
      if (!link || link.closest("[contenteditable='true']")) return;
      if (link.hasAttribute("download")) return;
      const target = link.getAttribute("target");
      if (target && target !== "_self") return;
      const identifier = link.getAttribute("data-issue-chip");
      if (!identifier) return;
      event.preventDefault();
      open(identifier);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  });

  return null;
}
