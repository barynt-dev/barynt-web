-- Archived issues (from the issue's More menu): kept, but out of every list.
ALTER TABLE "Issue" ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "Issue_projectId_archivedAt_idx" ON "Issue"("projectId", "archivedAt");
