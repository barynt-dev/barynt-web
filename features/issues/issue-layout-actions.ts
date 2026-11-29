"use server";

import { z } from "zod";
import {
  DEFAULT_ISSUE_LAYOUT,
  issueLayoutSchema,
} from "@/features/issues/issue-layout";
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

function layoutKeys({
  workspaceId,
  projectId,
  userId,
}: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>) {
  return {
    personal: JSON.stringify(["personal", projectId, userId]),
    project: JSON.stringify(["project", projectId]),
    workspace: JSON.stringify(["workspace", workspaceId]),
  };
}

async function readIssueLayout(
  access: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>,
) {
  const keys = layoutKeys(access);
  const [rows, project, workspace] = await Promise.all([
    db.issueLayoutSetting.findMany({
      where: { key: { in: Object.values(keys) } },
    }),
    can(access.userId, "issue.layout.manage", { projectId: access.projectId }),
    can(access.userId, "issue.layout.manage", {
      workspaceId: access.workspaceId,
    }),
  ]);
  const layouts = [keys.personal, keys.project, keys.workspace].map((key) => {
    const parsed = issueLayoutSchema.safeParse(
      rows.find((row) => row.key === key)?.layout,
    );
    return parsed.success ? parsed.data : null;
  });
  return {
    layout: layouts.find((layout) => layout !== null) ?? DEFAULT_ISSUE_LAYOUT,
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
) {
  const scope = z
    .enum(["personal", "project", "workspace"])
    .safeParse(rawScope);
  const layout = issueLayoutSchema.safeParse(rawLayout);
  if (!scope.success || !layout.success) return null;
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

  const key = layoutKeys(access)[scope.data];
  await db.issueLayoutSetting.upsert({
    where: { key },
    create: {
      key,
      workspaceId: access.workspaceId,
      projectId: scope.data === "workspace" ? null : projectId,
      userId: scope.data === "personal" ? access.userId : null,
      layout: layout.data,
    },
    update: { layout: layout.data },
  });
  return readIssueLayout(access);
}
