-- Comments show the newest first unless a person chose otherwise. The column
-- is only a day old and nobody has picked an order for good yet, so every row
-- moves along with the default.
ALTER TABLE "UserPreferences" ALTER COLUMN "commentOrder" SET DEFAULT 'newest';
UPDATE "UserPreferences" SET "commentOrder" = 'newest';
