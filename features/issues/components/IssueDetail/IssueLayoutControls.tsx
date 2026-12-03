"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  DEFAULT_ISSUE_LAYOUT,
  ISSUE_LAYOUT_VARIANTS,
  type IssueLayout,
  type IssueLayoutVariant,
  normalizeIssuePropertyGroups,
  sameIssueLayout,
  withDiscussionGroup,
} from "@/features/issues/issue-layout";
import {
  loadIssueLayout,
  saveIssueLayout,
} from "@/features/issues/issue-layout-actions";
import { issueCustomKind } from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useModal } from "@/lib/context";
import { useUI } from "@/lib/ui-store";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { IssueDetail } from "@/types";
import { IssueAddWidget } from "./components/IssueAddWidget/IssueAddWidget";
import styles from "./issueDetail.module.scss";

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
) {
  const t = useTranslations("issueLayout");
  const { toast } = useUI();
  const [stored, setStored] = useState<{
    projectId: string;
    result: LoadedIssueLayout;
  }>();
  /** The project whose layout couldn't be loaded: standard view then. */
  const [failed, setFailed] = useState<string>();
  /** Unsaved changes, one per project and version (`draftKey`). */
  const [drafts, setDrafts] = useState<Record<string, IssueLayout>>({});
  /** Widgets without content show examples while arranging. */
  const [examples, setExamples] = useState(true);
  const [pending, startTransition] = useTransition();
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
  }, [projectId]);

  const saved =
    stored?.projectId === projectId
      ? stored.result
      : (initial ?? layoutCache.get(projectId) ?? null);
  const savedLayout = saved?.layouts[variant];
  const layout =
    drafts[draftKey(variant)] ??
    (session && savedLayout ? withDiscussionGroup(savedLayout) : savedLayout);
  /** The versions with changes of their own, whichever is on screen. */
  const changed = ISSUE_LAYOUT_VARIANTS.filter((each) => {
    const draft = drafts[draftKey(each)];
    return draft && saved && !sameIssueLayout(draft, saved.layouts[each]);
  });
  const dropDrafts = () =>
    setDrafts((current) => {
      const next = { ...current };
      for (const each of ISSUE_LAYOUT_VARIANTS) delete next[draftKey(each)];
      return next;
    });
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
    loading: !saved && failed !== projectId,
    pending,
    editing: !!layout && !!session,
    examples,
    setExamples,
    start: () => setEditSession({ key: draftKey(screen) }),
    /** Leaves edit mode and throws unsaved changes away. */
    cancel: stop,
    permissions: saved?.permissions,
    dirty: changed.length > 0,
    change: (update: (draft: IssueLayout) => IssueLayout) => {
      if (!savedLayout || pending) return;
      const key = draftKey(variant);
      setDrafts((current) => ({
        ...current,
        // Every change passes through here, so removing the last member of
        // a property group (or any other edit) can't leave a broken group.
        [key]: normalizeIssuePropertyGroups(
          update(current[key] ?? withDiscussionGroup(savedLayout)),
        ),
      }));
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

/** The way into edit mode, next to the issue's other header actions. */
export function IssueLayoutEditButton({
  controls,
}: {
  controls: IssueLayoutControls;
}) {
  const t = useTranslations("issueLayout");
  if (!controls.layout || controls.editing) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={<Icon icon="lucide:layout-dashboard" width={15} />}
      aria-label={t("edit")}
      title={t("edit")}
      onClick={controls.start}
    />
  );
}

/** Edit mode's own bar: add a widget, cancel, save. */
export function IssueLayoutEditBar({
  controls,
  visibleFields,
  issue,
  data,
}: {
  controls: IssueLayoutControls;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  data: IssueComposerData;
}) {
  const t = useTranslations();
  if (!controls.editing) return null;
  return (
    <div className={styles.issueLayoutBar}>
      {/* Which of the two versions is being arranged: a wide screen picks,
          the side panel and a phone only have their own. */}
      <div className={styles.issueLayoutVariant}>
        {controls.canPreview ? (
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
        ) : (
          <>
            <Icon icon="lucide:smartphone" width={14} aria-hidden="true" />
            {t("issueLayout.variant_compact")}
          </>
        )}
      </div>
      <IssueLayoutAddButton
        controls={controls}
        visibleFields={visibleFields}
        issue={issue}
        data={data}
      />
      <span className={styles.issueLayoutHint}>
        {t("issueLayout.hintEdit")}
      </span>
      <span className={styles.issueLayoutSpacer} />
      <span title={t("issueLayout.examplesHint")}>
        <Switch
          checked={controls.examples}
          onChange={controls.setExamples}
          label={t("issueLayout.examples")}
        />
      </span>
      {controls.dirty && (
        <span className={styles.issueLayoutBadge} role="status">
          {t("views.unsaved")}
        </span>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={controls.pending}
        onClick={controls.cancel}
      >
        {t("actions.cancel")}
      </Button>
      {controls.permissions?.project && (
        <Button
          variant="elevated"
          size="sm"
          icon={<Icon icon="lucide:folder" width={14} />}
          disabled={controls.pending}
          onClick={() => controls.save("project")}
        >
          {t("issueLayout.saveProject")}
        </Button>
      )}
      {controls.permissions?.workspace && (
        <Button
          variant="elevated"
          size="sm"
          icon={<Icon icon="lucide:users" width={14} />}
          disabled={controls.pending}
          onClick={() => controls.save("workspace")}
        >
          {t("issueLayout.saveWorkspace")}
        </Button>
      )}
      <Button
        variant="primary"
        size="sm"
        disabled={controls.pending}
        onClick={() => controls.save("personal")}
      >
        {t("issueLayout.saveMine")}
      </Button>
    </div>
  );
}

/** Opens the window that adds widgets, see `IssueAddWidget`. */
function IssueLayoutAddButton({
  controls,
  visibleFields,
  issue,
  data,
}: {
  controls: IssueLayoutControls;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  data: IssueComposerData;
}) {
  const t = useTranslations("issueLayout");
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const layout = controls.layout;
  if (!layout) return null;
  return (
    <Button
      variant="primary"
      size="sm"
      className={styles.issueLayoutAdd}
      disabled={controls.pending}
      icon={<Icon icon="lucide:plus" width={14} />}
      onClick={() =>
        openModal(
          ({ close }) => (
            <IssueAddWidget
              layout={layout}
              saved={controls.savedLayout}
              visibleFields={visibleFields}
              issue={issue}
              data={data}
              sheet={isPhone}
              onAdd={(update, added) => {
                controls.change(update);
                // The new widget may sit further down than the screen. One
                // that is nothing without content (a note, links, a page to
                // embed) opens its settings right away: saved empty, it
                // would not show at all.
                setTimeout(() => {
                  const widget = [
                    ...document.querySelectorAll<HTMLElement>(
                      `[data-layout-field="${added}"]`,
                    ),
                  ].at(-1);
                  widget?.scrollIntoView({ block: "nearest" });
                  if (
                    issueCustomKind(added) &&
                    widget?.querySelector("[data-widget-empty]")
                  )
                    widget
                      .querySelector<HTMLElement>("[data-layout-cover]")
                      ?.click();
                }, 50);
              }}
              close={close}
            />
          ),
          isPhone ? { placement: "bottom" } : { width: 1180, centered: true },
        )
      }
    >
      {t("restore")}
    </Button>
  );
}
