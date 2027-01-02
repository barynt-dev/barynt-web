"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import type { FilterLabelLookups } from "@/features/issues/filters/filterLabels";
import { useOpenViewModal } from "@/features/views/useOpenViewModal";
import type { EditBarProps } from "@/features/widgets/edit/EditBar";
import { useHistory } from "@/features/widgets/edit/useHistory";
import { useHoldToEdit } from "@/features/widgets/edit/useHoldToEdit";
import type { PanelDrag } from "@/features/widgets/gallery/WidgetPanel";
import { useHasOpenModal, useSideModals } from "@/lib/context";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { useUI } from "@/lib/ui-store";
import { randomId } from "@/lib/utils/id";
import { type DragPointer, startPointerDrag } from "@/lib/utils/pointerDrag";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import {
  loadWidgetData,
  resetDashboardWidgets,
  saveDashboardWidgets,
} from "../actions";
import styles from "../dashboard.module.scss";
import { WidgetSettings } from "../settings/WidgetSettings";
import { WidgetFieldsProvider } from "../tiles/fieldNames";
import { useWidgetTitle } from "../tiles/Widget";
import type { DashboardView, WidgetDataMap } from "../types";
import {
  type CustomWidgetEntry,
  moveWidgetTo,
  type Widget as WidgetModel,
} from "../widgets";

export interface DashboardWidgetEditOptions {
  view: DashboardView;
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
  "audience",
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

export function useDashboardWidgetEdit({
  view,
  lookups,
  area,
  newView,
}: DashboardWidgetEditOptions) {
  const t = useTranslations("widgets");
  const { toast } = useUI();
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
  const [previewData, setPreviewData] = useState<WidgetDataMap>({});
  const [pending, startTransition] = useTransition();
  /** Marks the new widget for a short highlight. */
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const cleanupDrag = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<{ id: string; over?: string } | null>(null);
  useEffect(() => () => cleanupDrag.current?.(), []);
  /** A widget pulled out of the panel: its size, and the widget it would
   *  go before (`null` the end; unset while not over the dashboard). */
  const [incoming, setIncoming] = useState<{
    size: WidgetModel["size"];
    before?: string | null;
  } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const previousDraft = useRef(saved);
  const previewRequests = useRef(
    new Map<string, { timer?: ReturnType<typeof setTimeout> }>(),
  );

  useEffect(() => {
    const requests = previewRequests.current;
    return () => {
      for (const request of requests.values()) clearTimeout(request.timer);
      requests.clear();
    };
  }, []);

  const openViewModal = useOpenViewModal();
  // The draft is what shows while editing; leaving edit mode either saves
  // it or throws it away.
  const widgets = editing ? draft : saved;
  const data = editing ? { ...view.data, ...previewData } : view.data;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const canSave = target.kind !== "view" || layout.canEdit;

  useEffect(() => {
    const requests = previewRequests.current;
    if (!editing) {
      for (const request of requests.values()) clearTimeout(request.timer);
      requests.clear();
      previousDraft.current = saved;
      return;
    }

    const before = new Map(
      previousDraft.current.map((widget) => [widget.id, widget]),
    );
    previousDraft.current = draft;
    const ids = new Set(draft.map((widget) => widget.id));
    for (const [id, request] of requests) {
      if (ids.has(id)) continue;
      clearTimeout(request.timer);
      requests.delete(id);
    }

    for (const widget of draft) {
      const previous = before.get(widget.id);
      if (previous && !needsData(previous, widget)) continue;
      clearTimeout(requests.get(widget.id)?.timer);
      const request: { timer?: ReturnType<typeof setTimeout> } = {};
      requests.set(widget.id, request);
      // The response can arrive after another settings change or after leaving edit mode.
      const load = async () => {
        try {
          const result = await loadWidgetData(
            target,
            [widget],
            view.range,
            view.scope,
          );
          if (result && requests.get(widget.id) === request)
            setPreviewData((current) => ({ ...current, ...result }));
        } catch {
          // Keep the last preview if loading fails.
        } finally {
          if (requests.get(widget.id) === request) requests.delete(widget.id);
        }
      };
      if (previous) request.timer = setTimeout(() => void load(), 350);
      else void load();
    }
  }, [draft, editing, saved, target, view.range, view.scope]);

  const update = (next: WidgetModel) =>
    setDraft((list) =>
      list.map((widget) => (widget.id === next.id ? next : widget)),
    );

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
    setPreviewData({});
    history.reset(saved);
    setEditing(true);
  };

