"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { EmptyState } from "@/components/ui/atoms/EmptyState/EmptyState";
import { Modal } from "@/components/ui/layout/Modal/Modal";
import { Resizer } from "@/components/ui/layout/Resizer/Resizer";
import { useIssueOpen } from "@/features/issues/navigation/issue-links";
import {
  type IssueNavigationScope,
  issueNavigation,
} from "@/features/issues/navigation/issue-switcher";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import { useHasOpenModal } from "@/lib/context";
import { projectStartPath } from "@/lib/nav";
import type { PMDoc } from "@/lib/richtext/types";
import { dispatchShortcut, useShortcut } from "@/lib/shortcuts/useShortcut";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { IssueDetail } from "@/types";
import { CustomIssueBody } from "../widgets/CustomIssueBody";
import {
  IssueLayoutEditBar,
  useIssueLayout,
} from "../widgets/edit/IssueLayoutControls";
import { PhonePreview } from "../widgets/edit/PhonePreview";
import { IssueArchivedNotice } from "./components/IssueArchivedNotice";
import { IssueAttachments } from "./components/IssueAttachments";
import { IssueComments } from "./components/IssueComments";
import { IssueDescription } from "./components/IssueDescription";
import {
  IssueDetailTopbar,
  useIssueClipboard,
} from "./components/IssueDetailActions";
import { IssueRelations } from "./components/IssueRelations";
import { IssueSidebar } from "./components/IssueSidebar";
import { IssueTitle } from "./components/IssueTitle";
import { IssueTopbar } from "./components/IssueTopbar";
import { ComposerSlotProvider } from "./composerSlot";
import { IssueStackedBody } from "./IssueStackedBody";
import styles from "./issueDetail.module.scss";
import { IssuePrint } from "./print/IssuePrint";
import { useIssueMenu } from "./useIssueMenu";

/**
 * Bounds of the side panel. It sits at the right edge and can be dragged
 * wider from its left edge — up to a cap, because a panel that fills the
 * screen is no longer a panel; that's what expanding is for.
 *
 * The starting width lives here rather than in the stylesheet:
 * `.modal.panel` sets `--modal-w` with two classes and would win against
 * any rule `.detail` holds against it. Inline wins without an arms race —
 * and the loading placeholder shows the same value, so the panel doesn't
 * jump when the data arrives.
 */
const PANEL_MIN_W = 480;
const PANEL_MAX_W = 1200;
const PANEL_DEFAULT_W = 720;

/**
 * The shell's classes. Expanded brings its own width and a shadow — and
 * since the loading state, error state, and finished view all need to
 * carry the same shell, the list lives here once instead of three times.
 */
function shellClass(isExpanded: boolean) {
  return [styles.detail, isExpanded && styles.expanded]
    .filter(Boolean)
    .join(" ");
}

/**
 * Whether a field-roving Up/Down should act on `active`, or leave it alone
 * because it's a real text cursor's to keep: the Description's Tiptap
 * surface once editing, the comment composer, a popover's search input, a
 * stacked modal's own field — none of those carry `data-field-nav`, so
 * they fall to the generic "editable" check instead. Anything else —
 * already on a field, or focus sitting on some inert wrapper (the panel's
 * own region, a header icon button) — is fair game.
 *
 * An open dropdown's own items (`SelectMenu`'s `[data-select-item]`
 * buttons) need their own explicit exclusion here: they're plain buttons,
 * not inputs/textareas/contentEditable, so the generic check alone would
 * wave them through as "fair game" — and once `SelectMenu`'s own Up/Down
 * roving moved focus onto one, this panel-level roving would immediately
 * hijack the very next arrow press, since a plain button matches nothing
 * above. `SelectMenu` is portaled onto `document.body` (`Popover.tsx`), a
 * sibling of the panel's own tree rather than a descendant, so `closest()`
 * on `data-field-nav`/DOM position can't tell it's still "inside" the
 * panel — `data-popover-content` on that portal root is what does.
 *
 * A label chip (`[data-label-chip]`) needs the same treatment, for the
 * same reason: it's a focusable `role="button"` span, not an input, so the
 * generic check alone would also wave it through — and `IssueLabels.tsx`'s
 * own Left/Right (and, in the aside layout, Up/Down) roving between chips
 * would lose the race to this one, which mounts first (a parent effect
 * always runs before a child's) and would hijack the very same keys.
 *
 * A sub-issue/relation table (`[data-relation-table]`, `IssueRelations.tsx`)
 * needs the same exclusion for the same race: its rows' links/buttons are
 * plain focusable elements too, and its own Up/Down (moving between rows)
 * would otherwise lose to this one and get its focus teleported to the
 * title field mid-navigation.
 */
