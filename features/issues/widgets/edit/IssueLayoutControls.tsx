"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { CustomFieldModal } from "@/features/custom-fields/components/CustomFieldModal/CustomFieldModal";
import type { IssueComposerData } from "@/features/issues/types";
import {
  loadIssueLayout,
  saveIssueLayout,
} from "@/features/issues/widgets/issue-layout-actions";
import {
  defaultIssueLayout,
  ISSUE_LAYOUT_VARIANTS,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutVariant,
  normalizeIssuePropertyGroups,
  sameIssueLayout,
  withDiscussionGroup,
  withIssueCustomFields,
} from "@/features/issues/widgets/model/issue-layout";
import {
  issueCustomFieldWidget,
  issueCustomKind,
} from "@/features/issues/widgets/model/issue-widgets";
import { setProjectFieldVisibility } from "@/features/projects/actions";
import {
  type DetailFieldKey,
  visibleDetailFields,
} from "@/features/projects/detail-fields";
import { EditBar } from "@/features/widgets/edit/EditBar";
import {
  HISTORY_MERGE_MS,
  type HistorySteps,
  moveHistoryStep,
  recordHistoryStep,
} from "@/features/widgets/edit/history";
import { useHasOpenModal, useSideModals } from "@/lib/context";
import type { FieldDefinition } from "@/lib/custom-fields";
import { useUI } from "@/lib/ui-store";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { IssueDetail } from "@/types";
import styles from "../../detail/issueDetail.module.scss";
import { IssueWidgetPanel } from "../gallery/IssueWidgetPanel";
import type { IssueWidgetDropHost } from "./issueWidgetDrop";

type LoadedIssueLayout = NonNullable<
  Awaited<ReturnType<typeof loadIssueLayout>>
>;

/** What each project's layout was last seen as, so the next issue of it
 *  opens in it right away. Only written in the browser: on the server it
 *  would be shared between people. */
const layoutCache = new Map<string, LoadedIssueLayout>();

/**
 * `initial` is the layout the server already loaded for this project; with
 * it the first render is the right one. Without it, and nothing cached,
 * `loading` holds until it arrives — showing the standard view in the
 * meantime would make the page visibly rearrange itself.
 */
