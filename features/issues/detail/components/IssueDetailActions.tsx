"use client";

import { Icon } from "@iconify/react";
import { useLocale, useTranslations } from "next-intl";
import {
  Fragment,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Popover } from "@/components/ui/atoms/Popover/Popover";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  isBrowserClick,
  issuePath,
} from "@/features/issues/navigation/issue-links";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { useModal } from "@/lib/context";
import { useUI } from "@/lib/ui-store";
import type { DragPointer } from "@/lib/utils/pointerDrag";
import { useLongPress } from "@/lib/utils/useLongPress";
import type { User } from "@/types";
import {
  groupTopbarAction,
  isTopbarAction,
  isTopbarDecoration,
  isTopbarGroup,
  moveTopbarItem,
  type TopbarAction,
  type TopbarItem,
  type TopbarLayout,
  type TopbarZone,
  ungroupTopbarActions,
  useIssueTopbarPreferences,
} from "../issue-topbar-preferences";
import { IssueSharePanel } from "./IssueSharePanel";
import { IssueSwitcher } from "./IssueSwitcher";
import type { IssueTopbarProps } from "./IssueTopbar";
import { IssueTopbarSettings } from "./IssueTopbarSettings";
import styles from "./issueTopbar.module.scss";
import settingsStyles from "./issueTopbarSettings.module.scss";
import { ShareIssueModal, type ShareIssueView } from "./ShareIssueModal";
import { useTopbarDrag } from "./useTopbarDrag";

