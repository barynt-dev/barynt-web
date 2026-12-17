-- AlterTable
ALTER TABLE "Webhook" ADD COLUMN     "allProjects" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legacyScope" BOOLEAN NOT NULL DEFAULT false;

-- Every webhook from before BARY-265 keeps delivering with its creator's
-- rights (BARY-249) until the server's start-up step
-- (`lib/webhooks/scope.ts#migrateLegacyScopes`) moves it to a project
-- selection: which projects a person sees depends on roles and permissions
-- that only the app can resolve, not plain SQL.
UPDATE "Webhook" SET "legacyScope" = true;

-- CreateTable
CREATE TABLE "WebhookProject" (
    "webhookId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "WebhookProject_pkey" PRIMARY KEY ("webhookId","projectId")
);

-- CreateIndex
CREATE INDEX "WebhookProject_projectId_idx" ON "WebhookProject"("projectId");

-- AddForeignKey
ALTER TABLE "WebhookProject" ADD CONSTRAINT "WebhookProject_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "Webhook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookProject" ADD CONSTRAINT "WebhookProject_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