export function useIssueLayout(
  projectId: string,
  /** The version this screen shows. */
  screen: IssueLayoutVariant,
  initial?: LoadedIssueLayout | null,
  /** The project's switched-off fields, as stored (BARY-31). */
  hiddenFields: readonly string[] = [],
  /** The workspace's custom fields: each is a widget of its own. */
  customFields: readonly FieldDefinition[] = [],
) {
  const t = useTranslations("issueLayout");
  const { toast } = useUI();
  const router = useRouter();
  /**
   * A field just switched on or off from the editor: shown that way at once,
   * until the project's stored list (`from`) changes — then that is the
   * truth again, normally the same list.
   */
  const [fieldWish, setFieldWish] = useState<{
    projectId: string;
    from: string;
    hidden: string[];
  }>();
  const storedFields = hiddenFields.join(",");
  const hidden =
    fieldWish?.projectId === projectId && fieldWish.from === storedFields
      ? fieldWish.hidden
      : [...hiddenFields];
  const [stored, setStored] = useState<{
    projectId: string;
    result: LoadedIssueLayout;
  }>();
  /** The project whose layout couldn't be loaded: standard view then. */
  const [failed, setFailed] = useState<string>();
  /** Unsaved changes, one per project and version (`draftKey`). */
  const [drafts, setDrafts] = useState<Record<string, IssueLayout>>({});
  /** The latest drafts, so changes made in one tick build on each other. */
  const latest = useRef(drafts);
  const [steps, setSteps] = useState<Record<string, HistorySteps<IssueLayout>>>(
    {},
  );
  const lastChange = useRef(0);
  /** Widgets without content show examples while arranging. */
  const [examples, setExamples] = useState(true);
  const [pending, startTransition] = useTransition();
  /** The issue in edit mode, for widgets pulled out of the panel. */
  const dropHost = useRef<IssueWidgetDropHost | null>(null);
  /** Edit mode, as on the dashboard: only there widgets move and change. It
   *  belongs to the screen it was started on; `preview` is the other version,
   *  picked there to arrange it too. */
  const [editSession, setEditSession] = useState<{
    key: string;
    preview?: IssueLayoutVariant;
  }>();
  const draftKey = (variant: IssueLayoutVariant) => `${projectId}:${variant}`;

  const session =
    editSession?.key === draftKey(screen) ? editSession : undefined;
  const variant = session?.preview ?? screen;

  useEffect(() => {
    if (initial !== undefined) return;
    let current = true;
    loadIssueLayout(projectId)
      .then((result) => {
        if (result) layoutCache.set(projectId, result);
        if (!current) return;
        if (result) setStored({ projectId, result });
        else setFailed(projectId);
      })
      .catch(() => {
        if (current) setFailed(projectId);
      });
    return () => {
      current = false;
    };
  }, [initial, projectId]);

  const loaded =
    stored?.projectId === projectId
      ? stored.result
      : initial === undefined
        ? (layoutCache.get(projectId) ?? null)
        : initial;
  const fieldIds = customFields.map(({ id }) => id).join(",");
  // A field made while arranging (or by someone else meanwhile) joins the
  // open drafts too, not only the saved layouts.
  const [draftFields, setDraftFields] = useState(fieldIds);
  if (draftFields !== fieldIds) {
    setDraftFields(fieldIds);
    const ids = fieldIds ? fieldIds.split(",") : [];
    const next = Object.fromEntries(
      Object.entries(latest.current).map(([key, draft]) => [
        key,
        withIssueCustomFields(draft, ids),
      ]),
    );
    latest.current = next;
    setDrafts(next);
  }
  // New custom fields join their group, as if saved that way, so they
  // don't count as a change. Kept while nothing changes: the layout's
  // identity is what edit mode builds on.
  const saved = useMemo(() => {
    if (!loaded) return loaded;
    const ids = fieldIds ? fieldIds.split(",") : [];
    return {
      ...loaded,
      layouts: Object.fromEntries(
        ISSUE_LAYOUT_VARIANTS.map((each) => [
          each,
          withIssueCustomFields(loaded.layouts[each], ids),
        ]),
      ) as LoadedIssueLayout["layouts"],
    };
  }, [loaded, fieldIds]);
  const savedLayout = saved?.layouts[variant];
  const layout =
    drafts[draftKey(variant)] ??
    (session && savedLayout ? withDiscussionGroup(savedLayout) : savedLayout);
  /** The versions with changes of their own, whichever is on screen. */
  const changed = ISSUE_LAYOUT_VARIANTS.filter((each) => {
    const draft = drafts[draftKey(each)];
    return draft && saved && !sameIssueLayout(draft, saved.layouts[each]);
  });
  const dropDrafts = () => {
    const next = { ...latest.current };
    for (const each of ISSUE_LAYOUT_VARIANTS) delete next[draftKey(each)];
    latest.current = next;
    setDrafts(next);
    setSteps({});
    lastChange.current = 0;
  };
  /** What a step goes back to or forward from when nothing is drafted yet. */
  const base = savedLayout && withDiscussionGroup(savedLayout);
  const current = steps[draftKey(variant)];
  const step = (back: boolean) => {
    const key = draftKey(variant);
    const own = steps[key];
    const from = latest.current[key] ?? base;
    const target = back ? own?.past.at(-1) : own?.future[0];
    if (!own || !from || !target) return;
    latest.current = { ...latest.current, [key]: target };
    setDrafts(latest.current);
    lastChange.current = 0;
    setSteps({
      ...steps,
      [key]: moveHistoryStep(own, from, back ? "undo" : "redo"),
    });
  };
  const stop = () => {
    setEditSession(undefined);
    dropDrafts();
  };

  return {
    /** The version being shown. */
    variant,
    /** Set while the screen shows the other version than its own. */
    preview: session?.preview,
    /** Whether this screen can arrange the other version too. */
    canPreview: screen === "wide",
    show: (next: IssueLayoutVariant) =>
      setEditSession({
        key: draftKey(screen),
        ...(next !== screen && { preview: next }),
      }),
    layout,
    savedLayout,
    loading: initial === undefined && !saved && failed !== projectId,
    pending,
    editing: !!layout && !!session,
    dropHost,
    examples,
    setExamples,
    start: () => setEditSession({ key: draftKey(screen) }),
    /** Both saved versions, as they show now. */
    layouts: saved?.layouts,
    /**
     * Takes another layout (a template, another project's) as an unsaved
     * change of both versions and opens edit mode: it is kept only once
     * saved, for oneself or as a default; undo goes back.
     */
    adopt: (layouts: Record<IssueLayoutVariant, IssueLayout>) => {
      if (!saved || pending) return;
      const next = { ...latest.current };
      const history = { ...steps };
      for (const each of ISSUE_LAYOUT_VARIANTS) {
        const key = draftKey(each);
        const before = next[key] ?? withDiscussionGroup(saved.layouts[each]);
        next[key] = normalizeIssuePropertyGroups(
          withDiscussionGroup(
            withIssueCustomFields(
              layouts[each],
              customFields.map(({ id }) => id),
            ),
          ),
        );
        history[key] = recordHistoryStep(
          history[key] ?? { past: [], future: [] },
          before,
          false,
        );
      }
      latest.current = next;
      setDrafts(next);
      setSteps(history);
      lastChange.current = 0;
      setEditSession({ key: draftKey(screen) });
    },
    /** Leaves edit mode and throws unsaved changes away. */
    cancel: stop,
    permissions: saved?.permissions,
    /** The fields this project shows, with a switch just made counted —
     *  its custom ones as `cf:<id>`. Typed as the built-in ones: only
     *  `isIssueLayoutFieldVisible` asks for those, everything else checks
     *  a built-in field with `has`. */
    visibleFields: new Set<string>([
      ...visibleDetailFields(hidden),
      ...customFields
        .filter(
          ({ id, projectId: own }) =>
            (own === null || own === projectId) &&
            !hidden.includes(issueCustomFieldWidget(id)),
        )
        .map(({ id }) => issueCustomFieldWidget(id)),
    ]) as ReadonlySet<string> as Set<DetailFieldKey>,
    /**
     * Switches a field on or off for the whole project — the same setting
     * as the project's "Fields" page. A field switched on shows at once.
     */
    switchField: async (field: string, on: boolean) => {
      const next = on
        ? hidden.filter((key) => key !== field)
        : [...hidden.filter((key) => key !== field), field];
      const wish = { projectId, from: storedFields, hidden: next };
      setFieldWish(wish);
      const result = await setProjectFieldVisibility(projectId, next).catch(
        () => null,
      );
      if (!result || "error" in result) {
        // Back to what the project holds.
        setFieldWish((current) => (current === wish ? undefined : current));
        toast(t("fieldSwitchError"));
        return false;
      }
      toast(t(on ? "fieldOn" : "fieldOff"));
      // Board, list and filters read it from the server.
      router.refresh();
      return true;
    },
    dirty: changed.length > 0,
    canUndo: !!current?.past.length,
    canRedo: !!current?.future.length,
    undo: () => step(true),
    redo: () => step(false),
    change: (update: (draft: IssueLayout) => IssueLayout) => {
      if (!savedLayout || pending) return;
      const key = draftKey(variant);
      const before = latest.current[key] ?? withDiscussionGroup(savedLayout);
      // Every change passes through here, so removing the last member of
      // a property group (or any other edit) can't leave a broken group.
      const after = normalizeIssuePropertyGroups(update(before));
      if (after === before) return before;
      latest.current = { ...latest.current, [key]: after };
      setDrafts(latest.current);
      // Changes close together (typing, a slider) are one step.
      const now = Date.now();
      const merge = now - lastChange.current < HISTORY_MERGE_MS;
      lastChange.current = now;
      setSteps((all) => {
        const own = all[key] ?? { past: [], future: [] };
        return {
          ...all,
          [key]: recordHistoryStep(own, before, merge),
        };
      });
      return after;
    },
    save: (scope: "personal" | "project" | "workspace") => {
      if (!layout || !saved) return;
      // Every changed version is saved, not only the one on screen. As a
      // default the one on screen is worth saving even unchanged: that hands
      // one's own view to everyone.
      const versions = new Set(changed);
      if (scope !== "personal") versions.add(variant);
      // Nothing changed: just leave — writing the unchanged layout as one's
      // own would freeze the default for this person.
      if (!versions.size) {
        stop();
        return;
      }
      startTransition(async () => {
        try {
          let result: LoadedIssueLayout | null = null;
          for (const each of versions) {
            result = await saveIssueLayout(
              projectId,
              scope,
              drafts[draftKey(each)] ?? saved.layouts[each],
              each,
            );
            if (!result) break;
          }
          if (result) {
            // A workspace default reaches every project: load those anew.
            if (scope === "workspace") layoutCache.clear();
            layoutCache.set(projectId, result);
            setStored({ projectId, result });
            stop();
            toast(t(scope === "personal" ? "saved" : "defaultSaved"));
            return;
          }
        } catch {
          // Keep the changed layout available for a retry.
        }
        toast(t("saveError"));
      });
    },
  };
}

