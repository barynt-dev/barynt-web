"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Label as LabelChip } from "@/components/ui/atoms/Label/Label";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { LabelPickerMenu } from "@/features/issues/editor/LabelPickerMenu/LabelPickerMenu";
import {
  currentLabels,
  type PendingLabels,
  pendingSettled,
  toggleLabelId,
} from "@/features/issues/fields/pending-labels";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import type { IssueWidgetConfig } from "@/features/issues/widgets/model/issue-widgets";
import { useHasOpenModal } from "@/lib/context";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import type { IssueDetail, Label } from "@/types";
import styles from "../issueDetail.module.scss";
import type { IssueDetailLayout } from "../types";
import { RelationCard } from "./IssueRelations";

interface IssueLabelsProps {
  issue: IssueDetail;
  data: IssueComposerData;
  layout: IssueDetailLayout;
  onPatch: (patch: IssuePatch) => void | Promise<void>;
  /** How the chips look, from the widget's settings. */
  config?: IssueWidgetConfig;
  /** As a card, under this name. */
  card?: { name: string };
  /** Half width: a chip preview without individual remove controls. */
  summary?: boolean;
  /** How many rows of chips the summary shows. */
  previewRows?: 1 | 2;
}

/** The chip sizes the settings name. */
const CHIP_SIZE = { small: "xs", medium: "sm", large: "md" } as const;

/** More chips than this fold behind "+N". */
const LABELS_SHOWN = 5;

/**
 * The issue's labels.
 *
 * In the main column, a section of its own below the description; in the
 * attributes sidebar, a block between two dividers. In both places the
 * chips sit below their label instead of next to it: several of them need
 * the full width, otherwise even the second one would wrap.
 *
 * Only the way to add one differs. In the main column, a dashed chip closes
 * out the row — there's room there, and an empty state in words becomes
 * unnecessary. In the narrow attributes sidebar, the plus sits in the
 * header, where it costs no chip width.
 */