  const stepTo = (step: "undo" | "redo") => history[step]();
  function dragWidget(
    source: HTMLElement,
    pointer: DragPointer,
    pickedUp = false,
  ) {
    const id = source.dataset.widgetId;
    if (!id || cleanupDrag.current) return;
    const targetId = (target: Element | null) => {
      const cell = target?.closest<HTMLElement>("li[data-widget-id]");
      if (cell && cell !== source && frameRef.current?.contains(cell))
        return cell.dataset.widgetId;
    };
    cleanupDrag.current = startPointerDrag(pointer, {
      source,
      pickedUp,
      ghostClass: styles.widgetGhost,
      onStart: () => setDrag({ id }),
      onMove: (_x, _y, target) => {
        const over = targetId(target);
        setDrag((current) =>
          current && current.over !== over ? { id, over } : current,
        );
      },
      onDrop: (_x, _y, target) => {
        const over = targetId(target);
        setDrag(null);
        if (over) setDraft((list) => moveWidgetTo(list, id, over));
      },
      onCancel: () => setDrag(null),
      onFinish: () => {
        cleanupDrag.current = null;
      },
    });
  }

  const hold = useHoldToEdit(
    "li[data-widget-id]",
    (source, pointer) => {
      startEditing();
      dragWidget(source, pointer, true);
    },
    { enabled: !editing && !pending },
  );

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
    { enabled: editing && !hasOpenModal && !panelOpen && !drag },
  );

  const commitLayout = (
    action: () => ReturnType<typeof saveDashboardWidgets>,
  ) =>
    startTransition(async () => {
      try {
        const result = await action();
        if ("ok" in result) {
          // The action revalidates the route and returns the updated dashboard.
          discard();
          return;
        }
      } catch {
        // Keep the draft available for another attempt.
      }
      toast(t("layoutSaveError"));
    });

  const save = (level: "personal" | "shared") =>
    commitLayout(() => saveDashboardWidgets(target, draft, level));

  const reset = (level: "personal" | "shared") =>
    commitLayout(() => resetDashboardWidgets(target, level));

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
        // The modal renders outside the dashboard — the field names again.
        <WidgetFieldsProvider fields={lookups.customFields}>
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
        </WidgetFieldsProvider>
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

  const bar: EditBarProps = {
    add: { label: t("add"), shortLabel: t("addShort"), run: openGallery },
    mode: isPhone ? undefined : (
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
    ),
    history: {
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      undo: () => stepTo("undo"),
      redo: () => stepTo("redo"),
      undoLabel: t("undo"),
      redoLabel: t("redo"),
    },
    dirty,
    unsavedLabel: t("unsaved"),
    pending,
    cancelLabel: t("cancel"),
    onCancel: discard,
    shortcuts: !hasOpenModal,
    save: {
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
        else if (value === "shared") dirty ? save("shared") : setEditing(false);
      },
    },
    more: {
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
    },
  };

  return {
    addFromPanel,
    bar,
    compact,
    customs,
    data,
    drag,
    dragWidget,
    editing,
    frameRef,
    hold,
    incoming,
    justAdded,
    openGallery,
    openSettings,
    panelOpen,
    pending,
    pullIn,
    remove,
    setCustoms,
    setPanelOpen,
    shift,
    startEditing,
    startTransition,
    stepTo,
    titleOf,
    update,
    widgets,
  };
}
