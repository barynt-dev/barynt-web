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
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Popover } from "@/components/ui/atoms/Popover/Popover";
import SelectItem from "@/components/ui/atoms/SelectMenu/atoms/SelectItem";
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
import { startPointerDrag } from "@/lib/utils/pointerDrag";
import type { User } from "@/types";
import {
  isTopbarAction,
  isTopbarDivider,
  moveTopbarItem,
  pinTopbarAction,
  removeTopbarDivider,
  sameTopbarLayout,
  TOPBAR_ACTIONS,
  TOPBAR_SPACER,
  type TopbarAction,
  type TopbarItem,
  type TopbarLayout,
  unpinnedTopbarActions,
  useIssueTopbarPreferences,
} from "../issue-topbar-preferences";
import type { IssueMenu, IssueSubMenu } from "../useIssueMenu";
import { IssueSharePanel } from "./IssueSharePanel";
import { IssueSwitcher } from "./IssueSwitcher";
import type { IssueTopbarProps } from "./IssueTopbar";
import { IssueTopbarSettings } from "./IssueTopbarSettings";
import styles from "./issueTopbar.module.scss";
import settingsStyles from "./issueTopbarSettings.module.scss";
import { ShareIssueModal, type ShareIssueView } from "./ShareIssueModal";

interface OpenPageButtonProps {
  workspaceId: string;
  identifier: string;
  onOpen: () => void;
  /** Its name in the topbar — an own one, or the standard. */
  label?: string;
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
  label: ownLabel,
}: OpenPageButtonProps) {
  const t = useTranslations();
  const label = ownLabel ?? t("actions.openPage");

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
      <span className={styles.label}>{label}</span>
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
  /** The issue's own commands (parent, clone, move, archive, delete …),
   *  set apart in the "More" menu below the topbar's parked actions. */
  menu?: IssueMenu;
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
  label: ownLabel,
}: {
  children: (close: () => void) => ReactNode;
  /** Its name in the topbar — an own one, or the standard. */
  label?: string;
}) {
  const t = useTranslations("share");
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = ownLabel ?? t("menu");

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
      >
        <span className={styles.label}>{label}</span>
      </Button>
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
  menu,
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
  const [moreOpen, setMoreOpen] = useState(false);
  /** Sub-menus opened from the More menu, deepest last. */
  const [subMenus, setSubMenus] = useState<
    { value: string; render: IssueSubMenu }[]
  >([]);
  const subMenu = subMenus.at(-1);
  const openSubMenu = (value: string) => {
    const render = menu?.pick(value);
    if (render) setSubMenus((all) => [...all, { value, render }]);
  };
  const [overflowSwitcher, setOverflowSwitcher] = useState(false);
  const [capacity, setCapacity] = useState({ width: 480, button: 32 });
  /** Each shown action's real width, so what fits is known, not guessed;
   *  one not shown yet is estimated (`cost`). Kept per labels mode. */
  const [widths, setWidths] = useState<Record<string, number>>({});
  const { layout, save } = useIssueTopbarPreferences(userId);
  const [customizing, setCustomizing] = useState(false);
  /** An item being dragged along the bar: where it would land (`before`
   *  it; `null` the end), or onto "More", which takes it out of the bar. */
  const [dragging, setDragging] = useState<{
    item: TopbarItem;
    width: number;
    before: TopbarItem | null;
    onMore: boolean;
  } | null>(null);
  const [history, setHistory] = useState<TopbarLayout[]>([]);
  /** Applies a change; `step` keeps the state before it for undo. */
  const apply = (next: TopbarLayout, step = true) => {
    if (step && !sameTopbarLayout(history.at(-1) ?? next, layout))
      setHistory((previous) => [...previous, layout]);
    if (!sameTopbarLayout(next, layout)) save(next);
  };
  const undo = () => {
    // A step that changed nothing in the end (a name field only visited)
    // is passed over.
    const steps = [...history];
    let previous = steps.pop();
    while (previous && sameTopbarLayout(previous, layout))
      previous = steps.pop();
    setHistory(steps);
    if (previous) save(previous);
  };

  useEffect(() => {
    setShareUrl(serverShareUrl);
  }, [serverShareUrl]);

  useLayoutEffect(() => {
    const surface = track.current;
    if (!surface) return;
    const measure = () => {
      const button = moreButton.current?.getBoundingClientRect().width || 32;
      const width = surface.clientWidth;
      setCapacity((current) =>
        current.width === width && current.button === button
          ? current
          : { width, button },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);

  // After each render: the widths of what is shown, for the next fit.
  useLayoutEffect(() => {
    const found: Record<string, number> = {};
    for (const element of track.current?.querySelectorAll<HTMLElement>(
      "[data-topbar-item]",
    ) ?? [])
      found[`${layout.labels}:${element.dataset.topbarItem}`] =
        element.getBoundingClientRect().width;
    setWidths((current) =>
      Object.entries(found).every(
        ([key, width]) => Math.abs((current[key] ?? 0) - width) < 1,
      )
        ? current
        : { ...current, ...found },
    );
  });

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
                aria-label={name("back")}
                title={name("back")}
              >
                <Icon icon="lucide:arrow-left" aria-hidden="true" />
                <span className={styles.label}>{name("back")}</span>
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
  /** An own name wins; the standard name otherwise. */
  function name(action: TopbarAction) {
    return layout.names[action] ?? actions[action].label;
  }
  const isAvailable = (action: TopbarAction) =>
    actions[action].available ?? !!actions[action].run;

  // What fits, from left to right; the rest goes into "More". The spacer
  // and dividers stay only between actions that are shown.
  const textLabels = layout.labels === "text";
  const button = capacity.button + 2;
  let room = capacity.width - button;
  const cost = (action: TopbarAction) => {
    // Project, ID and title shrink to fit: they take at least this much.
    const floor =
      action === "project"
        ? 22
        : action === "identifier"
          ? Math.max(38, identifier.length * 7) + 2
          : action === "title"
            ? 96
            : 0;
    const measured = widths[`${layout.labels}:${action}`];
    if (measured) return Math.max(floor, measured + 2);
    if (floor) return floor;
    if (textLabels && !actions[action].render)
      return Math.min(192, button + name(action).length * 7.5 + 12);
    return button;
  };
  const shown = new Set<TopbarAction>();
  for (const item of layout.bar) {
    if (!isTopbarAction(item) || !isAvailable(item)) continue;
    const price = cost(item);
    // From the first that does not fit on, the rest goes into "More":
    // the order stays as arranged.
    if (price > room) break;
    shown.add(item);
    room -= price;
  }
  const toolbar = layout.bar.filter((item, index) => {
    if (isTopbarAction(item)) return shown.has(item);
    if (item === TOPBAR_SPACER) return true;
    // A divider between two shown actions, with room for it.
    const before = layout.bar
      .slice(0, index)
      .some((other) => isTopbarAction(other) && shown.has(other));
    const after = layout.bar
      .slice(index + 1)
      .some((other) => isTopbarAction(other) && shown.has(other));
    if (!before || !after || room < 10) return false;
    room -= 10;
    return true;
  });
  const parked = [
    ...layout.bar.filter(
      (item): item is TopbarAction =>
        isTopbarAction(item) && isAvailable(item) && !shown.has(item),
    ),
    ...unpinnedTopbarActions(layout),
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
          label: name(id),
          icon: <Icon icon={actions[id].icon} width={15} />,
        },
      ];
    });
  };

  const items = menuItems(parked);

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

  const pickMore = (value: string | number | null) => {
    if (isTopbarAction(value) || value === "customize") {
      setMoreOpen(false);
      focusMore();
      if (value === "customize") {
        setHistory([]);
        setCustomizing(true);
      } else actions[value].run?.();
      return;
    }
    // The issue's own commands: one runs, one opens its sub-menu in place.
    const sub = menu?.pick(String(value));
    if (sub) {
      setSubMenus([{ value: String(value), render: sub }]);
      return;
    }
    setMoreOpen(false);
    focusMore();
  };

  const closeMore = () => {
    setMoreOpen(false);
    setSubMenus([]);
  };

  const focusMore = () => {
    moreButton.current?.focus({ preventScroll: true });
  };

  const closeEditor = () => {
    setCustomizing(false);
    requestAnimationFrame(focusMore);
  };

  /**
   * Drags an item along the bar, as in a browser's toolbar — with a mouse
   * or a pen, any time; a click stays a click. A slot as wide as the item
   * shows where it lands; dropped on "More" it leaves the bar.
   */
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    const source = (event.target as Element).closest<HTMLElement>(
      "[data-topbar-slot]",
    );
    const item = source?.dataset.topbarSlot as TopbarItem | undefined;
    if (!source || !item || item === TOPBAR_SPACER) return;
    const width = source.getBoundingClientRect().width;
    const origin = toolbar[toolbar.indexOf(item) + 1] ?? null;
    const aim = (x: number, y: number, target: Element | null) => {
      if (target && moreButton.current?.contains(target))
        return { before: origin, onMore: true };
      const box = track.current?.getBoundingClientRect();
      // Off the bar: it would stay where it is.
      if (!box || y < box.top - 24 || y > box.bottom + 24)
        return { before: origin, onMore: false };
      const slots = [
        ...(track.current?.querySelectorAll<HTMLElement>(
          "[data-topbar-slot]",
        ) ?? []),
      ];
      const next = slots.find((slot) => {
        if (slot.dataset.topbarSlot === item) return false;
        const r = slot.getBoundingClientRect();
        return x < r.left + r.width / 2;
      });
      return {
        before: (next?.dataset.topbarSlot as TopbarItem | undefined) ?? null,
        onMore: false,
      };
    };
    startPointerDrag(event, {
      source,
      ghostClass: styles.actionGhost,
      onStart: () =>
        setDragging({ item, width, before: origin, onMore: false }),
      onMove: (x, y, target) => {
        const at = aim(x, y, target);
        setDragging((current) =>
          current &&
          (current.before !== at.before || current.onMore !== at.onMore)
            ? { ...current, ...at }
            : current,
        );
      },
      onDrop: (x, y, target) => {
        setDragging(null);
        const at = aim(x, y, target);
        if (at.onMore) {
          apply(
            isTopbarAction(item)
              ? pinTopbarAction(layout, item, false)
              : isTopbarDivider(item)
                ? removeTopbarDivider(layout, item)
                : layout,
          );
          return;
        }
        if (at.before === origin) return;
        const rest = layout.bar.filter((entry) => entry !== item);
        const shownRest = toolbar.filter((entry) => entry !== item);
        const index =
          at.before === null
            ? rest.indexOf(shownRest.at(-1) ?? TOPBAR_SPACER) + 1
            : rest.indexOf(at.before);
        apply(moveTopbarItem(layout, item, index));
      },
      onCancel: () => setDragging(null),
    });
  };

  // What the bar shows while dragging: the item lifted out, a slot of its
  // width where it would land.
  const slot = dragging && !dragging.onMore && (
    <span
      key="drop-slot"
      className={styles.dropSlot}
      style={{ inlineSize: dragging.width }}
      aria-hidden="true"
    />
  );
  const shownItems = dragging
    ? toolbar.filter((item) => item !== dragging.item)
    : toolbar;

  const renderItem = (item: TopbarItem) => {
    if (item === TOPBAR_SPACER)
      return (
        <span
          key={item}
          className={styles.spacer}
          data-topbar-slot={item}
          aria-hidden="true"
        />
      );
    if (isTopbarDivider(item))
      return (
        <span
          key={item}
          className={styles.actionDivider}
          data-topbar-slot={item}
          aria-hidden="true"
        />
      );
    if (!isTopbarAction(item)) return null;
    const label = name(item);
    if (item === "share") {
      return (
        <div
          key={item}
          className={styles.trackItem}
          data-topbar-item={item}
          data-topbar-slot={item}
        >
          <IssueShareMenu label={label}>
            {(close) => sharePanel(close, true)}
          </IssueShareMenu>
        </div>
      );
    }
    if (item === "openPage" && view) {
      return (
        <div
          key={item}
          className={styles.trackItem}
          data-topbar-item={item}
          data-topbar-slot={item}
        >
          <OpenPageButton
            workspaceId={workspaceId}
            identifier={identifier}
            onOpen={view.onOpenPage}
            label={label}
          />
        </div>
      );
    }
    const { icon, run, render } = actions[item];
    return (
      <div
        key={item}
        className={styles.trackItem}
        data-topbar-item={item}
        data-topbar-slot={item}
      >
        {render ? (
          render()
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Icon icon={icon} width={15} aria-hidden="true" />}
            aria-label={label}
            title={label}
            aria-disabled={!run || undefined}
            onClick={run}
          >
            <span className={styles.label}>{label}</span>
          </Button>
        )}
      </div>
    );
  };

  return (
    <header className={styles.header} data-issue-topbar={mode}>
      <div
        ref={actionGroup}
        className={`${styles.bar} ${styles.issueActions}`}
        data-labels={layout.labels}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: Toolbar actions are a group of commands, outside any form. */}
        <div
          role="group"
          aria-label={t("issueTopbar.title")}
          ref={track}
          className={styles.track}
          onPointerDown={startDrag}
          onDragStart={(event) => event.preventDefault()}
        >
          {shownItems.flatMap((item) =>
            dragging && item === dragging.before
              ? [slot, renderItem(item)]
              : [renderItem(item)],
          )}
          {dragging?.before === null && slot}
          <div
            className={styles.trackItem}
            data-topbar-drop={dragging?.onMore || undefined}
          >
            <Button
              ref={moreButton}
              type="button"
              variant="ghost"
              size="sm"
              data-issue-more
              icon={<Icon icon="lucide:more-horizontal" aria-hidden="true" />}
              aria-label={t("actions.moreActions")}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              title={t("actions.moreActions")}
              onClick={() => {
                setCustomizing(false);
                setSubMenus([]);
                setMoreOpen(!moreOpen);
              }}
            />
          </div>
        </div>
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
            layout={layout}
            actions={
              Object.fromEntries(
                TOPBAR_ACTIONS.map((action) => [
                  action,
                  {
                    icon: actions[action].icon,
                    available: isAvailable(action),
                    // The panel names each kind of action, not this issue's.
                    label:
                      {
                        back: t("issues.back"),
                        project: t("issueTopbar.project"),
                        identifier: t("issueTopbar.identifier"),
                        title: t("issueTopbar.issueTitle"),
                        viewMode: t("issueTopbar.viewMode"),
                        editLayout: t("issueTopbar.issueLayout"),
                        share: t("share.menu"),
                        copyId: t("issueTopbar.copyIdAction"),
                      }[action as string] ?? actions[action].label,
                  },
                ]),
              ) as Record<
                TopbarAction,
                { label: string; icon: string; available: boolean }
              >
            }
            onChange={apply}
            onUndo={history.length ? undo : undefined}
            onDone={closeEditor}
          />
        </Popover>
        <Popover
          anchorRef={moreButton}
          portalRoot={actionGroup.current?.closest<HTMLElement>(
            '[role="dialog"][aria-modal="true"]',
          )}
          open={moreOpen}
          onClose={() => {
            focusMore();
            closeMore();
          }}
          align="end"
          width={subMenu?.value === "parent" ? 320 : 272}
          className={styles.morePopup}
        >
          {subMenu ? (
            <div className={styles.subMenu}>
              <button
                type="button"
                className={styles.subMenuBack}
                onClick={() => setSubMenus((all) => all.slice(0, -1))}
              >
                <Icon
                  icon="lucide:chevron-left"
                  width={15}
                  aria-hidden="true"
                />
                <span>{menu?.title(subMenu.value)}</span>
              </button>
              {subMenu.render(() => {
                closeMore();
                focusMore();
              }, openSubMenu)}
            </div>
          ) : (
            <SelectMenu
              items={items}
              value={null}
              onPick={pickMore}
              onClose={closeMore}
              // The issue's commands in their groups, then — always last,
              // set apart — arranging the bar, which is no action on it.
              footer={
                <>
                  {menu?.sections.map((section, index) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: The groups are fixed and never reorder.
                      key={index}
                      role="presentation"
                      className={styles.menuSection}
                    >
                      {(items.length > 0 || index > 0) && (
                        <div
                          className={styles.menuDivider}
                          aria-hidden="true"
                        />
                      )}
                      {section.map((item) => (
                        <span
                          key={item.value}
                          className={styles.menuEntry}
                          data-danger={item.danger || undefined}
                        >
                          <SelectItem
                            it={item}
                            isSel={() => false}
                            onPick={pickMore}
                          />
                        </span>
                      ))}
                    </div>
                  ))}
                  <div className={styles.menuDivider} aria-hidden="true" />
                  <SelectItem
                    it={{
                      value: "customize",
                      label: t("issueTopbar.menu"),
                      icon: (
                        <Icon icon="lucide:sliders-horizontal" width={15} />
                      ),
                    }}
                    isSel={() => false}
                    onPick={pickMore}
                  />
                </>
              }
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