export type IssueLayoutControls = ReturnType<typeof useIssueLayout>;

/** Edit mode's own bar: add a widget, step back, cancel, save — the same
 *  `EditBar` as the dashboard's. */
export function IssueLayoutEditBar({
  compact = false,
  controls,
  visibleFields,
  issue,
  data,
}: {
  /** The side panel: undo and redo stay beside "add" whatever the width. */
  compact?: boolean;
  controls: IssueLayoutControls;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  data: IssueComposerData;
}) {
  const t = useTranslations();
  const [panelOpen, setPanelOpen] = useState(false);
  const hasOpenModal = useHasOpenModal();
  // Beside the page like a widget's settings; a sheet on a phone.
  const side = useSideModals();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const router = useRouter();
  if (!controls.editing) return null;
  /** Where a field made here lives: the project, or else the workspace —
   *  whichever this person may define fields for. */
  const fieldScope = controls.permissions?.customFields;
  const items = [
    ...(controls.permissions?.project
      ? [
          {
            value: "project",
            label: t("issueLayout.saveProject"),
            icon: <Icon icon="lucide:folder" width={15} />,
          },
        ]
      : []),
    ...(controls.permissions?.workspace
      ? [
          {
            value: "workspace",
            label: t("issueLayout.saveWorkspace"),
            icon: <Icon icon="lucide:users" width={15} />,
          },
        ]
      : []),
  ];
  const moreItems = [
    {
      value: "examples",
      label: t("issueLayout.examples"),
      icon: (
        <Icon
          icon={controls.examples ? "lucide:square-check" : "lucide:square"}
          width={15}
        />
      ),
    },
    {
      value: "reset",
      label: t("issueLayout.reset"),
      icon: <Icon icon="lucide:rotate-ccw" width={15} />,
    },
  ];
  return (
    <div className={styles.issueLayoutBar}>
      {controls.layout && (
        <IssueWidgetPanel
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          layout={controls.layout}
          saved={controls.savedLayout}
          visibleFields={visibleFields}
          issue={issue}
          data={data}
          onAdd={(update, added, incoming) => {
            // Dropped earlier without its members: into the kept slot.
            const kept =
              incoming && controls.dropHost.current?.takeReserved(incoming);
            controls.change(kept || update);
            revealAddedWidget(added, !kept);
          }}
          onLeaveDetail={() => controls.dropHost.current?.release()}
          onDragOut={(incoming) => {
            const drag = controls.dropHost.current?.start(incoming);
            if (!drag) return null;
            return {
              ...drag,
              drop: (x, y, target) => {
                const landed = drag.drop(x, y, target);
                // Where it was dropped is in view already.
                if (landed === true) revealAddedWidget(incoming.field, false);
                return landed;
              },
            };
          }}
          undo={{ label: t("issueLayout.undo"), run: controls.undo }}
          switchFieldOn={
            controls.permissions?.fields
              ? (field) => controls.switchField(field, true)
              : undefined
          }
          createCustomField={
            fieldScope
              ? () => {
                  // The window opens over the page; the new field then
                  // joins its group there (`withIssueCustomFields`).
                  setPanelOpen(false);
                  side.swap();
                  side.open(
                    ({ close }) => (
                      <CustomFieldModal
                        workspaceId={data.workspaceId}
                        projectId={
                          fieldScope === "project" ? issue.project : null
                        }
                        onDone={() => router.refresh()}
                        close={close}
                        sheet={isPhone}
                        panel
                      />
                    ),
                    isPhone ? { placement: "bottom" } : { placement: "left" },
                  );
                }
              : undefined
          }
        />
      )}
      <EditBar
        compact={compact}
        add={{
          label: t("issueLayout.restore"),
          shortLabel: t("issueLayout.addShort"),
          run: () => setPanelOpen(true),
        }}
        // Which of the two versions is being arranged: a wide screen picks,
        // the side panel and a phone only have their own.
        mode={
          controls.canPreview ? (
            <SegmentedControl
              variant="surface"
              value={controls.variant}
              onChange={(next) =>
                controls.show(next === "compact" ? "compact" : "wide")
              }
              items={[
                {
                  value: "wide",
                  label: t("issueLayout.screenWide"),
                  icon: <Icon icon="lucide:monitor" width={14} />,
                },
                {
                  value: "compact",
                  label: t("issueLayout.screenCompact"),
                  icon: <Icon icon="lucide:smartphone" width={14} />,
                },
              ]}
            />
          ) : undefined
        }
        history={{
          canUndo: controls.canUndo,
          canRedo: controls.canRedo,
          undo: controls.undo,
          redo: controls.redo,
          undoLabel: t("issueLayout.undo"),
          redoLabel: t("issueLayout.redo"),
        }}
        dirty={controls.dirty}
        unsavedLabel={t("views.unsaved")}
        pending={controls.pending}
        cancelLabel={t("actions.cancel")}
        onCancel={controls.cancel}
        shortcuts={!hasOpenModal}
        save={{
          label: t("issueLayout.saveMine"),
          phoneLabel: t("widgets.save"),
          onClick: () => controls.save("personal"),
          items,
          menuLabel: t("widgets.saveOptions"),
          onPick: (value) => {
            if (value === "project" || value === "workspace")
              controls.save(value);
          },
        }}
        more={{
          label: t("issueLayout.more"),
          items: moreItems,
          onPick: (value) => {
            if (value === "examples") controls.setExamples(!controls.examples);
            else if (value === "reset")
              controls.change(() => defaultIssueLayout(controls.variant));
          },
        }}
      />
    </div>
  );
}

/** Brings a freshly added widget into view. One that is nothing without
 *  content (a note, links, a page to embed) opens its settings right away:
 *  saved empty, it would not show at all. */
function revealAddedWidget(added: IssueLayoutField, scroll = true) {
  setTimeout(() => {
    const widget = [
      ...document.querySelectorAll<HTMLElement>(
        `[data-layout-field="${added}"]`,
      ),
    ].at(-1);
    if (scroll) widget?.scrollIntoView({ block: "center" });
    // Marked for a moment, so the eye finds what came in (a phone's panel
    // has just closed over it).
    if (widget) {
      widget.dataset.justAdded = "";
      setTimeout(() => delete widget.dataset.justAdded, 1600);
    }
    if (issueCustomKind(added) && widget?.querySelector("[data-widget-empty]"))
      widget.querySelector<HTMLElement>("[data-layout-cover]")?.click();
  }, 50);
}
