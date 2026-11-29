CREATE TABLE "IssueLayoutTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "name" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    CONSTRAINT "IssueLayoutTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IssueLayoutTemplate_workspaceId_projectId_idx" ON "IssueLayoutTemplate"("workspaceId", "projectId");

ALTER TABLE "IssueLayoutTemplate" ADD CONSTRAINT "IssueLayoutTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueLayoutTemplate" ADD CONSTRAINT "IssueLayoutTemplate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
