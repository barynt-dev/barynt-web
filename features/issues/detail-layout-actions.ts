"use server";

import { z } from "zod";
import { issueDetailLayoutSchema } from "@/features/issues/detail-layout";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";

async function layoutOwner(projectId: string) {
  const session = await getSession();
  if (!session || !(await can(session.userId, "project.view", { projectId }))) {
    return null;
  }
  return { userId: session.userId, projectId };
}

export async function loadIssueDetailArrangement(projectId: string) {
  const owner = await layoutOwner(projectId);
  if (!owner) return null;
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  if (!project) return null;
  const [row, templates, projectAdmin, workspaceAdmin] = await Promise.all([
    db.issueDetailPreference.findUnique({ where: { userId_projectId: owner } }),
    db.issueLayoutTemplate.findMany({
      where: {
        workspaceId: project.workspaceId,
        OR: [{ projectId }, { projectId: null }],
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    can(owner.userId, "project.update", { projectId }),
    can(owner.userId, "workspace.update", { workspaceId: project.workspaceId }),
  ]);
  const parsed = issueDetailLayoutSchema.safeParse(row?.layout);
  return {
    arrangement: parsed.success ? parsed.data : null,
    projectAdmin,
    workspaceAdmin,
    templates: templates.flatMap(({ id, name, projectId, layout }) => {
      const parsed = issueDetailLayoutSchema.safeParse(layout);
      return parsed.success
        ? [{ id, name, projectId, layout: parsed.data }]
        : [];
    }),
  };
}

export async function saveIssueDetailArrangement(
  projectId: string,
  input: unknown,
) {
  const owner = await layoutOwner(projectId);
  if (!owner) return false;

  if (input === null) {
    await db.issueDetailPreference.deleteMany({ where: owner });
    return true;
  }

  const parsed = issueDetailLayoutSchema.safeParse(input);
  if (!parsed.success) return false;
  await db.issueDetailPreference.upsert({
    where: { userId_projectId: owner },
    create: { ...owner, layout: parsed.data },
    update: { layout: parsed.data },
  });
  return true;
}

const templateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.enum(["project", "workspace"]),
  layout: issueDetailLayoutSchema,
});

export async function saveIssueLayoutTemplate(
  projectId: string,
  input: unknown,
) {
  const parsed = templateSchema.safeParse(input);
  const owner = await layoutOwner(projectId);
  if (!owner || !parsed.success) return false;
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  if (!project) return false;
  const { name, scope, layout } = parsed.data;
  const allowed =
    scope === "project"
      ? await can(owner.userId, "project.update", { projectId })
      : await can(owner.userId, "workspace.update", {
          workspaceId: project.workspaceId,
        });
  if (!allowed) return false;
  await db.issueLayoutTemplate.create({
    data: {
      name,
      layout,
      workspaceId: project.workspaceId,
      projectId: scope === "project" ? projectId : null,
    },
  });
  return true;
}
