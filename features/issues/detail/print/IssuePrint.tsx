"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal, flushSync } from "react-dom";
import type { IssueComposerData } from "@/features/issues/types";
import type { IssueDetail } from "@/types";
import { IssuePrintDocument } from "./IssuePrintDocument";
import { loadPrintOptions, type PrintOptions } from "./print-options";

interface Printable {
  issue: IssueDetail;
  data: IssueComposerData;
}

/** The open issue views, the last opened on top: it is the one printed. */
const views: { current: Printable }[] = [];
/** What is being printed — a copy taken when printing starts, so a view
 *  that redraws meanwhile (the page is laid out anew at paper width, the
 *  side panel may change its shape) does not take the document with it. */
let printing: (Printable & { options: PrintOptions }) | null = null;
let pageTitle = "";
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function start(options: PrintOptions = loadPrintOptions()) {
  if (printing) return true;
  const top = views.at(-1);
  if (!top) return false;
  printing = { ...top.current, options };
  flushSync(() => {
    for (const listener of listeners) listener();
  });
  const root = document.documentElement;
  root.dataset.printingIssue = "";
  pageTitle = document.title;
  const { issue, data } = printing;
  const prefix = data.projects.find((p) => p.id === issue.project)?.prefix;
  // A saved PDF is named after the page: "KEY-12 Title".
  document.title = `${prefix}-${issue.key} ${issue.title}`;
  return true;
}

function stop() {
  if (!printing) return;
  printing = null;
  delete document.documentElement.dataset.printingIssue;
  document.title = pageTitle;
  for (const listener of listeners) listener();
}

/** How long a print waits at most for the document's pictures. */
const IMAGE_WAIT = 2000;

/**
 * Prints the open issue as a document (`IssuePrintDocument`) — from the
 * print dialog (`PrintIssueDialog`). Without options, the ones last chosen
 * in this browser. With no issue open, the page as it is.
 */
export async function printIssue(options?: PrintOptions) {
  if (!start(options)) {
    window.print();
    return;
  }
  // The description's pictures, loaded before the print takes its picture
  // of the page — not longer than a moment, though.
  const images = [
    ...document.querySelectorAll<HTMLImageElement>("[data-issue-print] img"),
  ];
  await Promise.race([
    Promise.all(images.map((image) => image.decode().catch(() => {}))),
    new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT)),
  ]);
  window.print();
}

/**
 * Put in every issue view (panel, dialog, page): tells the print which
 * issue is open. Draws nothing.
 */
export function IssuePrint({ issue, data }: Printable) {
  const view = useRef<{ current: Printable }>({ current: { issue, data } });
  view.current.current = { issue, data };

  useEffect(() => {
    const entry = view.current;
    views.push(entry);
    return () => {
      views.splice(views.indexOf(entry), 1);
    };
  }, []);

  return null;
}

/**
 * Once, in the root layout: draws the print document straight under
 * `<body>` while an issue prints; the print styles (`styles/print.scss`)
 * leave out everything else. Catches the browser's own print (⌘P /
 * Ctrl+P) on an open issue as well as `printIssue()`.
 */
export function IssuePrintRoot() {
  const current = useSyncExternalStore(
    subscribe,
    () => printing,
    () => null,
  );

  useEffect(() => {
    const before = () => {
      start();
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", stop);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", stop);
    };
  }, []);

  return current
    ? createPortal(
        <IssuePrintDocument
          issue={current.issue}
          data={current.data}
          options={current.options}
        />,
        document.body,
      )
    : null;
}
