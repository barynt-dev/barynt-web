-- BARY-280: statuses, priorities and issue types belong to a workspace (or one
-- of its projects) instead of being global rows linked through
-- WorkspaceStatus/WorkspacePriority/WorkspaceIssueType.
--
-- Issues keep pointing at them by key: `Issue.status` = `Status.key`,
-- `Issue.type` = `IssueType.key`, `Issue.priority` = `Priority.level`. The
-- old global ids become those keys, so no issue, view filter, widget,
-- IssueStatusEvent, plugin setting or GitHub rule has to be rewritten.
--
-- Every workspace gets its own copy of the values it was linked to (all of
-- them when it had no links at all). A value an issue uses but the workspace
-- lacks — the old columns had no foreign key — is created as well, so no
-- issue ends up pointing at nothing.
--
-- Prisma's diff also wanted `ALTER COLUMN "searchVector" DROP DEFAULT` on
-- Comment and Issue; that generated column is misread by Prisma and the
-- statements are left out, as in earlier migrations.

-- ─── Park the global tables ────────────────────────────────────────────────

ALTER TABLE "WorkspaceStatus" DROP CONSTRAINT "WorkspaceStatus_statusId_fkey";
ALTER TABLE "WorkspaceStatus" DROP CONSTRAINT "WorkspaceStatus_workspaceId_fkey";
ALTER TABLE "WorkspacePriority" DROP CONSTRAINT "WorkspacePriority_priorityId_fkey";
ALTER TABLE "WorkspacePriority" DROP CONSTRAINT "WorkspacePriority_workspaceId_fkey";
ALTER TABLE "WorkspaceIssueType" DROP CONSTRAINT "WorkspaceIssueType_issueTypeId_fkey";
ALTER TABLE "WorkspaceIssueType" DROP CONSTRAINT "WorkspaceIssueType_workspaceId_fkey";

ALTER TABLE "Status" RENAME TO "Status_legacy";
ALTER TABLE "Status_legacy" RENAME CONSTRAINT "Status_pkey" TO "Status_legacy_pkey";
ALTER TABLE "Priority" RENAME TO "Priority_legacy";
ALTER TABLE "Priority_legacy" RENAME CONSTRAINT "Priority_pkey" TO "Priority_legacy_pkey";
DROP INDEX "Priority_key_key";
ALTER TABLE "IssueType" RENAME TO "IssueType_legacy";
ALTER TABLE "IssueType_legacy" RENAME CONSTRAINT "IssueType_pkey" TO "IssueType_legacy_pkey";

-- ─── New tables ────────────────────────────────────────────────────────────

CREATE TABLE "Status" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "icon" TEXT,
    "isColumn" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,
    "category" "StatusCategory" NOT NULL DEFAULT 'unstarted',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Status_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Priority" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "key" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "icon" TEXT,
    "urgent" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Priority_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IssueType" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "icon" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "IssueType_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectHiddenStatus" (
    "projectId" TEXT NOT NULL,
    "statusId" TEXT NOT NULL,

    CONSTRAINT "ProjectHiddenStatus_pkey" PRIMARY KEY ("projectId","statusId")
);

CREATE TABLE "ProjectHiddenPriority" (
    "projectId" TEXT NOT NULL,
    "priorityId" TEXT NOT NULL,

    CONSTRAINT "ProjectHiddenPriority_pkey" PRIMARY KEY ("projectId","priorityId")
);

CREATE TABLE "ProjectHiddenIssueType" (
    "projectId" TEXT NOT NULL,
    "issueTypeId" TEXT NOT NULL,

    CONSTRAINT "ProjectHiddenIssueType_pkey" PRIMARY KEY ("projectId","issueTypeId")
);

-- ─── Copy the values into every workspace ──────────────────────────────────

INSERT INTO "Status" ("id", "workspaceId", "key", "name", "short", "color", "isColumn", "position", "category")
SELECT 'st' || gen_random_uuid()::text, w."id", s."id", s."name", s."short", s."color", s."isColumn", s."position", s."category"
FROM "Workspace" w
CROSS JOIN "Status_legacy" s
WHERE EXISTS (SELECT 1 FROM "WorkspaceStatus" l WHERE l."workspaceId" = w."id" AND l."statusId" = s."id")
   OR NOT EXISTS (SELECT 1 FROM "WorkspaceStatus" l WHERE l."workspaceId" = w."id");

