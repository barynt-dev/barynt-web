"use client";

import { Icon } from "@iconify/react";
import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Popover } from "@/components/ui/atoms/Popover/Popover";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  isBrowserClick,
  issuePath,
  useIssueOpen,
} from "@/features/issues/navigation/issue-links";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { useModal } from "@/lib/context";
import { useUI } from "@/lib/ui-store";
import type { User } from "@/types";
import { IssueSharePanel } from "./IssueSharePanel";
import styles from "./issueTopbar.module.scss";
import { ShareIssueModal, type ShareIssueView } from "./ShareIssueModal";

interface OpenPageButtonProps {
  workspaceId: string;
  identifier: string;
}

/**
 * Leads from the panel and dialog to the issue's full page — by default in a
 * new tab of Barynt's own, so the view behind the panel (filters, scroll
 * position) stays as it was. Each person can pick a browser tab or the same
 * tab instead (`issuePageOpenMode`).
 *
 * A link, not a button: the `href` keeps middle click and "open link in new
 * tab" working untouched; only the plain left click is taken over
 * (`openFullPage`). Appearance and dimensions come from the topbar — the
 * same as the ghost buttons next to it.
 */
export function OpenPageButton({
  workspaceId,
  identifier,
}: OpenPageButtonProps) {
  const t = useTranslations();
  const label = t("actions.openPage");
  const { openFullPage } = useIssueOpen(workspaceId);

  return (
    <Link
      href={issuePath(workspaceId, identifier)}
      className={styles.link}
      onClick={(event) => {
        if (isBrowserClick(event)) return;
        event.preventDefault();
        openFullPage(identifier);
      }}
      aria-label={label}
      title={label}
    >
      <Icon icon="lucide:maximize-2" aria-hidden="true" />
    </Link>
  );
}

/** What the share dialog needs — given only where `issue.access.canShare`. */
interface ShareOptions {
  issueId: string;
  /** Ready-made URL from the server — `null` while sharing is off. */
  shareUrl: string | null;
  members: User[];
  me: { id: string };
}

interface IssueActionsMenuProps {
  identifier: string;
  clipboard: ReturnType<typeof useIssueClipboard>;
  onDelete: () => void;
  /** `issue.access.canDelete` — without `issue.delete.any`/`.own` there is no delete entry. */
  canDelete: boolean;
  /** Available with `issue.share.manage`. */
  share?: ShareOptions;
}

/** The menu and the keyboard shortcuts copy the same canonical issue link. */
export function useIssueClipboard(workspaceId: string, identifier: string) {
  const locale = useLocale() as Locale;
  const t = useTranslations("toast");
  const { toast } = useUI();

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(message);
    } catch {
      toast(t("copyFailed"));
    }
  };

  const getLink = () => {
    const path = getPathname({
      href: issuePath(workspaceId, identifier),
      locale,
    });
    return new URL(path, window.location.origin).href;
  };

  return {
    getLink,
    copyId: () => copy(identifier, t("copiedId", { id: identifier })),
    copyLink: () => copy(getLink(), t("copiedLink")),
  };
}

function IssueShareMenu({
  children,
  onVisibilityChange,
}: {
  children: (close: () => void) => ReactNode;
  onVisibilityChange: (visible: boolean) => void;
}) {
  const t = useTranslations("share");
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = t("menu");

  // Use the rendered trigger as the source of truth for the overflow entry.
  useLayoutEffect(() => {
    const button = trigger.current;
    if (!button) return;
    const syncVisibility = () => {
      const visible = button.getClientRects().length > 0;
      onVisibilityChange(visible);
      if (!visible) setOpen(false);
    };
    syncVisibility();
    const observer = new ResizeObserver(syncVisibility);
    observer.observe(button);
    return () => observer.disconnect();
  }, [onVisibilityChange]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        data-low-priority
        icon={<Icon icon="lucide:share-2" aria-hidden="true" />}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen(!open)}
      />
      <Popover
        anchorRef={trigger}
        portalRoot={trigger.current?.closest<HTMLElement>(
          '[role="dialog"][aria-modal="true"]',
        )}
        open={open}
        onClose={close}
        align="end"
        width={448}
        title={label}
      >
        {open && children(close)}
      </Popover>
    </>
  );
}

