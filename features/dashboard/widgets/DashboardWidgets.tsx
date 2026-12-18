"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Fragment, useOptimistic } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { RangePicker } from "@/components/ui/charts/RangePicker/RangePicker";
import { ScopePicker } from "@/components/ui/charts/ScopePicker/ScopePicker";
import type { DashboardScope } from "@/features/dashboard/scope";
import { EditBar } from "@/features/widgets/edit/EditBar";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { RangeKey } from "@/lib/buckets";
import {
  loadWidgetData,
  saveDashboardNote,
  setDashboardPrefs,
} from "./actions";
import styles from "./dashboard.module.scss";
import {
  type DashboardWidgetEditOptions,
  useDashboardWidgetEdit,
} from "./edit/useDashboardWidgetEdit";
import { DashboardWidgetPanel } from "./gallery/DashboardWidgetPanel";
import { DashboardTile } from "./tiles/DashboardTile";
import { NoteContext } from "./tiles/NoteContext";
import type { NotePage } from "./widgets";

interface Props extends DashboardWidgetEditOptions {
  issueBase: string;
  workspaceSlug: string;
}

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
export function DashboardWidgets({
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
  const { target, layout } = view;
  const {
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
  } = useDashboardWidgetEdit({ view, lookups, area, newView });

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

  const [filters, selectFilters] = useOptimistic({
    range: view.range,
    scope: view.scope,
  });
  const changing = filters.range !== view.range || filters.scope !== view.scope;

  const navigate = (patch: { range?: RangeKey; scope?: DashboardScope }) => {
    // A second click can arrive before the first URL has committed.
    const next = { ...filters, ...patch };
    const params = new URLSearchParams(window.location.search);
    if (patch.range || filters.range !== view.range)
      params.set("range", next.range);
    if (patch.scope || filters.scope !== view.scope)
      params.set("scope", next.scope);
    startTransition(async () => {
      selectFilters(next);
      router.replace(`${pathname}?${params}`, { scroll: false });
      await setDashboardPrefs(target, patch);
    });
  };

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
          <EditBar {...bar} />
        ) : (
          <>
            <span className={styles.range}>
              <RangePicker
                value={filters.range}
                onChange={(range) => navigate({ range })}
                label={td("range")}
                labelFor={(range) => td(`range_${range}`)}
              />
            </span>
            {view.canViewAll ? (
              <span className={styles.scope}>
                <ScopePicker
                  value={filters.scope}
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
                disabled={pending}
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
                disabled={pending}
                onClick={startEditing}
              />
            </span>
          </>
        )}
      </div>

      <NoteContext.Provider value={noteContext}>
        <SegmentContent>
          <div
            key={JSON.stringify([view.range, view.scope, layout.widgets])}
            aria-busy={changing}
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
                  <DashboardTile
                    widget={widget}
                    data={data[widget.id]}
                    unit={view.unit}
                    issueBase={issueBase}
                    workspaceSlug={workspaceSlug}
                    justAdded={widget.id === justAdded}
                    dragging={drag?.id === widget.id}
                    dragOver={drag?.over === widget.id}
                    edit={
                      editing
                        ? {
                            title: titleOf(widget),
                            atStart: index === 0,
                            atEnd: index === widgets.length - 1,
                            onDrag: pending ? undefined : dragWidget,
                            onOpen: () => openSettings(widget),
                            onRemove: () => remove(widget.id),
                            onMove: (direction) => shift(widget.id, direction),
                            onChange: update,
                          }
                        : undefined
                    }
                  />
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
                  <Button
                    variant="outline"
                    dashed
                    size="lg"
                    full
                    type="button"
                    className={styles.addTile}
                    onClick={openGallery}
                    icon={<Icon icon="lucide:plus" width={22} />}
                  >
                    {t("add")}
                  </Button>
                </li>
              )}
            </ul>
            {widgets.length === 0 && !editing && (
              <div className={styles.emptyPage}>
                <p>{t("emptyDashboard")}</p>
                <Button
                  variant="primary"
                  disabled={pending}
                  onClick={startEditing}
                >
                  {t("edit")}
                </Button>
              </div>
            )}
          </div>
        </SegmentContent>
      </NoteContext.Provider>
    </div>
  );
}