-- The old rule for "urgent" in the code was `priority >= 4`.
INSERT INTO "Priority" ("id", "workspaceId", "key", "level", "name", "color", "urgent")
SELECT 'pr' || gen_random_uuid()::text, w."id", p."key", p."id", p."name", p."color", p."id" >= 4
FROM "Workspace" w
CROSS JOIN "Priority_legacy" p
WHERE EXISTS (SELECT 1 FROM "WorkspacePriority" l WHERE l."workspaceId" = w."id" AND l."priorityId" = p."id")
   OR NOT EXISTS (SELECT 1 FROM "WorkspacePriority" l WHERE l."workspaceId" = w."id");

INSERT INTO "IssueType" ("id", "workspaceId", "key", "name", "color", "position")
SELECT 'it' || gen_random_uuid()::text, w."id", t."id", t."name", t."color", t."position"
FROM "Workspace" w
CROSS JOIN "IssueType_legacy" t
WHERE EXISTS (SELECT 1 FROM "WorkspaceIssueType" l WHERE l."workspaceId" = w."id" AND l."issueTypeId" = t."id")
   OR NOT EXISTS (SELECT 1 FROM "WorkspaceIssueType" l WHERE l."workspaceId" = w."id");

-- ─── Values issues use that their workspace lacks ──────────────────────────
--
-- First the ones that exist as global rows (a workspace linked to only some
-- of them): copied with their name, color and category. Then placeholders
-- for values no row describes at all.

INSERT INTO "Status" ("id", "workspaceId", "key", "name", "short", "color", "isColumn", "position", "category")
SELECT 'st' || gen_random_uuid()::text, u."workspaceId", s."id", s."name", s."short", s."color", s."isColumn", s."position", s."category"
FROM (
  SELECT DISTINCT p."workspaceId", i."status"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
) u
JOIN "Status_legacy" s ON s."id" = u."status"
WHERE NOT EXISTS (SELECT 1 FROM "Status" x WHERE x."workspaceId" = u."workspaceId" AND x."key" = u."status");

INSERT INTO "Priority" ("id", "workspaceId", "key", "level", "name", "color", "urgent")
SELECT 'pr' || gen_random_uuid()::text, u."workspaceId", r."key", r."id", r."name", r."color", r."id" >= 4
FROM (
  SELECT DISTINCT p."workspaceId", i."priority"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
) u
JOIN "Priority_legacy" r ON r."id" = u."priority"
WHERE NOT EXISTS (SELECT 1 FROM "Priority" x WHERE x."workspaceId" = u."workspaceId" AND x."level" = u."priority");

INSERT INTO "IssueType" ("id", "workspaceId", "key", "name", "color", "position")
SELECT 'it' || gen_random_uuid()::text, u."workspaceId", t."id", t."name", t."color", t."position"
FROM (
  SELECT DISTINCT p."workspaceId", i."type"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
) u
JOIN "IssueType_legacy" t ON t."id" = u."type"
WHERE NOT EXISTS (SELECT 1 FROM "IssueType" x WHERE x."workspaceId" = u."workspaceId" AND x."key" = u."type");

-- A status nobody describes: closed if any issue in it is closed, so the
-- category agrees with `closedAt`.
INSERT INTO "Status" ("id", "workspaceId", "key", "name", "short", "color", "isColumn", "position", "category")
SELECT 'st' || gen_random_uuid()::text, u."workspaceId", u."status", u."status", u."status", '#8a9099', true,
       1000 + row_number() OVER (PARTITION BY u."workspaceId" ORDER BY u."status"),
       CASE WHEN u."closed" THEN 'completed'::"StatusCategory" ELSE 'unstarted'::"StatusCategory" END
FROM (
  SELECT p."workspaceId", i."status", bool_or(i."closedAt" IS NOT NULL) AS "closed"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
  WHERE NOT EXISTS (SELECT 1 FROM "Status" s WHERE s."workspaceId" = p."workspaceId" AND s."key" = i."status")
  GROUP BY p."workspaceId", i."status"
) u;

