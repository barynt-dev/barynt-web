"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { RangePicker } from "@/components/ui/charts/RangePicker/RangePicker";
import { ScopePicker } from "@/components/ui/charts/ScopePicker/ScopePicker";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { EditBar } from "@/components/ui/layout/EditBar/EditBar";
import type { PanelDrag } from "@/components/ui/layout/WidgetPanel/WidgetPanel";
import {
  loadWidgetData,
  resetDashboardWidgets,
  saveDashboardNote,
  saveDashboardWidgets,
  setDashboardPrefs,
} from "@/features/dashboard/actions";
import type { DashboardScope } from "@/features/dashboard/scope";
import type { DashboardView, WidgetDataMap } from "@/features/dashboard/types";
import {
  type CustomWidgetEntry,
  moveWidgetTo,
  type NotePage,
  WIDGETS,
  type Widget as WidgetModel,
} from "@/features/dashboard/widgets";
import type { FilterLabelLookups } from "@/features/issues/components/Topbar/filterLabels";
import { useOpenViewModal } from "@/features/views/useOpenViewModal";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { RangeKey } from "@/lib/buckets";
import { useHasOpenModal, useModal, useSideModals } from "@/lib/context";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { randomId } from "@/lib/utils/id";
import { useHistory } from "@/lib/utils/useHistory";
import { useHoldToEdit } from "@/lib/utils/useHoldToEdit";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { NoteContext } from "../NoteContext/NoteContext";
import { useWidgetTitle, Widget } from "../Widget/Widget";
import { DashboardWidgetPanel } from "../WidgetPanel/DashboardWidgetPanel";
import { WidgetSettings } from "../WidgetSettings/WidgetSettings";
import styles from "./dashboard.module.scss";

interface Props {
  view: DashboardView;
  issueBase: string;
  workspaceSlug: string;
  /** For the widget filter editor. */
  lookups: FilterLabelLookups;
  /** "my": across projects, so project is a filter field too. */
  area: "project" | "my";
  /** What "Save as new view" needs: where the view would live, whether it
   *  may be shared, and (for a dashboard view) the filter it takes along. */
  newView: {
    workspaceId: string;
    projectId: string | null;
    projectSlug: string | null;
    canShare: boolean;
    currentParams: Record<string, string>;
  };
}

/** Changes that need fresh numbers from the server — the rest is drawing. */
const DATA_KEYS = [
  "metric",
  "groupBy",
  "groupBy2",
  "openOnly",
  "sort",
  "filter",
  "measure",
  "timeBy",
  "splitBy",
  // A second number, a mini list, a link — elements bring data of their own.
  "elements",
  // A custom widget's blocks carry all of the above themselves.
  "blocks",
] as const;

const needsData = (a: WidgetModel, b: WidgetModel) =>
  a.type !== b.type ||
  DATA_KEYS.some(
    (key) => JSON.stringify(a.config[key]) !== JSON.stringify(b.config[key]),
  );

/**
 * A dashboard of widgets in fixed sizes on a square grid (BARY-169) —
 * 8 columns on a wide screen, 6, 4 on a tablet, 2 on a phone; the same
 * order everywhere, gaps fill themselves.
 *
 * "Edit" works like the home screen on iOS: the widgets wiggle, "✕"
 * removes one, the switch at the bottom changes its size, dragging moves
 * it, a click opens its settings.
 *
 * Edit mode carries its own way out, like a view's save bar (BARY-164):
 * Cancel, Save as new view and Save — for oneself, and with
 * `dashboard.manage` also as the default for everyone. A dashboard view
 * saves into the view if the person may change it; otherwise only a new
 * view remains.
 */
