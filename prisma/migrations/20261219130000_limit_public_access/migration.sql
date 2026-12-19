ALTER TABLE "VerificationToken" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- Legacy links without a creation date get a single 30-day transition period.
UPDATE "Issue"
SET "shareTokenExpiresAt" = COALESCE("shareTokenCreatedAt", CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '30 days'
WHERE "shareToken" IS NOT NULL AND "shareTokenExpiresAt" IS NULL;
