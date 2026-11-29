CREATE TABLE "IssueDetailPreference" (
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "layout" JSONB NOT NULL,

    CONSTRAINT "IssueDetailPreference_pkey" PRIMARY KEY ("userId", "projectId")
);

CREATE INDEX "IssueDetailPreference_projectId_idx" ON "IssueDetailPreference"("projectId");

ALTER TABLE "IssueDetailPreference" ADD CONSTRAINT "IssueDetailPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueDetailPreference" ADD CONSTRAINT "IssueDetailPreference_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