export function Dashboard({
  view,
  issueBase,
  workspaceSlug,
  lookups,
  area,
  newView,
}: Props) {
  const t = useTranslations("widgets");
  const td = useTranslations("dashboard");
  const router = useRouter();
  const pathname = usePathname();
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const titleOf = useWidgetTitle();
  const { target, layout } = view;

  const [editing, setEditing] = useState(false);
  // What's stored — the server's layout.
  const saved = layout.widgets;
  const history = useHistory<WidgetModel[]>(layout.widgets);
  const draft = history.value;
  const setDraft = history.set;
  /** Edit mode shows the dashboard at a phone's width, to arrange for it. */
  const [compact, setCompact] = useState(false);
  /** The "add widget" panel, which stays open while arranging. */
  const [panelOpen, setPanelOpen] = useState(false);
  const [customs, setCustoms] = useState<CustomWidgetEntry[]>(
    view.customWidgets,
  );
  const [data, setData] = useState<WidgetDataMap>(view.data);
  const [pending, startTransition] = useTransition();
  /** Marks the new widget for a short highlight. */
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const dragId = useRef<string | null>(null);
  /** A widget pulled out of the panel: its size, and the widget it would
   *  go before (`null` the end; unset while not over the dashboard). */
  const [incoming, setIncoming] = useState<{
    size: WidgetModel["size"];
    before?: string | null;
  } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const openViewModal = useOpenViewModal();
  // The draft is what shows while editing; leaving edit mode either saves
  // it or throws it away.
  const widgets = editing ? draft : saved;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const canSave = target.kind !== "view" || layout.canEdit;

  const fetchData = (list: WidgetModel[]) => {
    if (list.length === 0) return;
    void loadWidgetData(target, list, view.range, view.scope).then((next) => {
      if (next) setData((current) => ({ ...current, ...next }));
    });
  };

  /** Debounced per widget — typing a filter value shouldn't fire a request
   *  per keystroke. */
  const refetch = (widget: WidgetModel) => {
    const timer = timers.current.get(widget.id);
    if (timer) clearTimeout(timer);
    timers.current.set(
      widget.id,
      setTimeout(() => fetchData([widget]), 350),
    );
  };

  const update = (next: WidgetModel) => {
    setDraft((list) => {
      const before = list.find((w) => w.id === next.id);
      if (before && needsData(before, next)) refetch(next);
      return list.map((w) => (w.id === next.id ? next : w));
    });
  };

  const remove = (id: string) =>
    setDraft((list) => list.filter((w) => w.id !== id));

  const shift = (id: string, by: -1 | 1) =>
    setDraft((list) => {
      const from = list.findIndex((w) => w.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= list.length) return list;
      return moveWidgetTo(list, id, list[to].id);
    });

  const discard = () => {
    setEditing(false);
    setCompact(false);
    history.reset(saved);
  };

  const startEditing = () => {
    history.reset(saved);
    setEditing(true);
  };

  /** Undo / redo bring back an older arrangement — numbers a widget
   *  changed since need to be loaded again. */
  const stepTo = (step: "undo" | "redo") => {
    const target = step === "undo" ? history.previous : history.next;
    if (target) {
      const changed = target.filter((w) => {
        const now = draft.find((d) => d.id === w.id);
        return !now || needsData(now, w);
      });
      fetchData(changed);
    }
    if (step === "undo") history.undo();
    else history.redo();
  };
  const hold = useHoldToEdit("li[data-widget-id]", startEditing, {
    enabled: !editing && !pending,
  });

  // Esc leaves edit mode like "Cancel" — asking first when there's
  // something to lose. Not while a window is open: Esc closes that one.
  const confirm = useConfirm();
  const hasOpenModal = useHasOpenModal();
  useShortcut(
    "esc",
    async () => {
      if (
        dirty &&
        !(await confirm({
          title: t("discardTitle"),
          description: t("discardBody"),
          confirmLabel: t("discard"),
          cancelLabel: t("keepEditing"),
          danger: true,
        }))
      )
        return;
      discard();
    },
    { enabled: editing && !hasOpenModal && !panelOpen },
  );

  const save = (level: "personal" | "shared") =>
    startTransition(async () => {
      await saveDashboardWidgets(target, draft, level);
      setEditing(false);
      router.refresh();
    });

  const reset = (level: "personal" | "shared") =>
    startTransition(async () => {
      await resetDashboardWidgets(target, level);
      setEditing(false);
      router.refresh();
    });

  const resetLevel: "personal" | "shared" | null =
    target.kind === "view"
      ? null
      : layout.personal
        ? "personal"
        : layout.canEditShared && layout.hasShared && view.scope === "all"
          ? "shared"
          : null;

  const saveAsView = () =>
    openViewModal({ ...newView, initialLayout: "dashboard", widgets: draft });

  // Beside the dashboard: another widget clicked swaps the settings.
  const side = useSideModals();
  const openSettings = (widget: WidgetModel) => {
    side.swap();
    side.open(
      ({ close }) => (
        <WidgetSettings
          widget={widget}
          data={data[widget.id]}
          title={titleOf(widget)}
          lookups={lookups}
          area={area}
          sheet={isPhone}
          onChange={update}
          onRemove={() => {
            remove(widget.id);
            close();
          }}
          onMove={(by) => shift(widget.id, by)}
          close={close}
        />
      ),
      isPhone ? { placement: "bottom" } : { placement: "left" },
    );
  };

  const openGallery = () => setPanelOpen(true);

  // Leaving edit mode (cancel, save) takes the panel and a widget's
  // settings with it.
  useEffect(() => {
    if (editing) return;
    setPanelOpen(false);
    side.swap();
  }, [editing, side]);

  /** A card of the panel: the widget goes to the end, into view — the panel
   *  keeps the focus, so the next one is one key away. */
  const addFromPanel = (widget: WidgetModel, before?: string | null) => {
    setDraft((list) => {
      const at = before ? list.findIndex((w) => w.id === before) : -1;
      return at < 0
        ? [...list, widget]
        : [...list.slice(0, at), widget, ...list.slice(at)];
    });
    fetchData([widget]);
    setJustAdded(widget.id);
    // Dropped where it is wanted, it is in view already.
    if (before !== undefined) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-widget-id="${widget.id}"]`)
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
      ),
    );
  };

  /**
   * A widget pulled out of the panel: a slot follows the pointer over the
   * dashboard — before the widget under it, or after it from its right
   * half on — and the drop puts the widget there.
   */
  const pullIn = (widget: WidgetModel): PanelDrag | null => {
    if (!editing) return null;
    setIncoming({ size: widget.size });
    const aim = (x: number, target: Element | null) => {
      if (!target || !frameRef.current?.contains(target)) return undefined;
      // On the slot itself: it stays.
      if (target.closest("[data-drop-slot]")) return "keep" as const;
      const cell = target.closest<HTMLElement>("[data-widget-id]");
      const id = cell?.dataset.widgetId;
      if (!cell || !id) return null;
      const rect = cell.getBoundingClientRect();
      if (x < rect.left + rect.width / 2) return id;
      const at = draft.findIndex((w) => w.id === id);
      return draft[at + 1]?.id ?? null;
    };
    let before: string | null | undefined;
    return {
      move: (x, _y, target) => {
        const next = aim(x, target);
        if (next === "keep") return;
        before = next;
        setIncoming((current) =>
          current && current.before !== next
            ? { ...current, before: next }
            : current,
        );
      },
      drop: (x, _y, target) => {
        const next = aim(x, target);
        const at = next === "keep" ? before : next;
        setIncoming(null);
        if (at === undefined) return false;
        addFromPanel({ ...widget, id: randomId().slice(0, 12) }, at);
        return true;
      },
      cancel: () => setIncoming(null),
    };
  };

  // The highlight ends; the widget wiggles along with the rest again.
  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(null), 1500);
    return () => clearTimeout(timer);
  }, [justAdded]);

  // Notes are written in place, outside edit mode, and are private — kept
  // when the person presses the note's own "Save".
  const noteContext = {
    canWrite: true,
    save: async (widgetId: string, pages: NotePage[]) => {
      // Plain JSON only — whatever an editor handed over.
      const plain = JSON.parse(JSON.stringify(pages)) as NotePage[];
      const result = await saveDashboardNote(target, widgetId, plain);
      return "ok" in result;
    },
  };

  const navigate = (patch: { range?: RangeKey; scope?: DashboardScope }) => {
    const params = new URLSearchParams(window.location.search);
    if (patch.range) params.set("range", patch.range);
    if (patch.scope) params.set("scope", patch.scope);
    startTransition(async () => {
      router.replace(`${pathname}?${params}`);
      await setDashboardPrefs(target, patch);
    });
  };

  // One main way to save, the rest behind its arrow — plus the way back to
  // the default while nothing is changed.
  const moreItems = resetLevel
    ? [
        {
          value: "reset",
          label: t(resetLevel === "shared" ? "resetShared" : "resetPersonal"),
          icon: <Icon icon="lucide:rotate-ccw" width={15} />,
        },
      ]
    : [];
  const saveMain = () =>
    canSave ? (dirty ? save("personal") : setEditing(false)) : saveAsView();
  const saveItems = [
    ...(layout.canEditShared && target.kind !== "view" && view.scope === "all"
      ? [
          {
            value: "shared",
            label: t("saveShared"),
            icon: <Icon icon="lucide:users" width={15} />,
            hint: t("hintShared"),
          },
        ]
      : []),
    ...(canSave
      ? [
          {
            value: "view",
            label: t("saveAsView"),
            icon: <Icon icon="lucide:layers" width={15} />,
          },
        ]
      : []),
  ];

  return (
    <div
      className={styles.page}
      data-editing={editing || undefined}
      // Moves aside for the add-widget panel instead of lying dimmed under
      // it (`appShell`, `widgetPanel`), as an issue's page does.
      data-dashboard-page
    >
      <DashboardWidgetPanel
        open={editing && panelOpen}
        onClose={() => setPanelOpen(false)}
        unit={view.unit}
        issueBase={issueBase}
        workspaceSlug={workspaceSlug}
        kind={target.kind}
        workspaceId={newView.workspaceId}
        customWidgets={customs}
        onCustoms={setCustoms}
        load={(list) => loadWidgetData(target, list, view.range, view.scope)}
        lookups={lookups}
        area={area}
        undo={{ label: t("undo"), run: () => stepTo("undo") }}
        onAdd={(widget) => addFromPanel(widget)}
        onDragOut={pullIn}
      />
      <div className={styles.toolbar}>
        {editing ? (
          <EditBar
            add={{
              label: t("add"),
              shortLabel: t("addShort"),
              run: openGallery,
            }}
            mode={
              isPhone ? undefined : (
                <SegmentedControl
                  variant="surface"
                  value={compact ? "compact" : "wide"}
                  onChange={(next) => setCompact(next === "compact")}
                  items={[
                    {
                      value: "wide",
                      label: t("screenWide"),
                      icon: <Icon icon="lucide:monitor" width={14} />,
                    },
                    {
                      value: "compact",
                      label: t("screenCompact"),
                      icon: <Icon icon="lucide:smartphone" width={14} />,
                    },
                  ]}
                />
              )
            }
            history={{
              canUndo: history.canUndo,
              canRedo: history.canRedo,
              undo: () => stepTo("undo"),
              redo: () => stepTo("redo"),
              undoLabel: t("undo"),
              redoLabel: t("redo"),
            }}
            dirty={dirty}
            unsavedLabel={t("unsaved")}
            pending={pending}
            cancelLabel={t("cancel")}
            onCancel={discard}
            shortcuts={!hasOpenModal}
            save={{
              label: canSave
                ? target.kind === "view"
                  ? t("save")
                  : t("savePersonal")
                : t("saveAsView"),
              phoneLabel: canSave ? t("save") : t("saveAsView"),
              onClick: saveMain,
              items: saveItems,
              menuLabel: t("saveOptions"),
              onPick: (value) => {
                if (value === "view") saveAsView();
                else if (value === "shared")
                  dirty ? save("shared") : setEditing(false);
              },
            }}
            more={{
              label: t("more"),
              items: moreItems,
              onPick: async (value) => {
                if (
                  value === "reset" &&
                  resetLevel &&
                  (await confirm({
                    title: t("resetTitle"),
                    description: t("resetBody"),
                    confirmLabel: t("reset"),
                    cancelLabel: t("keepEditing"),
                    danger: true,
                  }))
                )
                  reset(resetLevel);
              },
            }}
          />
        ) : (
          <>
            <span className={styles.range}>
              <RangePicker
                value={view.range}
                onChange={(range) => navigate({ range })}
                label={td("range")}
                labelFor={(range) => td(`range_${range}`)}
              />
            </span>
            {view.canViewAll ? (
              <span className={styles.scope}>
                <ScopePicker
                  value={view.scope}
                  onChange={(scope) => navigate({ scope })}
                  label={td("scope")}
                  labelFor={(scope) => td(`scope_${scope}`)}
                />
              </span>
            ) : (
              <span className={styles.hint}>{td("scopeMineHint")}</span>
            )}
            <span className={styles.spacer} />
            {layout.personal && (
              <span className={styles.personal} title={t("personalBadge")}>
                <Icon icon="lucide:user-pen" width={13} />
                <span className={styles.personalText}>
                  {t("personalBadge")}
                </span>
              </span>
            )}
            {/* On a phone just the icon — the row has no room for words. */}
            <span className={styles.notPhone}>
              <Button
                variant="elevated"
                size="sm"
                icon={<Icon icon="lucide:layout-dashboard" width={15} />}
                onClick={startEditing}
              >
                {t("edit")}
              </Button>
            </span>
            <span className={styles.onlyPhone}>
              <Button
                variant="elevated"
                size="sm"
                icon={<Icon icon="lucide:pencil" width={16} />}
                aria-label={t("edit")}
                title={t("edit")}
                onClick={startEditing}
              />
            </span>
          </>
        )}
      </div>

      <NoteContext.Provider value={noteContext}>
        <div
          ref={frameRef}
          className={styles.frame}
          data-compact={(editing && compact) || undefined}
        >
          <ul className={styles.grid} {...hold}>
            {widgets.map((widget, index) => (
              <Fragment key={widget.id}>
                {incoming?.before === widget.id && (
                  <li
                    key="drop-slot"
                    className={`${styles.cell} ${styles.dropSlot}`}
                    data-size={incoming.size}
                    data-drop-slot
                    aria-hidden="true"
                  />
                )}
                <li
                  className={styles.cell}
                  data-size={widget.size}
                  data-widget-id={widget.id}
                  data-new={widget.id === justAdded || undefined}
                  draggable={editing}
                  onDragStart={(event) => {
                    dragId.current = widget.id;
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(event) => {
                    if (!editing || !dragId.current) return;
                    event.preventDefault();
                    if (dragId.current !== widget.id) {
                      const from = dragId.current;
                      setDraft((list) => moveWidgetTo(list, from, widget.id));
                    }
                  }}
                  onDragEnd={() => {
                    dragId.current = null;
                  }}
                >
                  <Widget
                    widget={widget}
                    data={data[widget.id]}
                    unit={view.unit}
                    issueBase={issueBase}
                    workspaceSlug={workspaceSlug}
                  />
                  {editing && (
                    <>
                      {/* The whole widget opens its settings; the two controls
                      sit above that layer. */}
                      <button
                        type="button"
                        className={styles.cover}
                        aria-label={t("settingsFor", { name: titleOf(widget) })}
                        onClick={() => openSettings(widget)}
                      />
                      <Button
                        variant="elevated"
                        size="sm"
                        className={styles.remove}
                        icon={<Icon icon="lucide:x" width={14} />}
                        aria-label={t("removeNamed", { name: titleOf(widget) })}
                        title={t("remove")}
                        onClick={() => remove(widget.id)}
                      />
                      {/* Touch: no dragging — move with the arrows instead. */}
                      <fieldset className={styles.moves} aria-label={t("move")}>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Icon icon="lucide:arrow-up" width={14} />}
                          aria-label={t("moveEarlier")}
                          title={t("moveEarlier")}
                          disabled={index === 0}
                          onClick={() => shift(widget.id, -1)}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Icon icon="lucide:arrow-down" width={14} />}
                          aria-label={t("moveLater")}
                          title={t("moveLater")}
                          disabled={index === widgets.length - 1}
                          onClick={() => shift(widget.id, 1)}
                        />
                      </fieldset>
                      {WIDGETS[widget.type].sizes.length > 1 && (
                        <fieldset
                          className={styles.sizes}
                          aria-label={t("size")}
                        >
                          <SegmentedControl
                            variant="surface"
                            value={widget.size}
                            onChange={(size) =>
                              update({
                                ...widget,
                                size: size as typeof widget.size,
                              })
                            }
                            items={WIDGETS[widget.type].sizes.map((size) => ({
                              value: size,
                              label: t(`sizeShort_${size}`),
                            }))}
                          />
                        </fieldset>
                      )}
                    </>
                  )}
                </li>
              </Fragment>
            ))}
            {incoming?.before === null && (
              <li
                key="drop-slot"
                className={`${styles.cell} ${styles.dropSlot}`}
                data-size={incoming.size}
                data-drop-slot
                aria-hidden="true"
              />
            )}
            {editing && (
              <li className={styles.addCell}>
                <button
                  type="button"
                  className={styles.addTile}
                  onClick={openGallery}
                >
                  <Icon icon="lucide:plus" width={22} />
                  {t("add")}
                </button>
              </li>
            )}
          </ul>
          {widgets.length === 0 && !editing && (
            <div className={styles.emptyPage}>
              <p>{t("emptyDashboard")}</p>
              <Button variant="primary" onClick={startEditing}>
                {t("edit")}
              </Button>
            </div>
          )}
        </div>
      </NoteContext.Provider>
    </div>
  );
}
