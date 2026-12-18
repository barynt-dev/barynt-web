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
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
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
  hideTopbarAction,
  ISSUE_COMMANDS,
  type IssueCommand,
  isIssueCommand,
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
  type TopbarPlace,
  useIssueTopbarPreferences,
  visibleTopbarItems,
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

/** One action as the bar and the menu show it. */
interface TopbarActionView {
  label: string;
  icon: string;
  run?: (event?: React.MouseEvent<HTMLElement>) => void;
  available?: boolean;
  render?: () => ReactNode;
  /** Leads to a loss (delete): drawn in red. */
  danger?: boolean;
}

/** Where a dragged item would land: before `before` (`null`: the end) in
 *  the bar or the menu, on "More" itself, or nowhere (it stays). */
interface DragAim {
  place: TopbarPlace | "more" | null;
  before: TopbarItem | null;
}

/** A command's icon where the issue does not offer it. */
const COMMAND_ICONS: Record<IssueCommand, string> = {
  watch: "lucide:eye",
  parent: "lucide:corner-left-up",
  subIssue: "lucide:list-plus",
  clone: "lucide:copy-plus",
  move: "lucide:folder-input",
  widgets: "lucide:blocks",
  export: "lucide:file-output",
  archive: "lucide:archive",
  delete: "lucide:trash-2",
};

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
  /** What the menu opens at: "More", or a command's own button in the bar
   *  that leads to a sub-menu (widgets, export, move …). */
  const menuAnchor = useRef<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // For a drag, whose handlers outlive a render.
  const moreOpenRef = useRef(moreOpen);
  moreOpenRef.current = moreOpen;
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
  /** An item being dragged — from the bar or from "More" — and where it
   *  would land: in the bar or the menu (`before` that item; `null` the
   *  end), on "More" itself (out of the bar), or nowhere (`place: null`,
   *  it stays). */
  const [dragging, setDragging] = useState<
    | ({
        item: TopbarItem;
        from: TopbarPlace;
        width: number;
        height: number;
      } & DragAim)
    | null
  >(null);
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

  /** Runs one of the issue's commands — from the menu, or from its button
   *  in the bar, where a sub-menu opens at that button. */
  const runCommand = (value: string, anchor?: HTMLElement | null) => {
    const sub = menu?.pick(value);
    if (!sub) return;
    menuAnchor.current = anchor ?? moreButton.current;
    setCustomizing(false);
    setSubMenus([{ value, render: sub }]);
    setMoreOpen(true);
  };
  /** The standard name of each command, where the issue gives none (it is
   *  not offered here) and for the customize panel. */
  const commandNames: Record<IssueCommand, string> = {
    watch: t("issueMenu.watch"),
    parent: t("issueTopbar.parentAction"),
    subIssue: t("issueMenu.createSubIssue"),
    clone: t("issueTopbar.cloneAction"),
    move: t("issueTopbar.moveAction"),
    widgets: t("issueMenu.widgets"),
    export: t("issueMenu.export"),
    archive: t("issueTopbar.archiveAction"),
    delete: t("issueMenu.delete"),
  };
  const commandActions = Object.fromEntries(
    ISSUE_COMMANDS.map((command) => {
      const entry = menu?.commands[command];
      return [
        command,
        {
          label: entry?.label ?? commandNames[command],
          icon: entry?.iconName ?? COMMAND_ICONS[command],
          danger: entry?.danger,
          available: !!entry,
          run: entry
            ? (event?: React.MouseEvent<HTMLElement>) =>
                runCommand(entry.value, event?.currentTarget)
            : undefined,
        },
      ];
    }),
  ) as Record<IssueCommand, TopbarActionView>;

  const actions: Record<TopbarAction, TopbarActionView> = {
    ...commandActions,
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
        <Button
          variant="ghost"
          size="sm"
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
        </Button>
      ),
    },
    title: {
      label: t("issueTopbar.copyTitle"),
      icon: "lucide:type",
      run: title ? () => clipboard.copyTitle(title) : undefined,
      render: () => (
        <Button
          variant="ghost"
          size="sm"
          type="button"
          className={styles.inlineTitle}
          title={title}
          aria-label={t("issueTopbar.copyTitle")}
          onClick={() => clipboard.copyTitle(title)}
        >
          <span className={styles.identifierText}>{title}</span>
        </Button>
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
  // Room for the dividers first: they are thin, and few.
  let room =
    capacity.width - button - layout.bar.filter(isTopbarDivider).length * 10;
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
  const toolbar = visibleTopbarItems(
    layout.bar,
    (item) => isTopbarAction(item) && shown.has(item),
  );
  // What did not fit in the bar comes first in "More", then the menu as
  // arranged.
  const overflow = layout.bar.filter(
    (item): item is TopbarAction =>
      isTopbarAction(item) && isAvailable(item) && !shown.has(item),
  );

  /** The rows of "More": what did not fit, then the menu's own order,
   *  dividers only between shown rows. The toolbar can show the ID as text
   *  and as a copy icon; a menu offers that command once. */
  const seenCommands = new Set<TopbarAction>();
  const inMenu = (item: TopbarAction) => {
    const command = item === "identifier" ? "copyId" : item;
    if (!actions[item].run || seenCommands.has(command)) return false;
    seenCommands.add(command);
    return true;
  };
  const overflowRows = overflow.filter(inMenu);
  const menuRows = visibleTopbarItems(
    layout.menu,
    (item) => isTopbarAction(item) && inMenu(item),
  );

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
    const picked = String(value);
    if (picked === "customize") {
      setMoreOpen(false);
      focusMore();
      setHistory([]);
      setCustomizing(true);
      return;
    }
    if (isTopbarAction(picked) && !isIssueCommand(picked)) {
      setMoreOpen(false);
      focusMore();
      actions[picked].run?.();
      return;
    }
    // The issue's own commands: one runs, one opens its sub-menu in place.
    const sub = menu?.pick(picked);
    if (sub) {
      setSubMenus([{ value: picked, render: sub }]);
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

  /** Where a drag would land, from the element under the pointer. */
  const aim = (
    item: TopbarItem,
    from: TopbarPlace,
    x: number,
    y: number,
    target: Element | null,
  ): DragAim => {
    if (target && moreButton.current?.contains(target))
      return from === "bar"
        ? { place: "more", before: null }
        : { place: null, before: null };
    const menuList = target?.closest<HTMLElement>("[data-more-rows]");
    if (menuList) {
      const next = [
        ...menuList.querySelectorAll<HTMLElement>("[data-menu-slot]"),
      ].find((slot) => {
        if (slot.dataset.menuSlot === item) return false;
        const r = slot.getBoundingClientRect();
        return y < r.top + r.height / 2;
      });
      return {
        place: "menu",
        before: (next?.dataset.menuSlot as TopbarItem | undefined) ?? null,
      };
    }
    const box = track.current?.getBoundingClientRect();
    // Off the bar and the menu: it stays where it is.
    if (!box || y < box.top - 24 || y > box.bottom + 24)
      return { place: null, before: null };
    const next = [
      ...(track.current?.querySelectorAll<HTMLElement>("[data-topbar-slot]") ??
        []),
    ].find((slot) => {
      if (slot.dataset.topbarSlot === item) return false;
      const r = slot.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    return {
      place: "bar",
      before: (next?.dataset.topbarSlot as TopbarItem | undefined) ?? null,
    };
  };

  /** Puts a dragged item where it was dropped. */
  const drop = (item: TopbarItem, at: DragAim) => {
    if (at.place === "more") {
      apply(
        isTopbarAction(item)
          ? pinTopbarAction(layout, item, false)
          : isTopbarDivider(item)
            ? removeTopbarDivider(layout, item)
            : layout,
      );
      return;
    }
    if (!at.place) return;
    // The index in the whole list (hidden entries included): before the
    // item it was dropped before, or right after the last one shown.
    const list = at.place === "bar" ? layout.bar : layout.menu;
    const rest = list.filter((entry) => entry !== item);
    const shownRest = (at.place === "bar" ? toolbar : menuRows).filter(
      (entry) => entry !== item,
    );
    const last =
      shownRest.at(-1) ?? (at.place === "bar" ? TOPBAR_SPACER : null);
    const index =
      at.before !== null
        ? rest.indexOf(at.before as never)
        : last === null
          ? rest.length
          : rest.indexOf(last as never) + 1;
    apply(moveTopbarItem(layout, item, index, at.place));
  };

  /**
   * Drags an item of the bar or of "More", as in a browser's toolbar —
   * with a mouse or a pen, any time; a click stays a click. A slot as big
   * as the item shows where it lands. Held over "More", the menu opens, to
   * drop it at a place there; dropped on "More" itself it goes on top.
   */
  const startDrag = (
    event: React.PointerEvent<HTMLElement>,
    from: TopbarPlace,
  ) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    const pressed = event.target as Element;
    if (pressed.closest(`.${styles.menuPin}`)) return;
    const source = pressed.closest<HTMLElement>(
      from === "bar" ? "[data-topbar-slot]" : "[data-menu-drag]",
    );
    const item = (
      from === "bar" ? source?.dataset.topbarSlot : source?.dataset.menuDrag
    ) as TopbarItem | undefined;
    if (!source || !item || item === TOPBAR_SPACER) return;
    // A row of "More" that is in the bar and only lacked room there.
    const home: TopbarPlace = layout.bar.includes(item) ? "bar" : "menu";
    const rect = source.getBoundingClientRect();
    // From the menu into the bar it takes a button's room there.
    const width =
      home === "bar" && from === "bar"
        ? rect.width
        : isTopbarAction(item)
          ? cost(item) - 2
          : 8;
    startPointerDrag(event, {
      source,
      ghostClass: from === "bar" ? styles.actionGhost : styles.menuGhost,
      // From the menu only its icon follows, centred on the pointer — as it
      // would sit in the bar, and without covering the bar.
      previewSource:
        from === "menu"
          ? (source.querySelector<HTMLElement>("svg") ?? undefined)
          : undefined,
      onStart: () =>
        setDragging({
          item,
          from: home,
          width,
          height: rect.height,
          place: null,
          before: null,
        }),
      onMove: (x, y, target) => {
        const at = aim(item, home, x, y, target);
        if (at.place === "more" && !moreOpenRef.current) {
          menuAnchor.current = moreButton.current;
          setCustomizing(false);
          setSubMenus([]);
          setMoreOpen(true);
        }
        setDragging((current) =>
          current &&
          (current.before !== at.before || current.place !== at.place)
            ? { ...current, ...at }
            : current,
        );
      },
      onDrop: (x, y, target) => {
        setDragging(null);
        drop(item, aim(item, home, x, y, target));
      },
      onCancel: () => setDragging(null),
    });
  };

  // What the bar shows while dragging: the item lifted out, a slot of its
  // width where it would land.
  const slot = dragging?.place === "bar" && (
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

  // The same in "More": the row lifted out, a slot of its height.
  const menuSlot = dragging?.place === "menu" && (
    <span
      key="menu-drop-slot"
      className={styles.menuDropSlot}
      style={{ blockSize: dragging.from === "menu" ? dragging.height : 32 }}
      aria-hidden="true"
    />
  );
  const shownOverflow = dragging
    ? overflowRows.filter((item) => item !== dragging.item)
    : overflowRows;
  const shownMenu = dragging
    ? menuRows.filter((item) => item !== dragging.item)
    : menuRows;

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
    const { icon, run, render, danger } = actions[item];
    return (
      <div
        key={item}
        className={styles.trackItem}
        data-topbar-item={item}
        data-topbar-slot={item}
        data-danger={danger || undefined}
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

  /** A row of "More": the command, a pin that puts it into the bar
   *  (`pinnable`; not for what is in the bar already and only lacked room),
   *  and an eye that hides it — shown nowhere until "Customize topbar"
   *  shows it again. */
  const menuRow = (action: TopbarAction, pinnable: boolean) => {
    const entry = isIssueCommand(action) ? menu?.commands[action] : undefined;
    const label = layout.names[action] ?? entry?.label ?? name(action);
    return (
      <span
        key={action}
        className={styles.menuEntry}
        data-danger={actions[action].danger || undefined}
        data-menu-drag={action}
        // Only the menu's own rows are places to drop before.
        data-menu-slot={pinnable ? action : undefined}
      >
        <SelectItem
          it={{
            value: entry?.value ?? action,
            label,
            hint: entry?.hint,
            icon: <Icon icon={actions[action].icon} width={15} />,
          }}
          isSel={() => false}
          onPick={pickMore}
        />
        <span className={styles.menuTools}>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={styles.menuPin}
            tabIndex={-1}
            aria-label={t("issueTopbar.hide", { item: label })}
            title={t("issueTopbar.hide", { item: label })}
            onClick={(event) => {
              event.stopPropagation();
              apply(hideTopbarAction(layout, action, true));
            }}
            icon={<Icon icon="lucide:eye-off" width={14} aria-hidden="true" />}
          />
          {pinnable && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              className={styles.menuPin}
              tabIndex={-1}
              aria-label={t("issueTopbar.pin", { item: label })}
              title={t("issueTopbar.pin", { item: label })}
              onClick={(event) => {
                event.stopPropagation();
                apply(pinTopbarAction(layout, action, true));
              }}
              icon={<Icon icon="lucide:pin" width={14} aria-hidden="true" />}
            />
          )}
        </span>
      </span>
    );
  };

  return (
    <header className={styles.header} data-issue-topbar={mode}>
      <div
        ref={actionGroup}
        className={`${styles.bar} ${styles.issueActions}`}
        data-labels={layout.labels}
      >
        <SegmentContent>
          {/* biome-ignore lint/a11y/useSemanticElements: Toolbar actions are a group of commands, outside any form. */}
          <div
            role="group"
            aria-label={t("issueTopbar.title")}
            ref={track}
            className={styles.track}
            onPointerDown={(event) => startDrag(event, "bar")}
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
              data-topbar-drop={dragging?.place === "more" || undefined}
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
                  menuAnchor.current = moreButton.current;
                  setCustomizing(false);
                  setSubMenus([]);
                  setMoreOpen(!moreOpen);
                }}
              />
            </div>
          </div>
        </SegmentContent>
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
                        ...commandNames,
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
          anchorRef={menuAnchor}
          portalRoot={actionGroup.current?.closest<HTMLElement>(
            '[role="dialog"][aria-modal="true"]',
          )}
          open={moreOpen}
          onClose={() => {
            focusMore();
            closeMore();
          }}
          align="end"
          // The menu itself has room for its rows' hide and pin buttons.
          width={subMenu ? (subMenu.value === "parent" ? 320 : 272) : 312}
          className={styles.morePopup}
        >
          {subMenu ? (
            <div className={styles.subMenu}>
              <Button
                variant="ghost"
                size="sm"
                full
                textAlign="left"
                type="button"
                onClick={() => setSubMenus((all) => all.slice(0, -1))}
                icon={
                  <Icon
                    icon="lucide:chevron-left"
                    width={15}
                    aria-hidden="true"
                  />
                }
              >
                <span>{menu?.title(subMenu.value)}</span>
              </Button>
              {subMenu.render(() => {
                closeMore();
                focusMore();
              }, openSubMenu)}
            </div>
          ) : (
            <SelectMenu
              items={[]}
              value={null}
              onPick={pickMore}
              onClose={closeMore}
              emptyState={() => null}
              // What did not fit, the menu as arranged, then — always last,
              // set apart — arranging the bar, which is no action on it.
              footer={
                <>
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: Dragging is a mouse extra; every row has its keyboard way in "Customize topbar". */}
                  <div
                    className={styles.moreRows}
                    data-more-rows
                    onPointerDown={(event) => startDrag(event, "menu")}
                    onDragStart={(event) => event.preventDefault()}
                  >
                    {shownOverflow.map((action) => menuRow(action, false))}
                    {shownOverflow.length > 0 &&
                      (shownMenu.length > 0 || menuSlot) && (
                        <div
                          className={styles.menuDivider}
                          aria-hidden="true"
                        />
                      )}
                    {shownMenu.flatMap((item) => {
                      const row = isTopbarAction(item) ? (
                        menuRow(item, true)
                      ) : (
                        <div
                          key={item}
                          className={styles.menuDividerRow}
                          data-menu-drag={item}
                          data-menu-slot={item}
                          aria-hidden="true"
                        >
                          <span className={styles.menuDivider} />
                        </div>
                      );
                      return dragging?.place === "menu" &&
                        dragging.before === item
                        ? [menuSlot, row]
                        : [row];
                    })}
                    {dragging?.place === "menu" &&
                      dragging.before === null &&
                      menuSlot}
                  </div>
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
