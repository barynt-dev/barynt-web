"use server";

import { z } from "zod";
import {
  DEFAULT_COMPACT_ISSUE_LAYOUT,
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
  const [rows, project, workspace, fields, projectFields, workspaceFields] =
    await Promise.all([
      db.issueLayoutSetting.findMany({
        where: { key: { in: [...wide, ...compact] } },
      }),
      can(access.userId, "issue.layout.manage", {
        projectId: access.projectId,
      }),
      can(access.userId, "issue.layout.manage", {
        workspaceId: access.workspaceId,
      }),
      // Turning a field on or off is the project's setting, not the layout's.
      can(access.userId, "project.update", { projectId: access.projectId }),
      // Creating a custom field from the editor: for the project, or else
      // for the whole workspace.
      can(access.userId, "customfield.manage", { projectId: access.projectId }),
      can(access.userId, "customfield.manage", {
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
  return {
    // Two separate versions: arranging the wide one never changes the
    // compact one (panel, tablet, phone) and the other way round. Without
    // a saved one of its own, each starts from its own standard.
    layouts: {
      wide: first(wide) ?? DEFAULT_ISSUE_LAYOUT,
      compact: first(compact) ?? DEFAULT_COMPACT_ISSUE_LAYOUT,
    },
    permissions: {
      project,
      workspace,
      fields,
      customFields: projectFields
        ? ("project" as const)
        : workspaceFields
          ? ("workspace" as const)
          : null,
    },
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

// ── Templates ───────────────────────────────────────────────────────────
//
// "Save layout as template" / "Apply layout…" in the issue's More menu: a
// named copy of both versions of a layout, shared in the workspace. Stored
// as `IssueLayoutSetting` rows of their own kind (`["template", workspace,
// id]`), so nothing in the layout lookup above ever reads them. Saving and
// deleting take what a project default takes; applying only puts the
// template into edit mode — where it is saved like any other change.

const templateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  wide: issueLayoutSchema,
  compact: issueLayoutSchema,
});

/** A stored template: the layout plus who saved it. */
const storedTemplateSchema = templateSchema.extend({
  by: z.string().optional(),
});

export interface IssueLayoutTemplate {
  id: string;
  name: string;
}

const templateKey = (workspaceId: string, id: string) =>
  JSON.stringify(["template", workspaceId, id]);
const templatePrefix = (workspaceId: string) =>
  JSON.stringify(["template", workspaceId, ""]).slice(0, -2);

async function canManageTemplates(
  access: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>,
) {
  return can(access.userId, "issue.layout.manage", {
    projectId: access.projectId,
  });
}

/** The workspace's templates, by name, and whether this person may save. */
export async function listIssueLayoutTemplates(projectId: string) {
  const access = await issueLayoutAccess(projectId);
  if (!access) return null;
  const rows = await db.issueLayoutSetting.findMany({
    where: {
      workspaceId: access.workspaceId,
      key: { startsWith: templatePrefix(access.workspaceId) },
    },
    select: { key: true, layout: true },
  });
  const templates: IssueLayoutTemplate[] = rows.flatMap((row) => {
    const parsed = templateSchema.safeParse(row.layout);
    const id = (JSON.parse(row.key) as string[])[2];
    return parsed.success && id ? [{ id, name: parsed.data.name }] : [];
  });
  templates.sort((a, b) => a.name.localeCompare(b.name));
  return { templates, canManage: await canManageTemplates(access) };
}

/** Both versions of a template, or of another project's layout as this
 *  person sees it there — to apply here. */
export async function loadIssueLayoutSource(
  projectId: string,
  source: { template: string } | { project: string },
) {
  const access = await issueLayoutAccess(projectId);
  if (!access) return null;
  if ("project" in source) {
    const other = await loadIssueLayout(source.project);
    return other?.layouts ?? null;
  }
  const row = await db.issueLayoutSetting.findUnique({
    where: { key: templateKey(access.workspaceId, source.template) },
  });
  const parsed = templateSchema.safeParse(row?.layout);
  return parsed.success
    ? { wide: parsed.data.wide, compact: parsed.data.compact }
    : null;
}

/**
 * Templates are the workspace's, but the right to make one is a project's:
 * someone who manages layouts in one project may replace or delete only the
 * templates they saved themselves. Anyone else's (and the ones saved before
 * authors were kept) need the right for the whole workspace.
 */
async function mayChangeTemplate(
  access: NonNullable<Awaited<ReturnType<typeof issueLayoutAccess>>>,
  key: string,
) {
  const row = await db.issueLayoutSetting.findUnique({ where: { key } });
  if (!row) return true;
  const stored = storedTemplateSchema.safeParse(row.layout);
  if (stored.success && stored.data.by === access.userId) return true;
  return can(access.userId, "issue.layout.manage", {
    workspaceId: access.workspaceId,
  });
}

/** Saves the layout as a template; one of the same name is replaced. */
export async function saveIssueLayoutTemplate(
  projectId: string,
  raw: unknown,
): Promise<IssueLayoutTemplate | null> {
  const template = templateSchema.safeParse(raw);
  const access = await issueLayoutAccess(projectId);
  if (!template.success || !access || !(await canManageTemplates(access)))
    return null;
  const existing = (await listIssueLayoutTemplates(projectId))?.templates.find(
    (each) =>
      each.name.toLocaleLowerCase() === template.data.name.toLocaleLowerCase(),
  );
  const id = existing?.id ?? crypto.randomUUID();
  const key = templateKey(access.workspaceId, id);
  if (!(await mayChangeTemplate(access, key))) return null;
  await db.issueLayoutSetting.upsert({
    where: { key },
    create: {
      key,
      workspaceId: access.workspaceId,
      projectId: null,
      userId: null,
      layout: { ...template.data, by: access.userId },
    },
    update: { layout: { ...template.data, by: access.userId } },
  });
  return { id, name: template.data.name };
}

export async function deleteIssueLayoutTemplate(projectId: string, id: string) {
  const access = await issueLayoutAccess(projectId);
  if (!access || !(await canManageTemplates(access))) return false;
  const key = templateKey(access.workspaceId, id);
  if (!(await mayChangeTemplate(access, key))) return false;
  await db.issueLayoutSetting.deleteMany({ where: { key } });
  return true;
}
