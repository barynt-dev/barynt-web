import { notFound } from "next/navigation";
import {
  getWorkspaceCustomFields,
  getWorkspaceFieldKeys,
} from "@/features/custom-fields/queries";
import { DashboardWidgets } from "@/features/dashboard/widgets/DashboardWidgets";
import { getDashboard } from "@/features/dashboard/widgets/queries";
import { WidgetFieldsProvider } from "@/features/dashboard/widgets/tiles/fieldNames";
import type { DashboardTarget } from "@/features/dashboard/widgets/types";
import { IssuePeek } from "@/features/issues/detail/IssuePeek/IssuePeek";
import { getIssueComposerData } from "@/features/issues/editor/editor-data";
import type { SavedView } from "@/features/views/schema";
import { viewParams } from "@/features/views/url";
import {
  getWorkspaceIssueTypes,
  getWorkspaceLabels,
  getWorkspaceMembers,
  getWorkspacePriorities,
  getWorkspaceProjects,
  getWorkspaceStatuses,
} from "@/features/workspaces/queries";
import { hasPermission } from "@/lib/permissions";

interface Props {
  target: DashboardTarget;
  /** The workspace id from the address — issue links and the feed use it. */
  workspace: string;
  /** `?range=` / `?scope=` from the address. */
  params: { range?: string; scope?: string };
  /** "my": across projects, so project is a filter field too. */
  area: "project" | "my";
  /** Where a view saved from here would live — the project, or `null`
   *  for the workspace. */
  place: { projectId: string | null; projectSlug: string | null };
  /** For a dashboard view: the view, whose filter a copy takes along. */
  savedView?: SavedView;
}

/**
 * Loads a dashboard and what its widget filters offer, and hands both to
 * the interactive `DashboardWidgets`. The project dashboard, the workspace
 * dashboard and dashboard views all render through here. Needs the current
 * workspace set (`setCurrentWorkspaceId`) by the page.
 */
export async function DashboardLoader({
  target,
  workspace,
  params,
  area,
  place,
  savedView,
}: Props) {
  const [
    view,
    statuses,
    priorities,
    issueTypes,
    members,
    labels,
    projects,
    canShare,
    fieldKeys,
    allCustomFields,
    composer,
  ] = await Promise.all([
    getDashboard(target, params),
    getWorkspaceStatuses(),
    getWorkspacePriorities(),
    getWorkspaceIssueTypes(),
    getWorkspaceMembers(),
    getWorkspaceLabels(),
    getWorkspaceProjects(),
    hasPermission(
      "view.share",
      place.projectId
        ? { projectId: place.projectId }
        : { workspaceId: workspace },
    ),
    getWorkspaceFieldKeys(),
    getWorkspaceCustomFields(),
    getIssueComposerData(),
  ]);
  // The custom fields that apply here (BARY-197): on a project's dashboard
  // the workspace's and that project's own, as on its board.
  const customFields = place.projectId
    ? allCustomFields.filter(
        (f) =>
          (f.projectId === null || f.projectId === place.projectId) &&
          !f.hiddenInProjects.includes(place.projectId as string),
      )
    : allCustomFields;
  if (!view) notFound();

  // "Save as new view" from a dashboard view keeps its filter.
  const currentParams = savedView
    ? Object.fromEntries(
        viewParams(savedView, {
          priorities,
          members: members.flatMap((m) =>
            m.handle ? [{ id: m.id, handle: m.handle }] : [],
          ),
          labels,
          projects,
          customFields: fieldKeys,
        }),
      )
    : {};

  return (
    <WidgetFieldsProvider fields={customFields}>
      <DashboardWidgets
        // A fresh state for every new server answer (saved layout, other
        // range or scope) — the edit mode's draft and the fetched data reset.
        key={JSON.stringify([view.range, view.scope, view.layout.widgets])}
        view={view}
        workspaceSlug={workspace}
        lookups={{
          statuses,
          priorities,
          issueTypes,
          members,
          labels,
          projects,
          customFields,
        }}
        area={area}
        newView={{
          workspaceId: workspace,
          projectId: place.projectId,
          projectSlug: place.projectSlug,
          canShare,
          currentParams,
        }}
      />
      {/* A widget's issue opens as a side panel here too, as from the
          list (`issueOpenMode`, BARY-347). No prev/next: a dashboard has
          no one order of issues. */}
      {composer && <IssuePeek data={composer} issues={[]} />}
    </WidgetFieldsProvider>
  );
}
