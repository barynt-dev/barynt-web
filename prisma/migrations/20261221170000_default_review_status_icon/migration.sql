-- BARY-281: status icons now come from the row, or from its category when the
-- row has none. The default "In Review" used to get its own icon from a list
-- keyed by status id. Give it that icon explicitly, so it still looks
-- different from "In Progress", which shares its category.
UPDATE "Status"
SET "icon" = 'lucide:circle-ellipsis'
WHERE "key" = 'in_review' AND "category" = 'started' AND "icon" IS NULL;
