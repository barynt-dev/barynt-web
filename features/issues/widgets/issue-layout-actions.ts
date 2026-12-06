"use server";

import { z } from "zod";
import {
  DEFAULT_ISSUE_LAYOUT,
  ISSUE_LAYOUT_VARIANTS,
  type IssueLayoutVariant,
  issueLayoutSchema,
} from "@/features/issues/widgets/model/issue-layout";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";

async function issueLayoutAccess(projectId: string) {
  const session = await getSession();
  if (!session || !(await can(session.userId, "project.view", { projectId })))
    return null;
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  return project
    ? { ...session, workspaceId: project.workspaceId, projectId }
    : null;
}

/**
 * Two versions of the view: `wide` where there is a side column (the page on
 * a desktop, the large dialog), `compact` where there is none (the side
 * panel, a phone, a tablet). The wide one keeps the keys layouts had before
 * there were two.
 */
function layoutKeys(
  {
    workspaceId,
    projectId,
    userId,
  }: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>,
  variant: IssueLayoutVariant,
) {
  const suffix = variant === "compact" ? [variant] : [];
  return {
    personal: JSON.stringify(["personal", projectId, userId, ...suffix]),
    project: JSON.stringify(["project", projectId, ...suffix]),
    workspace: JSON.stringify(["workspace", workspaceId, ...suffix]),
  };
}

async function readIssueLayout(
  access: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>,
) {
  const wide = Object.values(layoutKeys(access, "wide"));
  const compact = Object.values(layoutKeys(access, "compact"));
  const [rows, project, workspace] = await Promise.all([
    db.issueLayoutSetting.findMany({
      where: { key: { in: [...wide, ...compact] } },
    }),
    can(access.userId, "issue.layout.manage", { projectId: access.projectId }),
    can(access.userId, "issue.layout.manage", {
      workspaceId: access.workspaceId,
    }),
  ]);
  /** The first of these keys that holds a readable layout. */
  const first = (keys: string[]) => {
    for (const key of keys) {
      const parsed = issueLayoutSchema.safeParse(
        rows.find((row) => row.key === key)?.layout,
      );
      if (parsed.success) return parsed.data;
    }
  };
  const wideLayout = first(wide) ?? DEFAULT_ISSUE_LAYOUT;
  return {
    layouts: {
      wide: wideLayout,
      // Without a compact version anywhere, it looks like the wide one.
      compact: first(compact) ?? wideLayout,
    },
    permissions: { project, workspace },
  };
}

export async function loadIssueLayout(projectId: string) {
  const access = await issueLayoutAccess(projectId);
  return access ? readIssueLayout(access) : null;
}

export async function saveIssueLayout(
  projectId: string,
  rawScope: unknown,
  rawLayout: unknown,
  rawVariant: unknown,
) {
  const scope = z
    .enum(["personal", "project", "workspace"])
    .safeParse(rawScope);
  const layout = issueLayoutSchema.safeParse(rawLayout);
  const variant = z.enum(ISSUE_LAYOUT_VARIANTS).safeParse(rawVariant);
  if (!scope.success || !layout.success || !variant.success) return null;
  const access = await issueLayoutAccess(projectId);
  if (!access) return null;
  if (
    scope.data !== "personal" &&
    !(await can(
      access.userId,
      "issue.layout.manage",
      scope.data === "project"
        ? { projectId }
        : { workspaceId: access.workspaceId },
    ))
  )
    return null;

  const keys = layoutKeys(access, variant.data);
  const write = (key: string, userId: string | null, ofProject: boolean) =>
    db.issueLayoutSetting.upsert({
      where: { key },
      create: {
        key,
        workspaceId: access.workspaceId,
        projectId: ofProject ? projectId : null,
        userId,
        layout: layout.data,
      },
      update: { layout: layout.data },
    });
  await write(
    keys[scope.data],
    scope.data === "personal" ? access.userId : null,
    scope.data !== "workspace",
  );
  if (scope.data !== "personal") {
    // Saving a default means "this is how it looks now", for the one saving
    // too: their own older layout would otherwise stay in front of it. Only
    // a project default still outranks a new workspace one — then the view
    // stays as their own.
    const outranked =
      scope.data === "workspace" &&
      (await db.issueLayoutSetting.findUnique({
        where: { key: keys.project },
      }));
    if (outranked) await write(keys.personal, access.userId, true);
    else
      await db.issueLayoutSetting.deleteMany({
        where: { key: keys.personal },
      });
  }
  return readIssueLayout(access);
}
