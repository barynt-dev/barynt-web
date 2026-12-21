ALTER TABLE "VerificationToken" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- Existing links without an expiry date get 30 days from this update,
-- however old they are, so nobody's shared link breaks on upgrade day.
UPDATE "Issue"
SET "shareTokenExpiresAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '30 days'
WHERE "shareToken" IS NOT NULL AND "shareTokenExpiresAt" IS NULL;