function isRovable(active: Element | null): active is HTMLElement {
  if (!(active instanceof HTMLElement)) return true;
  if (active.matches("[data-field-nav]")) return true;
  if (active.closest("[data-popover-content]")) return false;
  if (active.matches("[data-label-chip]")) return false;
  if (active.closest("[data-relation-table]")) return false;
  return !(
    active.tagName === "TEXTAREA" ||
    active.tagName === "INPUT" ||
    active.isContentEditable
  );
}

/**
 * Up/Down between the panel's fields (`[data-field-nav]`: the title, the
 * type/status/priority/assignee buttons, the description preview, the
 * attachments and labels triggers, and the sub-issue/relation "+" triggers)
 * — the fast path once you're not editing text, so you don't have to Tab
 * past everything in between.
 *
 * A `document`-level listener, like every other keyboard shortcut in this
 * codebase (`useShortcut`, DockPanel's own Escape handler) — not scoped to
 * a content ref: focus lands on the panel's own region on open, and the
 * header's buttons (prev/next, expand, share, close) come before any field
 * in tab order, both outside the body wrapper. Scoping to a ref down there
 * would only ever see the keydown once focus had already reached a field
 * several Tabs in — which is the bug this replaced.
 *
 * Only one issue panel is ever open at a time, so a plain, unscoped
 * `document.querySelectorAll` for `[data-field-nav]` — nothing else in the
 * app uses that attribute — is exactly this panel's fields; an empty result
 * means no panel is open, and the listener no-ops. `hasOpenModal` stands
 * down entirely while a real stacked dialog (Share, delete-confirm, …) has
 * its own focus trap on top — otherwise a non-editable button in there
 * (e.g. "Cancel") would count as "not on a field" and get its Down arrow
 * hijacked into the panel behind it.
 *
 * Past the last field (labels), Down hands off to the comment composer via
 * `dispatchShortcut("m")` — the same binding "m" already fires
 * (`IssueComments.tsx`) — instead of a ref threaded down from here: it's
 * always mounted in edit mode, not a button-preview like the description,
 * so it's never itself `data-field-nav`-marked (an active multi-line editor
 * needs its own arrow keys back, same reasoning as the description once
 * editing). Once it's focused, `isRovable` below leaves it alone — with one
 * escape hatch back the other way: Up out of the composer while it's still
 * *empty* (`[data-comment-editor]`, checked by `textContent`, not the
 * ProseMirror doc — simpler, and empty either way looks the same to both)
 * returns to the last field, since there's no real cursor position there
 * yet to preserve. Once there's actual multi-line text, Up goes back to
 * being the cursor's, same as the description once editing.
 *
 * The separate j/k bindings change the open issue without moving field focus.
 *
 * Exported: `IssueDetailPageView` (the standalone `/issue/[ref]` page)
 * shares this same field set and wants the exact same roving behavior —
 * only the surrounding shell (panel vs. page) differs.
 */