export function IssueLabels({
  issue,
  data,
  layout,
  onPatch,
  config,
  card,
  summary = false,
  previewRows = 2,
}: IssueLabelsProps) {
  const { labels, projects } = data;
  const t = useTranslations();
  const { canEdit } = issue.access;
  const hasOpenModal = useHasOpenModal();
  const confirm = useConfirm();
  const isAside = layout === "aside";

  // Labels newly created in the label picker aren't known to the server
  // prop yet — until the next refresh, they come from here.
  const [createdLabels, setCreatedLabels] = useState<Label[]>([]);
  // "l" opens the same picker a click would — see `IssueProperties` for the
  // equivalent for status/priority/assignee.
  const [shortcutOpen, setShortcutOpen] = useState(false);
  useShortcut("l", () => setShortcutOpen(true), {
    enabled: canEdit && !hasOpenModal,
  });

  // Left/Right between the label chips and the add trigger
  // (`[data-label-chip]`/`[data-label-add]`) — same idea as the panel's
  // Up/Down field-roving (`IssueDetailView.tsx`), just horizontal and
  // scoped to this one row instead of the whole panel. A `document`-level
  // listener for the same reason as that one: it only ever acts once focus
  // is already on one of these buttons, so scope doesn't otherwise matter,
  // and only one issue panel is open at a time.
  //
  // In the aside layout, Up/Down step through the same list too: there,
  // the add trigger sits in its own header row *above* the chips (which
  // wrap in their own row below, `labelsHead`/`labelsListAside`), not
  // inline next to them like in the column layout — so Down is the key
  // that actually matches what's visually below it. The column layout
  // keeps Left/Right only, since there the add trigger is the last chip
  // in the same row, and its own Up/Down already belongs to the panel's
  // field-roving instead (moving to the next/previous section).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const forward =
        event.key === "ArrowRight" || (isAside && event.key === "ArrowDown");
      const backward =
        event.key === "ArrowLeft" || (isAside && event.key === "ArrowUp");
      if (!forward && !backward) return;
      const active = document.activeElement;
      if (
        !(active instanceof HTMLElement) ||
        !active.matches("[data-label-chip], [data-label-add]")
      )
        return;
      const stops = Array.from(
        document.querySelectorAll<HTMLElement>(
          "[data-label-chip], [data-label-add]",
        ),
      );
      const next = stops[stops.indexOf(active) + (forward ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isAside]);
  const knownLabels = [
    ...labels,
    ...createdLabels.filter((l) => !labels.some((known) => known.id === l.id)),
  ];

  // The list last sent, until the server's copy catches up — see
  // `pending-labels.ts` (BARY-325).
  const [pending, setPending] = useState<PendingLabels | null>(null);
  const current = currentLabels(pending, issue.id, issue.labels);
  if (pendingSettled(pending, issue.id, issue.labels)) setPending(null);

  const project = projects.find((p) => p.id === issue.project);
  const issueLabels = current
    .map((id) => knownLabels.find((l) => l.id === id))
    .filter((l): l is Label => Boolean(l));

  // Which pick is the latest: once its save is done — or failed — the
  // server's copy is the truth again.
  const latestPick = useRef(0);
  const toggleLabel = (id: string) => {
    const labels = toggleLabelId(current, id);
    const pick = ++latestPick.current;
    setPending({ issueId: issue.id, labels });
    void Promise.resolve(onPatch({ labels })).finally(() => {
      if (pick === latestPick.current) setPending(null);
    });
  };

  const picker = (trigger: React.ReactElement) => (
    <InlinePicker
      width={240}
      align={isAside ? "end" : "start"}
      stop
      open={shortcutOpen}
      onOpenChange={setShortcutOpen}
      trigger={trigger}
    >
      {(close) => (
        <LabelPickerMenu
          allLabels={knownLabels}
          selected={current}
          projectId={issue.project}
          projectName={project?.name ?? ""}
          workspaceId={data.workspaceId}
          onPick={toggleLabel}
          onCreated={(label) => setCreatedLabels((cur) => [...cur, label])}
          onClose={close}
          keepOpen
        />
      )}
    </InlinePicker>
  );

  const [expanded, setExpanded] = useState(false);

  // Same path as via the menu — `toggleLabel` removes it since it's already
  // set.
  const remove = async (label: Label) => {
    // Backspace/Delete on a roving-focused chip is one keystroke, easy to hit
    // by accident while arrowing through the row — unlike the picker's own
    // checkboxes, there's no second "are you sure" built into the gesture
    // itself, so this asks outright instead.
    const ok = await confirm({
      title: t("actions.removeLabel", { name: label.name }),
      confirmLabel: t("actions.remove"),
      cancelLabel: t("actions.cancel"),
      danger: true,
    });
    if (!ok) return;
    // The chip removing itself unmounts once the patch round-trip lands and
    // the label list no longer includes it — leaving focus stranded on
    // `document.body` if it's still on this chip's own remove button. The add
    // trigger (or a summary's button) is the one thing in this row
    // guaranteed to survive that.
    document
      .querySelector<HTMLElement>("[data-label-add], [data-labels-summary]")
      ?.focus();
    toggleLabel(label.id);
  };

  // A summary shows as many chips as fit its rows, and the rest as "+N" —
  // which has to fit too. Measured, as only the browser knows the chips'
  // widths: start with all, drop one while the last thing in the preview
  // (the count, or the last chip) sits below the rows; start over when the
  // width or the labels change.
  const previewRef = useRef<HTMLSpanElement>(null);
  const labelKey = current.join();
  const [fit, setFit] = useState(issueLabels.length);
  // Asks for a fresh look without starting over: the styles or the font
  // arrived, or the preview changed size.
  const [measure, setMeasure] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: starts over when the labels or the view change (a new preview element).
  useEffect(() => {
    setFit(issueLabels.length);
    const el = previewRef.current;
    if (!el) return;
    const again = () => setMeasure((n) => n + 1);
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return again();
      width = el.clientWidth;
      setFit(issueLabels.length);
    });
    observer.observe(el);
    const frame = requestAnimationFrame(again);
    document.fonts?.ready.then(() => setFit(issueLabels.length));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [labelKey, summary, !!card, previewRows]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `measure` only asks for another look.
  useLayoutEffect(() => {
    const el = previewRef.current;
    const last = el?.lastElementChild;
    if (!el || !(last instanceof HTMLElement) || fit === 0) return;
    // On screen, not `offsetTop`: that counts from the card around it.
    if (
      last.getBoundingClientRect().bottom >
      el.getBoundingClientRect().bottom + 1
    )
      setFit(fit - 1);
  }, [fit, measure]);

  const renderCard = (children: React.ReactNode, name: string) => (
    <RelationCard
      tone="labels"
      icon="lucide:tag"
      title={name}
      summary={t("issueWidgets.labelsCount", { count: issueLabels.length })}
      add={
        canEdit &&
        picker(
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.relationAddButton}`}
            aria-label={t("actions.addLabel")}
            title={t("actions.addLabel")}
            data-field-nav
            data-label-add
          >
            <Icon icon="lucide:plus" width={15} aria-hidden="true" />
          </button>,
        )
      }
      foldable={issueLabels.length > 0}
    >
      {issueLabels.length > 0 && children}
    </RelationCard>
  );

  // Half width gives the chips a compact preview.
  if (summary) {
    const shown = issueLabels.slice(0, fit);
    const rest = issueLabels.length - shown.length;
    const preview = (
      <span
        ref={previewRef}
        className={styles.labelsPreview}
        data-rows={previewRows}
        data-size={config?.chipSize}
        data-shape={config?.shape}
      >
        {issueLabels.length === 0 ? (
          <span className={styles.labelsEmpty}>
            {t(canEdit ? "actions.addLabel" : "fields.none")}
          </span>
        ) : (
          shown.map((label) => (
            <LabelChip
              key={label.id}
              color={label.color}
              size="xs"
              look={config?.look ?? "tint"}
              symbol={config?.symbol ?? "none"}
              shape={config?.shape}
            >
              {label.name}
            </LabelChip>
          ))
        )}
        {rest > 0 && <span className={styles.labelsRest}>+{rest}</span>}
      </span>
    );
    if (card) return renderCard(preview, card.name);
    const names = issueLabels.map((label) => label.name).join(", ");
    // The button lies under the chips, over the whole widget: a press
    // anywhere opens the picker, where labels are picked and dropped.
    const body = (
      <>
        {canEdit &&
          picker(
            <button
              type="button"
              className={styles.labelsSummaryBtn}
              aria-label={`${t("fields.labels")}: ${names || t("fields.none")}`}
              title={names || undefined}
              data-field-nav
              data-labels-summary
            />,
          )}
        {preview}
      </>
    );
    return <div className={styles.labelsSummary}>{body}</div>;
  }

  const folded = issueLabels.length > LABELS_SHOWN && !expanded;
  const hidden = issueLabels.length - LABELS_SHOWN;
  const chips = (folded ? issueLabels.slice(0, LABELS_SHOWN) : issueLabels).map(
    (label) => (
      <LabelChip
        key={label.id}
        color={label.color}
        size={CHIP_SIZE[config?.chipSize ?? "medium"]}
        look={config?.look ?? "tint"}
        symbol={config?.symbol ?? "none"}
        shape={config?.shape}
        // Same path as via the menu — `toggleLabel` removes it since it's
        // already set. Without issue.update.*/.own, no cross: `onRemove` is
        // left out entirely instead of waiting for a click the server would
        // reject anyway.
        onRemove={canEdit ? () => remove(label) : undefined}
        removeLabel={t("actions.removeLabel", { name: label.name })}
      >
        {label.name}
      </LabelChip>
    ),
  );

  // More than fit fold behind a count, which opens them all.
  const more = issueLabels.length > LABELS_SHOWN && (
    <button
      type="button"
      className={styles.moreLabels}
      aria-expanded={expanded}
      title={issueLabels
        .slice(LABELS_SHOWN)
        .map((label) => label.name)
        .join(", ")}
      onClick={() => setExpanded(!expanded)}
    >
      {expanded ? t("issueWidgets.labelsLess") : `+${hidden}`}
    </button>
  );

  // The way to add: a dashed chip that says what it does.
  const add =
    !card &&
    canEdit &&
    picker(
      <button
        type="button"
        className={styles.addLabel}
        aria-label={t("actions.addLabel")}
        title={t("actions.addLabel")}
        data-field-nav
        data-label-add
      >
        <Icon icon="lucide:plus" width={13} aria-hidden="true" />
        <span>
          {issueLabels.length === 0 ? t("actions.addLabel") : t("fields.label")}
        </span>
      </button>,
    );

  const list = (
    <div
      className={styles.labelsList}
      data-size={config?.chipSize}
      data-shape={config?.shape}
    >
      {chips}
      {more}
      {add}
    </div>
  );

  if (card) return renderCard(list, card.name);

  if (isAside) {
    return (
      <div className={styles.labels}>
        <div className={styles.labelsHead}>
          <span className={styles.rowLabel}>{t("fields.labels")}</span>
        </div>
        {issueLabels.length > 0 || canEdit ? (
          <div className={styles.labelsListAside}>{list}</div>
        ) : (
          <span className={styles.labelsEmpty}>{t("fields.none")}</span>
        )}
      </div>
    );
  }

  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <Icon icon="lucide:tag" width={15} aria-hidden="true" />
        <h3 className={styles.sectionTitle}>{t("fields.labels")}</h3>
      </header>
      {issueLabels.length > 0 || canEdit ? (
        list
      ) : (
        <span className={styles.labelsEmpty}>{t("fields.none")}</span>
      )}
    </section>
  );
}
