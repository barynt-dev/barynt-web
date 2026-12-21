-- BARY-281: a workspace may not have "backlog" or "feature" at all. The app
-- always sets both columns to the project's own defaults.
ALTER TABLE "Issue" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Issue" ALTER COLUMN "type" DROP DEFAULT;