interface OpenPageButtonProps {
  workspaceId: string;
  identifier: string;
  onOpen: () => void;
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
function OpenPageButton({
  workspaceId,
  identifier,
  onOpen,
}: OpenPageButtonProps) {
  const t = useTranslations();
  const label = t("actions.openPage");

  return (
    <Link
      href={issuePath(workspaceId, identifier)}
      className={styles.link}
      onClick={(event) => {
        if (isBrowserClick(event)) return;
        event.preventDefault();
        onOpen();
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

interface IssueDetailTopbarProps
  extends Pick<IssueTopbarProps, "mode" | "back" | "project" | "navigation"> {
  title: string;
  onClose?: () => void;
  identifier: string;
  workspaceId: string;
  userId: string;
  onEditLayout?: () => void;
  view?: {
    expanded: boolean;
    onToggle?: () => void;
    onOpenPage: () => void;
  };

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
    copyTitle: (title: string) => copy(title, t("copiedTitle")),
    copyId: () => copy(identifier, t("copiedId", { id: identifier })),
    copyLink: () => copy(getLink(), t("copiedLink")),
  };
}

function IssueShareMenu({
  children,
}: {
  children: (close: () => void) => ReactNode;
}) {
  const t = useTranslations("share");
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = t("menu");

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

export function IssueDetailTopbar({
  mode,
  title,
  back,
  project,
  navigation,
  onClose,
  identifier,
  workspaceId,
  userId,
  view,
  onEditLayout,
  clipboard,
  onDelete,
  canDelete,
  share,
}: IssueDetailTopbarProps) {
  const t = useTranslations();
  const router = useRouter();
  const { openModal } = useModal();
  const serverShareUrl = share?.shareUrl ?? null;
  const [shareUrl, setShareUrl] = useState(serverShareUrl);
  const actionGroup = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const overflowDrop = useRef<HTMLUListElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const [moreMode, setMoreMode] = useState<"menu" | "drop" | null>(null);
  const [overflowSwitcher, setOverflowSwitcher] = useState(false);
  const [capacity, setCapacity] = useState({
    width: 480,
    button: 32,
    shareFits: true,
  });
  const { layout, save } = useIssueTopbarPreferences(userId);
  const [customizing, setCustomizing] = useState(false);
  const [history, setHistory] = useState<TopbarLayout[]>([]);
  const apply = (next: TopbarLayout) => {
    if (JSON.stringify(next) === JSON.stringify(layout)) return;
    if (customizing) setHistory((previous) => [...previous, layout]);
    save(next);
  };
  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    save(previous);
  };
  const move = (
    item: TopbarItem,
    zone: TopbarZone,
    before?: TopbarItem,
    at?: number,
  ) => apply(moveTopbarItem(layout, item, zone, before, at));
  const drag = useTopbarDrag(
    actionGroup,
    overflowDrop,
    editor,
    styles.actionGhost,
    move,
    (item, target) => apply(groupTopbarAction(layout, item, target)),
    (open) => setMoreMode(open ? "drop" : null),
  );
  const held = useRef<{
    pointer: DragPointer;
    item: TopbarItem;
    source: HTMLElement;
  } | null>(null);
  const press = useLongPress(
    () => {
      const current = held.current;
      if (current?.source.isConnected)
        drag(current.pointer, current.item, current.source, true);
    },
    { mouse: true },
  );
  useEffect(() => {
    setShareUrl(serverShareUrl);
  }, [serverShareUrl]);

  useLayoutEffect(() => {
    const surface = track.current;
    const bar = actionGroup.current;
    if (!surface || !bar) return;
    const measure = () => {
      const css = getComputedStyle(bar);
      const button = moreButton.current?.getBoundingClientRect().width || 32;
      const width = surface.clientWidth;
      const shareFits =
        css.getPropertyValue("--issue-topbar-share-fits").trim() !== "0";
      setCapacity((current) =>
        current.width === width &&
        current.button === button &&
        current.shareFits === shareFits
          ? current
          : { width, button, shareFits },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);

  const projectHref = project?.href;
  const actions: Record<
    TopbarAction,
    {
      label: string;
      icon: string;
      run?: () => void;
      available?: boolean;
      render?: () => ReactNode;
    }
  > = {
    back: {
      label: back?.label ?? t("issues.back"),
      icon: "lucide:arrow-left",
      run:
        back && ("href" in back ? () => router.push(back.href) : back.onClick),
      render:
        back && "href" in back
          ? () => (
              <Link
                className={styles.link}
                href={back.href}
                aria-label={back.label}
                title={back.label}
              >
                <Icon icon="lucide:arrow-left" aria-hidden="true" />
              </Link>
            )
          : undefined,
    },
    project: {
      label: project?.name ?? t("issueTopbar.project"),
      icon: "lucide:folder",
      run: projectHref ? () => router.push(projectHref) : undefined,
      available: !!project,
      render:
        project &&
        (() => {
          const content = (
            <>
              <span aria-hidden="true">
                <Avatar
                  avatar={{
                    name: project.name,
                    color: project.color,
                    image: project.avatarUrl ?? undefined,
                  }}
                  shape="square"
                  size={18}
                />
              </span>
              <span className={styles.projectName}>{project.name}</span>
            </>
          );
          return project.href ? (
            <Link
              className={styles.project}
              href={project.href}
              aria-label={project.name}
              title={project.name}
            >
              {content}
            </Link>
          ) : (
            <span className={styles.project}>{content}</span>
          );
        }),
    },
    identifier: {
      label: t("issueWidgets.copyId", { id: identifier }),
      icon: "lucide:hash",
      run: clipboard.copyId,
      render: () => (
        <button
          type="button"
          className={`${styles.identifier} ${styles.copyId}`}
          aria-label={t("issueWidgets.copyId", { id: identifier })}
          onClick={clipboard.copyId}
        >
          <span className={styles.identifierText}>{identifier}</span>
          <Icon
            className={styles.copyIcon}
            icon="lucide:copy"
            aria-hidden="true"
          />
        </button>
      ),
    },
    title: {
      label: t("issueTopbar.copyTitle"),
      icon: "lucide:type",
      run: title ? () => clipboard.copyTitle(title) : undefined,
      render: () => (
        <button
          type="button"
          className={styles.inlineTitle}
          title={title}
          aria-label={t("issueTopbar.copyTitle")}
          onClick={() => clipboard.copyTitle(title)}
        >
          {title}
        </button>
      ),
    },
    previous: {
      label: t("actions.previousIssue"),
      icon: "lucide:chevron-up",
      run: navigation?.previous,
      available: !!navigation,
    },
    next: {
      label: t("actions.nextIssue"),
      icon: "lucide:chevron-down",
      run: navigation?.next,
      available: !!navigation,
    },
    switcher: {
      label: t("issueSwitcher.open"),
      icon: "lucide:list-filter",
      available: mode !== "panel" && !!navigation?.options.length,
      run:
        mode !== "panel" && navigation?.options.length && !navigation.disabled
          ? () => setOverflowSwitcher(true)
          : undefined,
      render: navigation && (() => <IssueSwitcher {...navigation} />),
    },
    more: {
      label: t("actions.moreActions"),
      icon: "lucide:more-horizontal",
      available: true,
    },
    copyLink: {
      label: t("actions.copyLink"),
      icon: "lucide:link",
      run: clipboard.copyLink,
    },
    copyId: {
      label: t("issueWidgets.copyId", { id: identifier }),
      icon: "lucide:copy",
      run: clipboard.copyId,
    },
    viewMode: {
      label: t(view?.expanded ? "actions.collapse" : "actions.expand"),
      icon: view?.expanded ? "lucide:panel-right" : "lucide:app-window",
      run: view?.onToggle,
    },
    openPage: {
      label: t("actions.openPage"),
      icon: "lucide:maximize-2",
      run: view?.onOpenPage,
    },
    editLayout: {
      label: t("issueLayout.edit"),
      icon: "lucide:layout-dashboard",
      run: onEditLayout,
    },
    share: {
      label: t("share.trigger"),
      icon: "lucide:share-2",
      run: openShareOverview,
    },
  };
  const available = layout.bar.filter(({ id }) =>
    isTopbarGroup(id)
      ? layout.groups[id]?.some((member) => actions[member].run)
      : isTopbarAction(id) && (actions[id].available ?? !!actions[id].run),
  );
  const moreAlign =
    (layout.bar.find(({ id }) => id === "more")?.at ?? 1) < 0.5
      ? "start"
      : "end";
  const visible = new Set<TopbarItem>(["more"]);
  const button = capacity.button + 2;
  let room = capacity.width - button;

  const preferenceOrder = available.map(({ id }) => id);
  const preferred = preferenceOrder.indexOf(layout.preferred ?? "more");
  if (layout.preferred && preferred > 0)
    preferenceOrder.unshift(...preferenceOrder.splice(preferred, 1));
  for (const id of preferenceOrder) {
    if (id === "more" || (!capacity.shareFits && id === "share")) continue;
    const cost =
      id === "project"
        ? 22
        : id === "identifier"
          ? Math.max(38, identifier.length * 7) + 2
          : button;
    if (cost > room) continue;
    visible.add(id);
    room -= cost;
  }

  const toolbar = layout.bar.filter(({ id }) => {
    if (visible.has(id)) return true;
    if (!isTopbarDecoration(id)) return false;
    const cost = id.startsWith("space:") ? 16 : 10;
    if (cost > room) return false;
    room -= cost;
    return true;
  });
  const parked = [
    ...available.flatMap(({ id }) =>
      visible.has(id)
        ? []
        : isTopbarAction(id)
          ? [id]
          : isTopbarGroup(id)
            ? (layout.groups[id] ?? [])
            : [],
    ),
    ...layout.overflow,
  ];

  const paletteItems = [
    ...new Set<TopbarItem>([
      ...parked,
      ...Object.values(layout.groups).flatMap((members) => members ?? []),
      "divider:preview",
      "space:preview",
    ]),
  ];
  const menuItems = (ids: readonly TopbarAction[]) => {
    const seen = new Set<TopbarAction>();
    return ids.flatMap((id) => {
      // The toolbar can show the ID as text and as a separate copy icon,
      // but those two controls offer the same command in a menu.
      const command = id === "identifier" ? "copyId" : id;
      if (!actions[id].run || seen.has(command)) return [];
      seen.add(command);
      return [
        {
          value: id,
          label: actions[id].label,
          icon: <Icon icon={actions[id].icon} width={15} />,
        },
      ];
    });
  };

  const items = [
    ...menuItems(parked),
    {
      value: "customize",
      label: t("issueTopbar.menu"),
      icon: <Icon icon="lucide:sliders-horizontal" width={15} />,
    },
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

  function openShareOverview() {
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
  }

  const focusMore = () => {
    moreButton.current?.focus({ preventScroll: true });
  };

  const closeEditor = () => {
    setCustomizing(false);
    requestAnimationFrame(focusMore);
  };

  const itemName = (id: TopbarItem) => {
    if (isTopbarAction(id)) {
      if (id === "title") return t("issueTopbar.issueTitle");
      if (id === "identifier") return identifier;
      return actions[id].label;
    }
    if (isTopbarGroup(id)) {
      return t("issueTopbar.group", {
        actions: (layout.groups[id] ?? [])
          .map((member) => actions[member].label)
          .join(", "),
      });
    }
    return t(
      id.startsWith("space:") ? "issueTopbar.space" : "issueTopbar.divider",
    );
  };

  const renderRemoveItem = (id: TopbarItem, index: number) => {
    const removeLabel = t("issueTopbar.removeItem", { item: itemName(id) });
    return (
      <button
        type="button"
        data-topbar-remove
        className={styles.removeItem}
        aria-label={removeLabel}
        title={removeLabel}
        onClick={() => {
          const next = toolbar[index + 1]?.id ?? toolbar[index - 1]?.id;
          move(id, "overflow");
          requestAnimationFrame(() => {
            const control = next
              ? track.current?.querySelector<HTMLElement>(
                  `[data-topbar-item="${next}"] > :is(button, a):not([data-topbar-remove])`,
                )
              : undefined;
            (control ?? moreButton.current)?.focus({ preventScroll: true });
          });
        }}
      >
        <Icon icon="lucide:x" width={10} aria-hidden="true" />
      </button>
    );
  };

  const renderItem = (id: TopbarItem, at: number) => {
    if (isTopbarDecoration(id)) {
      return (
        <span
          key={id}
          className={
            id.startsWith("space:") ? styles.actionSpace : styles.actionDivider
          }
          title={t("issueTopbar.hold")}
          aria-hidden="true"
        />
      );
    }
    if (id === "more") {
      return (
        <Button
          key={id}
          ref={moreButton}
          type="button"
          variant="ghost"
          size="sm"
          data-issue-more
          icon={<Icon icon="lucide:more-horizontal" aria-hidden="true" />}
          aria-label={t("actions.moreActions")}
          aria-haspopup="dialog"
          aria-expanded={moreMode !== null}
          title={t("actions.moreActions")}
          onClick={() => {
            setCustomizing(false);
            setMoreMode(moreMode ? null : "menu");
          }}
        />
      );
    }
    if (isTopbarGroup(id)) {
      const members = layout.groups[id] ?? [];
      const label = itemName(id);
      return (
        <InlinePicker
          key={id}
          width={250}
          align={at < 0.5 ? "start" : "end"}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<Icon icon="lucide:layers-2" aria-hidden="true" />}
              aria-label={label}
              aria-haspopup="dialog"
              title={label}
            />
          }
        >
          {(close) => (
            <SelectMenu
              items={menuItems(members)}
              value={null}
              onClose={close}
              onPick={(value) => {
                close();
                actionGroup.current
                  ?.querySelector<HTMLElement>(
                    `[data-topbar-item="${id}"] button`,
                  )
                  ?.focus({ preventScroll: true });
                if (isTopbarAction(value)) actions[value].run?.();
              }}
            />
          )}
        </InlinePicker>
      );
    }
    if (id === "share") {
      return (
        <IssueShareMenu key={id}>
          {(close) => sharePanel(close, true)}
        </IssueShareMenu>
      );
    }
    if (id === "openPage" && view) {
      return (
        <OpenPageButton
          key={id}
          workspaceId={workspaceId}
          identifier={identifier}
          onOpen={view.onOpenPage}
        />
      );
    }
    const { label, icon, run, render } = actions[id];
    if (render) return <Fragment key={id}>{render()}</Fragment>;
    return (
      <Button
        key={id}
        type="button"
        variant="ghost"
        size="sm"
        icon={<Icon icon={icon} width={15} aria-hidden="true" />}
        aria-label={label}
        title={label}
        aria-disabled={!run || undefined}
        onClick={run}
      >
        {id === "editLayout" && <span className={styles.label}>{label}</span>}
      </Button>
    );
  };
  return (
    <header className={styles.header} data-issue-topbar={mode}>
      <div ref={actionGroup} className={`${styles.bar} ${styles.issueActions}`}>
        {/* biome-ignore lint/a11y/useSemanticElements: Toolbar actions are a group of commands, outside any form. */}
        <div
          role="group"
          aria-label={t("issueTopbar.title")}
          ref={track}
          className={styles.track}
          data-topbar-zone="bar"
          data-customizing={customizing || undefined}
          onPointerDown={(event) => {
            press.onPointerDownCapture();
            if (
              !event.isPrimary ||
              event.button !== 0 ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            const target = event.target as Element;
            if (target.closest("[data-topbar-remove]")) return;
            const source = target.closest<HTMLElement>("[data-topbar-item]");
            const item = source?.dataset.topbarItem as TopbarItem | undefined;
            if (!source || !item || !event.currentTarget.contains(source))
              return;
            if (customizing) {
              drag(event, item, source);
              return;
            }
            held.current = {
              pointer: {
                pointerId: event.pointerId,
                pointerType: event.pointerType,
                clientX: event.clientX,
                clientY: event.clientY,
              },
              item,
              source,
            };
            press.onPointerDown(event);
          }}
          onPointerMove={press.onPointerMove}
          onPointerUp={press.onPointerUp}
          onPointerCancel={press.onPointerCancel}
          onPointerLeave={press.onPointerCancel}
          onClickCapture={(event) => {
            const target = event.target as Element;
            if (target.closest("[data-topbar-remove]")) return;
            if (customizing && target.closest("[data-topbar-item]")) {
              event.preventDefault();
              event.stopPropagation();
            } else if (event.detail > 0) press.onClickCapture(event);
          }}
          onContextMenu={press.onContextMenu}
          onDragStart={(event) => event.preventDefault()}
        >
          {toolbar.map(({ id, at }, index) => {
            const previous = toolbar[index - 1]?.at ?? 0;
            return (
              <Fragment key={id}>
                <span
                  className={styles.elasticGap}
                  data-topbar-gap
                  data-from={previous}
                  data-to={at}
                  style={{ flexGrow: (at - previous) * 100 }}
                  aria-hidden="true"
                />
                <div
                  className={styles.trackItem}
                  data-topbar-item={id}
                  data-topbar-anchor={at}
                >
                  {renderItem(id, at)}
                  {customizing && id !== "more" && renderRemoveItem(id, index)}
                </div>
              </Fragment>
            );
          })}
          <span
            className={styles.elasticGap}
            data-topbar-gap
            data-from={toolbar.at(-1)?.at ?? 0}
            data-to={1}
            style={{ flexGrow: (1 - (toolbar.at(-1)?.at ?? 0)) * 100 }}
            aria-hidden="true"
          />
        </div>
        {customizing && (
          <div className={styles.previewItems} aria-hidden="true" inert>
            {paletteItems.map((id) => (
              <div
                key={id}
                className={styles.trackItem}
                data-topbar-preview-item={id}
              >
                {renderItem(id, 1)}
              </div>
            ))}
          </div>
        )}
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={styles.fixedClose}
            data-issue-fixed-close
            icon={<Icon icon="lucide:x" aria-hidden="true" />}
            aria-label={t("actions.close")}
            title={t("actions.close")}
            onClick={onClose}
          />
        )}
        <Popover
          anchorRef={actionGroup}
          portalRoot={actionGroup.current?.closest<HTMLElement>(
            '[role="dialog"][aria-modal="true"]',
          )}
          open={customizing}
          onClose={closeEditor}
          align="end"
          floatingOnPhone
          className={settingsStyles.popup}
        >
          <IssueTopbarSettings
            editorRef={editor}
            layout={layout}
            parked={parked}
            actions={{
              ...actions,
              back: { ...actions.back, label: t("issues.back") },
              project: { ...actions.project, label: t("issueTopbar.project") },
              identifier: {
                ...actions.identifier,
                label: t("issueTopbar.identifier"),
              },
              title: { ...actions.title, label: t("issueTopbar.issueTitle") },
              viewMode: {
                label: t("issueTopbar.viewMode"),
                icon: "lucide:panel-right",
              },
              editLayout: {
                label: t("issueTopbar.issueLayout"),
                icon: actions.editLayout.icon,
              },
              share: { label: t("share.menu"), icon: actions.share.icon },
            }}
            onMove={move}
            onReset={apply}
            onUngroup={(id) => apply(ungroupTopbarActions(layout, id))}
            onUndo={history.length ? undo : undefined}
            onDone={closeEditor}
            onDrag={drag}
          />
        </Popover>
        <Popover
          anchorRef={moreButton}
          portalRoot={actionGroup.current?.closest<HTMLElement>(
            '[role="dialog"][aria-modal="true"]',
          )}
          open={moreMode !== null}
          onClose={() => {
            if (moreMode === "menu") focusMore();
            setMoreMode(null);
          }}
          align={moreAlign}
          width={260}
          floatingOnPhone={moreMode === "drop"}
          className={styles.morePopup}
        >
          {moreMode === "drop" ? (
            <ul
              ref={overflowDrop}
              className={styles.overflowDrop}
              data-topbar-zone="overflow"
              aria-label={t("issueTopbar.dropInMore")}
            >
              {items
                .filter(({ value }) => isTopbarAction(value))
                .map(({ value, label, icon }) => (
                  <li
                    key={value}
                    data-topbar-item={
                      isTopbarAction(value) && layout.overflow.includes(value)
                        ? value
                        : undefined
                    }
                  >
                    {icon}
                    {label}
                  </li>
                ))}
              <li className={styles.dropHint}>{t("issueTopbar.dropInMore")}</li>
            </ul>
          ) : (
            <SelectMenu
              items={items}
              value={null}
              onPick={(value) => {
                setMoreMode(null);
                focusMore();
                if (value === "customize") {
                  setHistory([]);
                  setCustomizing(true);
                } else if (value === "delete") onDelete();
                else if (isTopbarAction(value)) actions[value].run?.();
              }}
              onClose={() => setMoreMode(null)}
            />
          )}
        </Popover>
        {overflowSwitcher && navigation && (
          <IssueSwitcher
            {...navigation}
            overflow={{
              anchor: moreButton,
              close: () => setOverflowSwitcher(false),
            }}
          />
        )}
      </div>
    </header>
  );
}