export function IssueActionsMenu({
  identifier,
  clipboard,
  onDelete,
  canDelete,
  share,
}: IssueActionsMenuProps) {
  const t = useTranslations();
  const { openModal } = useModal();
  const serverShareUrl = share?.shareUrl ?? null;
  const [shareUrl, setShareUrl] = useState(serverShareUrl);
  const [shareButtonVisible, setShareButtonVisible] = useState(false);
  useEffect(() => {
    setShareUrl(serverShareUrl);
  }, [serverShareUrl]);

  const items = [
    {
      value: "copyLink",
      label: t("actions.copyLink"),
      icon: <Icon icon="lucide:link" width={15} />,
    },
    {
      value: "copyId",
      label: t("issueWidgets.copyId", { id: identifier }),
      icon: <Icon icon="lucide:copy" width={15} />,
    },
    ...(!shareButtonVisible
      ? [
          {
            value: "share",
            label: t("share.trigger"),
            icon: <Icon icon="lucide:share-2" width={15} />,
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            value: "delete",
            label: t("actions.deleteIssue"),
            icon: <Icon icon="lucide:trash-2" width={15} />,
          },
        ]
      : []),
  ];

  const openShare = (view: ShareIssueView, url: string | null = null) => {
    if (!share) return;
    openModal(
      ({ close }) => (
        <ShareIssueModal
          issueId={share.issueId}
          shareUrl={url}
          members={share.members}
          me={share.me}
          close={close}
          view={view}
          onShareUrlChange={setShareUrl}
        />
      ),
      {
        label: t(
          view === "people" ? "share.peopleTitle" : "share.byEmailTitle",
        ),
      },
    );
  };

  const sharePanel = (close: () => void, floating: boolean) => (
    <IssueSharePanel
      internalUrl={clipboard.getLink()}
      issueId={share?.issueId}
      shareUrl={shareUrl}
      onShareUrlChange={setShareUrl}
      onClose={floating ? close : undefined}
      onPeople={
        share?.members.some((member) => member.id !== share.me.id)
          ? () => {
              close();
              openShare("people");
            }
          : undefined
      }
      onEmail={
        share
          ? (url) => {
              close();
              openShare("email", url);
            }
          : undefined
      }
    />
  );

  const openShareOverview = () => {
    openModal(
      ({ close }) => (
        <Modal width={480}>
          <ModalHeader
            title={t("share.menu")}
            onClose={close}
            closeLabel={t("actions.close")}
          />
          <ModalBody>{sharePanel(close, false)}</ModalBody>
        </Modal>
      ),
      { label: t("share.menu") },
    );
  };

  return (
    <div className={styles.issueActions}>
      <IssueShareMenu onVisibilityChange={setShareButtonVisible}>
        {(close) => sharePanel(close, true)}
      </IssueShareMenu>
      <InlinePicker
        width={260}
        align="end"
        trigger={
          <Button
            variant="ghost"
            size="sm"
            icon={<Icon icon="lucide:more-horizontal" width={16} />}
            aria-label={t("actions.moreActions")}
            title={t("actions.moreActions")}
          />
        }
      >
        {(close) => (
          <SelectMenu
            items={items}
            value={null}
            onPick={(value) => {
              close();
              if (value === "copyLink") void clipboard.copyLink();
              else if (value === "copyId") void clipboard.copyId();
              else if (value === "share") openShareOverview();
              else if (value === "delete") onDelete();
            }}
            onClose={close}
          />
        )}
      </InlinePicker>
    </div>
  );
}
