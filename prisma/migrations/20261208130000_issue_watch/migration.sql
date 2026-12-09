-- "Watch" from an issue's More menu: extra recipients, or opted out.
CREATE TABLE "IssueWatch" (
    "issueId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "watching" BOOLEAN NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssueWatch_pkey" PRIMARY KEY ("issueId","userId")
);

CREATE INDEX "IssueWatch_userId_idx" ON "IssueWatch"("userId");

ALTER TABLE "IssueWatch" ADD CONSTRAINT "IssueWatch_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IssueWatch" ADD CONSTRAINT "IssueWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
