CREATE TABLE "IssueLayoutSetting" (
    "key" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "userId" TEXT,
    "layout" JSONB NOT NULL,
    CONSTRAINT "IssueLayoutSetting_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "IssueLayoutSetting_workspaceId_idx" ON "IssueLayoutSetting"("workspaceId");
CREATE INDEX "IssueLayoutSetting_projectId_idx" ON "IssueLayoutSetting"("projectId");
CREATE INDEX "IssueLayoutSetting_userId_idx" ON "IssueLayoutSetting"("userId");

ALTER TABLE "IssueLayoutSetting" ADD CONSTRAINT "IssueLayoutSetting_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueLayoutSetting" ADD CONSTRAINT "IssueLayoutSetting_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueLayoutSetting" ADD CONSTRAINT "IssueLayoutSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Permission" ("key", "desc")
VALUES ('issue.layout.manage', 'Set the default issue layout for the project or workspace')
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionKey")
SELECT "id", 'issue.layout.manage'
FROM "Role"
WHERE "system" AND (
    ("scope" = 'PROJECT' AND "key" = 'project_admin')
    OR ("scope" = 'WORKSPACE' AND "key" IN ('owner', 'admin'))
)
ON CONFLICT DO NOTHING;
