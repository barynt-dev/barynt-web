-- Where an issue's comments start: "oldest" (as before) or "newest".
ALTER TABLE "UserPreferences" ADD COLUMN "commentOrder" TEXT NOT NULL DEFAULT 'oldest';
