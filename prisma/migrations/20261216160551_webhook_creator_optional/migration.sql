-- Deleting an account must not get stuck on a webhook it created: a
-- workspace webhook keeps running without its creator (BARY-265), a
-- personal one goes with its owner (BARY-266).

-- DropForeignKey
ALTER TABLE "Webhook" DROP CONSTRAINT "Webhook_createdById_fkey";

-- AlterTable
ALTER TABLE "Webhook" ALTER COLUMN "createdById" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
