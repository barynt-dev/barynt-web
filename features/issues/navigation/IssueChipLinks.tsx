"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { getPathname, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { isBrowserClick, issuePath, useIssueOpen } from "./issue-links";
import { isIssueRef } from "./issue-origin";

/** The chip link an event is about — only the chips `RichText` renders, and
 *  none inside an editor; a pasted link that happens to point at `?issue=`
 *  stays a link. */
function chipOf(event: Event): HTMLAnchorElement | null {
  const link = (event.target as Element | null)?.closest?.(
    "a[data-issue-chip]",
  );
  if (!(link instanceof HTMLAnchorElement)) return null;
  if (link.closest("[contenteditable='true']")) return null;
  return link;
}

/**
 * Issue chips in rich text (`RichText`, domain-free) link to `?issue=REF` on
 * the current address. A plain click on one opens the issue the person's
 * way instead (`useIssueOpen`): on an issue page, which has no panel, that
 * is the page of the other issue, and over a view the panel keeps the
 * view's filters (BARY-347). A chip to the issue already in the panel
 * leaves it open.
 *
 * Modified clicks, the middle button and "open in new tab" stay the
 * browser's — on the issue's own page (BARY-352): `?issue=` on an issue
 * page would show that page's issue again, so before the browser reads the
 * link (pointer down, focus, context menu) it gets the canonical address.
 * References that aren't `PREFIX-123` are left alone.
 */
export function IssueChipLinks() {
  const pathname = usePathname();
  const locale = useLocale() as Locale;
  const workspaceId = pathname.split("/")[1] ?? "";
  const { open } = useIssueOpen(workspaceId);

  useEffect(() => {
    const canonical = (event: Event) => {
      const link = chipOf(event);
      const identifier = link?.getAttribute("data-issue-chip");
      if (!link || !identifier || !isIssueRef(identifier)) return;
      link.href = getPathname({
        href: issuePath(workspaceId, identifier),
        locale,
      });
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (isBrowserClick(event as unknown as React.MouseEvent)) return;
      const link = chipOf(event);
      if (!link || link.hasAttribute("download")) return;
      const target = link.getAttribute("target");
      if (target && target !== "_self") return;
      const identifier = link.getAttribute("data-issue-chip");
      if (!identifier || !isIssueRef(identifier)) return;
      event.preventDefault();
      open(identifier, { toggle: false });
    };
    document.addEventListener("pointerdown", canonical, true);
    document.addEventListener("focusin", canonical);
    document.addEventListener("contextmenu", canonical, true);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointerdown", canonical, true);
      document.removeEventListener("focusin", canonical);
      document.removeEventListener("contextmenu", canonical, true);
      document.removeEventListener("click", onClick);
    };
  });

  return null;
}
