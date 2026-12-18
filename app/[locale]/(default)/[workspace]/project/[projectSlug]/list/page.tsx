import { notFound } from "next/navigation";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { getMyPreferences } from "@/features/account/queries";
import { setIssueListColumns } from "@/features/issues/data/actions";
import {
  getIssuesByProject,
  getIssueViewGroups,
  getIssueViewPreference,
} from "@/features/issues/data/queries";
import { getIssueComposerData } from "@/features/issues/editor/editor-data";
import { ListView } from "@/features/issues/list/ListView/ListView";
import { groupKeyFromParam } from "@/features/issues/views/group";
import { sortKeyFromParam } from "@/features/issues/views/sort";
import { Topbar } from "@/features/issues/views/Topbar/Topbar";
import { getWorkspaceProjects } from "@/features/workspaces/queries";
import { setCurrentWorkspaceId } from "@/lib/current-workspace";

export const dynamic = "force-dynamic";

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspace: string; projectSlug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { workspace, projectSlug } = await params;
  const filters = await searchParams;
  setCurrentWorkspaceId(workspace);
  // The grouping and order a view opens with when the address names none.
  const defaults = await getMyPreferences();

  const projects = await getWorkspaceProjects();
  const project = projects.find((p) => p.slug === projectSlug);
  if (!project) notFound();

  const [issues, composer, hiddenCardFields, boardHiddenFields, groups] =
    await Promise.all([
      getIssuesByProject(project.id, filters),
      getIssueComposerData(),
      getIssueViewPreference(project.id, "list"),
      getIssueViewPreference(project.id, "board"),
      getIssueViewGroups(project.id, "list"),
    ]);
  if (!composer) notFound();

  return (
    <>
      <Topbar count={issues.length} view="list" projectId={project.id} />
      <SegmentContent>
        <ListView
          issues={issues}
          projectId={project.id}
          composer={composer}
          hiddenCardFields={hiddenCardFields}
          boardHiddenFields={boardHiddenFields}
          hiddenGroups={groups.hiddenGroups}
          hideEmptyGroups={groups.hideEmptyGroups}
          groupOrder={groups.groupOrder}
          sortKey={sortKeyFromParam(filters.sort ?? defaults.defaultSort)}
          groupKey={groupKeyFromParam(
            filters.group ?? defaults.defaultGrouping,
          )}
          sortReversed={filters.dir === "desc"}
          columns={groups.columns}
          onColumnsChange={setIssueListColumns.bind(null, project.id)}
        />
      </SegmentContent>
    </>
  );
}
