"use client";

import { useTranslations } from "next-intl";
import { Fragment, useEffect, useState } from "react";
import {
  carryIssueOrigin,
  currentEntry,
  ISSUE_ORIGIN_EVENT,
  type IssueOriginEventDetail,
} from "@/features/issues/navigation/IssueOriginTracker";
import { issuePath } from "@/features/issues/navigation/issue-links";
import {
  expectIssueOrigin,
  type IssueOrigin,
  issueOnPage,
  issueOrigin,
  originBehind,
  originPlace,
} from "@/features/issues/navigation/issue-origin";
import {
  issueNavigation,
  projectIssueOptions,
} from "@/features/issues/navigation/issue-switcher";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import { useRouter } from "@/i18n/navigation";
import { useHasOpenModal } from "@/lib/context";
import type { PMDoc } from "@/lib/richtext/types";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { COMPACT_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { IssueDetail, Project } from "@/types";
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
import { IssueSidebar, PAGE_SIDEBAR_W } from "./components/IssueSidebar";
import { IssueTitle } from "./components/IssueTitle";
import { ComposerSlotProvider } from "./composerSlot";
import { useFieldNav } from "./IssueDetailView";
import { IssueStackedBody } from "./IssueStackedBody";
import styles from "./issueDetail.module.scss";
import { IssuePrint } from "./print/IssuePrint";
import { useIssueMenu } from "./useIssueMenu";

interface IssueDetailPageViewProps {
  issue: IssueDetail;
  /** Resolved because the header needs it — `null` if it's missing. */
  project: Project | null;
  data: IssueComposerData;
  /** Target of the back arrow and the project step in the breadcrumb path. */
  backHref: string;
  onPatch: (patch: IssuePatch) => void | Promise<void>;
  onComment: (body: PMDoc) => Promise<void>;
  onDelete: () => void;
  /** Refetches the issue — for attachments that are written past the hook. */
  onRefresh: () => Promise<void>;
  /** The project's layout as the server loaded it. */
  initialLayout?: Parameters<typeof useIssueLayout>[2];
}

/**
 * Pure rendering of the full page — everything that writes comes in as a
 * callback.
 *
 * The layout matches the large dialog's (content on the left, attributes on
 * the right, each column scrolling on its own), the header doesn't: instead
 * of a title and a cross, it shows the breadcrumb path that led here and
 * leads back. A page isn't closed, it's left.
 */
export function IssueDetailPageView({
  issue,
  project,
  data,
  backHref,
  onPatch,
  onComment,
  onDelete,
  onRefresh,
  initialLayout,
}: IssueDetailPageViewProps) {
  const t = useTranslations();
  const router = useRouter();
  // A phone or tablet has no room for two columns: the page then looks like the side
  // panel does on a desktop — one column, the attribute bar under the title.
  const isPhone = useMediaQuery(COMPACT_QUERY);
  // The server doesn't know the width and renders the two columns. A narrow
  // screen keeps that out of sight until it has its one column (CSS).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const identifier = `${project?.prefix ?? "?"}-${issue.key}`;
  // The view this issue was opened from (dashboard, list or board with its
  // filters, inbox, another issue), kept for this history entry. Read after
  // mount: it lives in the browser session, not on the server. The tracker
  // sits above this page, so its effect runs after this one: it announces
  // the entry once it knows it.
  const [origin, setOrigin] = useState<IssueOrigin | null>(null);
  useEffect(() => {
    setOrigin(issueOrigin(currentEntry(), identifier));
    const onOrigin = (event: Event) => {
      const { entry } = (event as CustomEvent<IssueOriginEventDetail>).detail;
      setOrigin(issueOrigin(entry, identifier));
    };
    window.addEventListener(ISSUE_ORIGIN_EVENT, onOrigin);
    return () => window.removeEventListener(ISSUE_ORIGIN_EVENT, onOrigin);
  }, [identifier]);
  // Field visibility (BARY-31) is a per-project setting.
  // Without a side column (`isPhone`, tablets included) it is the phone's
  // version of the view.
  const layoutControls = useIssueLayout(
    issue.project,
    isPhone ? "compact" : "wide",
    initialLayout,
    project?.hiddenDetailFields,
    data.customFields,
  );
  // A field switched on in the editor counts at once.
  const { visibleFields } = layoutControls;
  const Frame = layoutControls.preview === "compact" ? PhonePreview : Fragment;
  const showRelations = visibleFields.has("relations");
  const showAttachments = visibleFields.has("attachments");
  const place = origin ? originPlace(origin.href) : null;
  const backLabel = place
    ? place.kind === "issue"
      ? t("nav.backToIssue", { ref: place.ref })
      : place.kind === "other"
        ? t("issues.back")
        : t(`nav.backTo_${place.kind}`)
    : project
      ? t("nav.backToProject", { name: project.name })
      : t("nav.backToWorkspace");

  const hasOpenModal = useHasOpenModal();
  useFieldNav(hasOpenModal);

  const navigation = issueNavigation(
    {
      options: projectIssueOptions(
        data.searchIssues,
        issue.project,
        project?.prefix ?? "?",
      ),
      select: (next) => {
        // In place: stepping through the list is one place in the browser's
        // history, so its back (and the arrow) still lead to the list.
        carryIssueOrigin(identifier, next, { inPlace: true });
        router.replace(issuePath(data.workspaceId, next));
      },
    },
    identifier,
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
    page: true,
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

  return (
    <article
      data-settling={!mounted || undefined}
      className={styles.page}
      // The add-widget panel moves the page aside instead of covering it.
      data-issue-page
    >
      <IssueDetailTopbar
        key={issue.id}
        mode="page"
        title={issue.title}
        project={project ? { ...project, href: backHref } : undefined}
        back={{
          href: origin?.href ?? backHref,
          label: backLabel,
          // Back to where it was opened from: the browser's own back while
          // the entry before this one is that place (its scroll position and
          // state come back), else a fresh visit.
          go: () => {
            if (!origin) return router.push(backHref);
            if (origin.native) return router.back();
            // A fresh visit: an issue page there keeps its own way back.
            const target = issueOnPage(origin.href);
            if (target) expectIssueOrigin(target, originBehind(origin));
            router.push(origin.href);
          },
        }}
        navigation={navigation}
        workspaceId={data.workspaceId}
        userId={data.me.id}
        onEditLayout={
          layoutControls.layout && !layoutControls.editing
            ? layoutControls.start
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

      <IssueArchivedNotice issue={issue} pick={menu.pick} />
      <IssuePrint issue={issue} data={data} />
      <IssueLayoutEditBar
        controls={layoutControls}
        visibleFields={visibleFields}
        issue={issue}
        data={data}
      />
      {layoutControls.loading ? null : layoutControls.layout ? (
        <ComposerSlotProvider enabled={isPhone}>
          <Frame>
            <CustomIssueBody
              key={layoutControls.variant}
              layout={layoutControls.layout}
              controls={layoutControls}
              issue={issue}
              data={data}
              identifier={identifier}
              visibleFields={visibleFields}
              stacked={isPhone || layoutControls.preview === "compact"}
              sidebarWidth={PAGE_SIDEBAR_W}
              onPatch={onPatch}
              onComment={onComment}
              onRefresh={onRefresh}
            />
          </Frame>
        </ComposerSlotProvider>
      ) : isPhone ? (
        <ComposerSlotProvider enabled>
          <IssueStackedBody
            issue={issue}
            data={data}
            identifier={identifier}
            visibleFields={visibleFields}
            isPhone={false}
            onPatch={onPatch}
            onComment={onComment}
            onRefresh={onRefresh}
          />
        </ComposerSlotProvider>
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
              <IssueRelations issue={issue} data={data} onRefresh={onRefresh} />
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

          <IssueSidebar
            issue={issue}
            data={data}
            defaultWidth={PAGE_SIDEBAR_W}
            onPatch={onPatch}
          />
        </div>
      )}
    </article>
  );
}