-- The placeholder key `level-<n>` gets a suffix if the workspace already
-- uses it for another priority.
INSERT INTO "Priority" ("id", "workspaceId", "key", "level", "name", "color", "urgent")
SELECT 'pr' || gen_random_uuid()::text, u."workspaceId",
       CASE WHEN EXISTS (SELECT 1 FROM "Priority" x WHERE x."workspaceId" = u."workspaceId" AND x."key" = 'level-' || u."priority")
            THEN 'level-' || u."priority" || '-' || left(gen_random_uuid()::text, 8)
            ELSE 'level-' || u."priority" END,
       u."priority", 'Priority ' || u."priority", '#8a9099', u."priority" >= 4
FROM (
  SELECT DISTINCT p."workspaceId", i."priority"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
  WHERE NOT EXISTS (SELECT 1 FROM "Priority" r WHERE r."workspaceId" = p."workspaceId" AND r."level" = i."priority")
) u;

INSERT INTO "IssueType" ("id", "workspaceId", "key", "name", "color", "position")
SELECT 'it' || gen_random_uuid()::text, u."workspaceId", u."type", u."type", '#8a9099',
       1000 + row_number() OVER (PARTITION BY u."workspaceId" ORDER BY u."type")
FROM (
  SELECT DISTINCT p."workspaceId", i."type"
  FROM "Issue" i JOIN "Project" p ON p."id" = i."projectId"
  WHERE NOT EXISTS (SELECT 1 FROM "IssueType" t WHERE t."workspaceId" = p."workspaceId" AND t."key" = i."type")
) u;

-- ─── Drop the global tables ────────────────────────────────────────────────

DROP TABLE "WorkspaceStatus";
DROP TABLE "WorkspacePriority";
DROP TABLE "WorkspaceIssueType";
DROP TABLE "Status_legacy";
DROP TABLE "Priority_legacy";
DROP TABLE "IssueType_legacy";

-- ─── Indexes and foreign keys ──────────────────────────────────────────────

CREATE INDEX "ProjectHiddenStatus_statusId_idx" ON "ProjectHiddenStatus"("statusId");
CREATE INDEX "ProjectHiddenPriority_priorityId_idx" ON "ProjectHiddenPriority"("priorityId");
CREATE INDEX "ProjectHiddenIssueType_issueTypeId_idx" ON "ProjectHiddenIssueType"("issueTypeId");
CREATE INDEX "IssueType_projectId_idx" ON "IssueType"("projectId");
CREATE UNIQUE INDEX "IssueType_workspaceId_key_key" ON "IssueType"("workspaceId", "key");
CREATE INDEX "Priority_projectId_idx" ON "Priority"("projectId");
CREATE UNIQUE INDEX "Priority_workspaceId_key_key" ON "Priority"("workspaceId", "key");
CREATE UNIQUE INDEX "Priority_workspaceId_level_key" ON "Priority"("workspaceId", "level");
CREATE INDEX "Status_projectId_idx" ON "Status"("projectId");
CREATE UNIQUE INDEX "Status_workspaceId_key_key" ON "Status"("workspaceId", "key");

ALTER TABLE "Status" ADD CONSTRAINT "Status_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Status" ADD CONSTRAINT "Status_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Priority" ADD CONSTRAINT "Priority_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Priority" ADD CONSTRAINT "Priority_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueType" ADD CONSTRAINT "IssueType_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueType" ADD CONSTRAINT "IssueType_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenStatus" ADD CONSTRAINT "ProjectHiddenStatus_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenStatus" ADD CONSTRAINT "ProjectHiddenStatus_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "Status"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenPriority" ADD CONSTRAINT "ProjectHiddenPriority_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenPriority" ADD CONSTRAINT "ProjectHiddenPriority_priorityId_fkey" FOREIGN KEY ("priorityId") REFERENCES "Priority"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenIssueType" ADD CONSTRAINT "ProjectHiddenIssueType_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectHiddenIssueType" ADD CONSTRAINT "ProjectHiddenIssueType_issueTypeId_fkey" FOREIGN KEY ("issueTypeId") REFERENCES "IssueType"("id") ON DELETE CASCADE ON UPDATE CASCADE;
