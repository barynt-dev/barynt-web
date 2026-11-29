"use server";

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
  const row = await db.issueDetailPreference.findUnique({
    where: { userId_projectId: owner },
  });
  const parsed = issueDetailLayoutSchema.safeParse(row?.layout);
  return { arrangement: parsed.success ? parsed.data : null };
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