export function useFieldNav(hasOpenModal: boolean) {
  useEffect(() => {
    if (hasOpenModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      // A stronger guard than checking where focus currently is
      // (`isRovable`'s `data-popover-content` check, below): this doesn't
      // depend on which of the two `document`-level keydown listeners —
      // this one, or `SelectMenu`'s own via React's synthetic dispatch —
      // happens to run first on a given keypress, or on focus having
      // already landed where expected by the time it does. If a dropdown
      // exists at all, it owns Up/Down outright; nothing here is worth
      // risking a race over.
      if (document.querySelector("[data-popover-content]")) return;
      const fields = Array.from(
        document.querySelectorAll<HTMLElement>("[data-field-nav]"),
      );
      if (fields.length === 0) return;
      const active = document.activeElement;
      if (!isRovable(active)) {
        if (
          event.key === "ArrowUp" &&
          active instanceof HTMLElement &&
          active.closest("[data-comment-editor]") &&
          !active.textContent?.trim()
        ) {
          event.preventDefault();
          fields[fields.length - 1]?.focus();
        }
        return;
      }
      const goingDown = event.key === "ArrowDown";
      const index = fields.indexOf(active as HTMLElement);
      const next =
        index === -1
          ? fields[goingDown ? 0 : fields.length - 1]
          : fields[index + (goingDown ? 1 : -1)];
      if (next) {
        event.preventDefault();
        next.focus();
        return;
      }
      if (goingDown && index !== -1) {
        event.preventDefault();
        dispatchShortcut("m");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [hasOpenModal]);
}

function CloseIssueButton({ onClose }: { onClose: () => void }) {
  const t = useTranslations("actions");
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      icon={<Icon icon="lucide:x" aria-hidden="true" />}
      aria-label={t("close")}
      title={t("close")}
      onClick={onClose}
    />
  );
}

interface IssueDetailViewProps {
  issue: IssueDetail;
  issueRef: string;
  data: IssueComposerData;
  navigationScope: IssueNavigationScope;
  onClose: () => void;
  /**
   * Toggles between side panel and large dialog. Missing wherever there's
   * nothing to toggle — on the full page.
   */
  onToggleExpanded?: () => void;
  isExpanded?: boolean;
  /**
   * A different issue is loading behind the scenes — `issue` is still the
   * previous one. Shows a dimmed overlay over the content instead of
   * swapping to the skeleton, so switching issues keeps the shell in place.
   */
  isLoading?: boolean;
  onPatch: (patch: IssuePatch) => void | Promise<void>;
  onComment: (body: PMDoc) => Promise<void>;
  onDelete: () => void;
  /** Refetches the issue — for attachments that are written past the hook. */
  onRefresh: () => Promise<void>;
}

/**
 * j/k switch the issue "without moving field focus" (see `useFieldNav`) —
 * but the body is keyed by the issue (BARY-316), so the focused field goes
 * away with the old one. Remembers which field (by position) had focus and
 * focuses the same one in the next issue's body.
 */
function useKeepFieldFocus(issueId: string, ready: boolean) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const fieldIndex = useRef<number | null>(null);
  const fields = () =>
    Array.from(
      wrap.current?.querySelectorAll<HTMLElement>("[data-field-nav]") ?? [],
    );

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs per issue switch, and again once its layout has loaded
  useEffect(() => {
    const index = fieldIndex.current;
    if (index === null || !ready) return;
    // Only if focus was lost with the old body, not moved somewhere else.
    if (document.activeElement && document.activeElement !== document.body)
      return;
    fields()[index]?.focus();
  }, [issueId, ready]);

  return {
    ref: wrap,
    onFocusCapture: (event: React.FocusEvent) => {
      const index = fields().indexOf(event.target as HTMLElement);
      fieldIndex.current = index === -1 ? null : index;
    },
    // Focus moving to something outside forgets it; focus going nowhere (the
    // field being removed with the old body) doesn't.
    onBlurCapture: (event: React.FocusEvent) => {
      const to = event.relatedTarget as Node | null;
      if (to && !wrap.current?.contains(to)) fieldIndex.current = null;
    },
  };
}

/** Pure rendering — everything that writes comes in as a callback. */
export function IssueDetailView({
  issue,
  issueRef,
  data,
  navigationScope,
  onClose,
  onToggleExpanded,
  isLoading = false,
  isExpanded = false,
  onPatch,
  onComment,
  onDelete,
  onRefresh,
}: IssueDetailViewProps) {
  const t = useTranslations();
  const isPhone = useMediaQuery(PHONE_QUERY);
  // A phone always gets the stacked panel layout, filling the screen —
  // whatever was chosen for the large dialog.
  const isPanel = !isExpanded || isPhone;
  // Only the panel is resizable — the expanded dialog scales with the
  // screen width.
  const [panelWidth, setPanelWidth] = useState(PANEL_DEFAULT_W);
  const project = data.projects.find((p) => p.id === issue.project);
  const identifier = `${project?.prefix ?? "?"}-${issue.key}`;
  // Field visibility (BARY-31) is a per-project setting.
  const layoutControls = useIssueLayout(
    issue.project,
    isPanel ? "compact" : "wide",
    undefined,
    project?.hiddenDetailFields,
    data.customFields,
  );
  const keepFieldFocus = useKeepFieldFocus(issue.id, !layoutControls.loading);
  // A field switched on in the editor counts at once.
  const { visibleFields } = layoutControls;
  const Frame = layoutControls.preview === "compact" ? PhonePreview : Fragment;
  const showRelations = visibleFields.has("relations");
  const showAttachments = visibleFields.has("attachments");

  const hasOpenModal = useHasOpenModal();
  const { openFullPage } = useIssueOpen(data.workspaceId);
  useFieldNav(hasOpenModal);

  const navigation = issueNavigation(
    navigationScope,
    issueRef === issue.id ? identifier : issueRef,
    layoutControls.editing,
  );
  useShortcut("k", () => navigation.previous?.(), {
    enabled: !!navigation.previous && !hasOpenModal,
  });
  useShortcut("j", () => navigation.next?.(), {
    enabled: !!navigation.next && !hasOpenModal,
  });

  const clipboard = useIssueClipboard(data.workspaceId, identifier);
  const menu = useIssueMenu({
    issue,
    data,
    layout: layoutControls,
    onDelete,
    onRefresh,
  });
  useShortcut("mod+.", clipboard.copyId, {
    enabled: !hasOpenModal,
    allowInEditable: true,
  });
  useShortcut("mod+shift+<", clipboard.copyLink, {
    enabled: !hasOpenModal,
    allowInEditable: true,
  });

  // Same target as the full-page action, just from the keyboard — leaves the
  // panel/dialog behind for the full page (its URL carries no `?issue=`,
  // so `IssuePeek` simply stops rendering it once there).
  useShortcut("o", () => openFullPage(identifier), {
    enabled: !hasOpenModal,
  });
  // Panel <-> large dialog, both ways — the same toggle as the header's
  // expand/collapse button, just from the keyboard. `onToggleExpanded` is
  // optional in the type only for callers that have nothing to toggle;
  // this component's one real caller (`IssuePeek`) always passes it.
  useShortcut("e", () => onToggleExpanded?.(), {
    enabled: !!onToggleExpanded && !hasOpenModal,
  });

  return (
    <Modal
      variant={isPanel ? "panel" : "dialog"}
      width={isPanel ? panelWidth : undefined}
      className={shellClass(isExpanded && !isPhone)}
    >
      <IssueDetailTopbar
        key={issue.id}
        mode={isPanel ? "panel" : "dialog"}
        title={issue.title}
        project={
          project
            ? {
                ...project,
                href: projectStartPath(data.workspaceId, project.slug),
              }
            : undefined
        }
        navigation={navigation}
        onClose={onClose}
        workspaceId={data.workspaceId}
        userId={data.me.id}
        onEditLayout={
          layoutControls.layout && !layoutControls.editing
            ? layoutControls.start
            : undefined
        }
        view={
          !isPhone
            ? {
                expanded: isExpanded,
                onToggle: onToggleExpanded,
                onOpenPage: () => openFullPage(identifier),
              }
            : undefined
        }
        identifier={identifier}
        clipboard={clipboard}
        menu={menu}
        share={
          issue.access.canShare
            ? {
                issueId: issue.id,
                shareUrl: issue.shareUrl,
                publicBlocked:
                  !project?.allowsPublicLinks || !!issue.archivedAt,
                members: data.members,
                me: data.me,
              }
            : undefined
        }
      />

      {/* Wraps whichever layout below so a loading switch has something to
          overlay without disturbing that layout's own flex sizing (the
          wrapper takes over the `flex: 1 1 auto` that `.body`/`.split`
          used to claim directly from `.modal`). */}
      <IssueArchivedNotice issue={issue} pick={menu.pick} />
      <IssuePrint issue={issue} data={data} />
      {/* Keyed by the issue: the panel stays mounted while the board or the
          prev/next arrows switch issues, and an open description or comment
          draft would otherwise carry over and be saved into the next issue
          (BARY-316). */}
      <ComposerSlotProvider key={`body-${issue.id}`} enabled={isPhone}>
        <div className={styles.contentWrap} {...keepFieldFocus}>
          {/* The narrow side panel shows everything stacked, in the order you'd
          read the issue: what it's about, how it's categorized, what was
          said about it. A second column there would just have produced a
          stack with a divider line.

          The large dialog has the width for two columns — there, just like
          on the full page, it stays content on the left, attributes on the
          right. */}
          <IssueLayoutEditBar
            compact={isPanel}
            controls={layoutControls}
            visibleFields={visibleFields}
            issue={issue}
            data={data}
          />
          {layoutControls.loading ? (
            <IssueBodySkeleton isPanel={isPanel} />
          ) : layoutControls.layout ? (
            <Frame>
              <CustomIssueBody
                // A version of its own: no tab selection carried over.
                key={layoutControls.variant}
                layout={layoutControls.layout}
                controls={layoutControls}
                issue={issue}
                data={data}
                identifier={identifier}
                visibleFields={visibleFields}
                stacked={isPanel || layoutControls.preview === "compact"}
                onPatch={onPatch}
                onComment={onComment}
                onRefresh={onRefresh}
              />
            </Frame>
          ) : isPanel ? (
            <IssueStackedBody
              issue={issue}
              data={data}
              identifier={identifier}
              visibleFields={visibleFields}
              isPhone={isPhone}
              onPatch={onPatch}
              onComment={onComment}
              onRefresh={onRefresh}
            />
          ) : (
            <div className={styles.split}>
              <div className={styles.main}>
                <IssueTitle
                  title={issue.title}
                  readOnly={!issue.access.canEdit}
                  onPatch={onPatch}
                />
                <IssueDescription
                  issueId={issue.id}
                  description={issue.description}
                  data={data}
                  readOnly={!issue.access.canEdit}
                  onPatch={onPatch}
                  onRefresh={onRefresh}
                />
                {showRelations && (
                  <IssueRelations
                    issue={issue}
                    data={data}
                    onRefresh={onRefresh}
                  />
                )}
                {showAttachments && (
                  <IssueAttachments
                    issueId={issue.id}
                    attachments={issue.attachments}
                    readOnly={!issue.access.canEdit}
                    onRefresh={onRefresh}
                  />
                )}
                <IssueComments
                  issueId={issue.id}
                  workspaceId={data.workspaceId}
                  identifier={identifier}
                  comments={issue.comments}
                  activity={issue.activity}
                  members={data.members}
                  me={data.me}
                  data={data}
                  canUpdateAnyComment={issue.access.canUpdateAnyComment}
                  canDeleteAnyComment={issue.access.canDeleteAnyComment}
                  onSubmit={onComment}
                  onRefresh={onRefresh}
                />
              </div>

              <IssueSidebar issue={issue} data={data} onPatch={onPatch} />
            </div>
          )}
          {/* Delayed via CSS, not skipped here: a switch that resolves fast
          (warm cache, quick connection) shouldn't flash a spinner at all —
          see the animation-delay in `issueDetail.module.scss`. */}
          {isLoading && (
            <div className={styles.loadingOverlay} aria-hidden="true">
              <Icon
                icon="lucide:loader-2"
                width={22}
                className={styles.loadingSpinner}
              />
            </div>
          )}
        </div>
      </ComposerSlotProvider>

      {/* At the panel's left edge, absolutely positioned above everything.
          Placed last in the markup, so it doesn't jump ahead of the header
          when tabbing — it's seen at its edge anyway, not at its position
          in the markup. */}
      {isPanel && (
        <Resizer
          className={styles.panelResizer}
          width={panelWidth}
          onChange={setPanelWidth}
          min={PANEL_MIN_W}
          max={PANEL_MAX_W}
          reset={PANEL_DEFAULT_W}
          label={t("actions.resizePanel")}
        />
      )}
    </Modal>
  );
}

/** The grey bars standing in for an issue's content. */
function IssueBodySkeleton({ isPanel }: { isPanel: boolean }) {
  return isPanel ? (
    <div className={styles.body} aria-busy="true">
      <div className={`${styles.shimmer} ${styles.shimmerTitle}`} />
      <div className={`${styles.shimmer} ${styles.shimmerBox}`} />
      <div className={styles.shimmer} />
      <div className={styles.shimmer} />
      <div className={`${styles.shimmer} ${styles.shimmerShort}`} />
    </div>
  ) : (
    <div className={styles.split} aria-busy="true">
      <div className={styles.main}>
        <div className={`${styles.shimmer} ${styles.shimmerTitle}`} />
        <div className={styles.shimmer} />
        <div className={`${styles.shimmer} ${styles.shimmerShort}`} />
      </div>
      <aside className={styles.sidebar}>
        <div className={styles.shimmer} />
        <div className={styles.shimmer} />
        <div className={styles.shimmer} />
      </aside>
    </div>
  );
}

/**
 * Placeholder while the issue is still loading. Renders the same shell, so
 * the panel doesn't change size once the data arrives.
 */
export function IssueDetailSkeleton({
  isExpanded = false,
  onClose,
  navigation,
}: {
  isExpanded?: boolean;
  navigation: ReturnType<typeof issueNavigation>;
  onClose: () => void;
}) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const isPanel = !isExpanded || isPhone;

  return (
    <Modal
      variant={isPanel ? "panel" : "dialog"}
      width={isPanel ? PANEL_DEFAULT_W : undefined}
      className={shellClass(isExpanded && !isPhone)}
      aria-busy="true"
    >
      <IssueTopbar
        mode={isPanel ? "panel" : "dialog"}
        identifier="…"
        navigation={navigation}
      >
        <CloseIssueButton onClose={onClose} />
      </IssueTopbar>
      <IssueBodySkeleton isPanel={isPanel} />
    </Modal>
  );
}

/**
 * A link can point to a deleted issue — this is shown then instead of an
 * eternal loading state.
 */
export function IssueDetailMissing({
  isExpanded = false,
  onClose,
  navigation,
}: {
  isExpanded?: boolean;
  navigation: ReturnType<typeof issueNavigation>;
  onClose: () => void;
}) {
  const t = useTranslations();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const isPanel = !isExpanded || isPhone;

  return (
    <Modal
      variant={isPanel ? "panel" : "dialog"}
      width={isPanel ? PANEL_DEFAULT_W : undefined}
      className={shellClass(isExpanded && !isPhone)}
    >
      <IssueTopbar
        mode={isPanel ? "panel" : "dialog"}
        identifier="—"
        navigation={navigation}
      >
        <CloseIssueButton onClose={onClose} />
      </IssueTopbar>
      <div className={styles.missing}>
        <EmptyState
          icon={<Icon icon="lucide:file-question" width={32} />}
          title={t("empty.issueNotFound")}
          description={t("empty.issueNotFoundHint")}
        />
      </div>
    </Modal>
  );
}
