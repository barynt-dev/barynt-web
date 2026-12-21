-- BARY-298: clearer default icons. Statuses and priorities without an icon
-- of their own follow their category/rank in code; two kinds of rows carry
-- the old look as data and move along here — only where nobody picked an
-- icon themselves.

-- The default "In Review" keeps telling itself apart from "In Progress".
UPDATE "Status"
SET "icon" = 'lucide:scan-eye'
WHERE "key" = 'in_review' AND "icon" = 'lucide:circle-ellipsis';

-- The default types were drawn in code by their key; now they carry icons.
UPDATE "IssueType"
SET "icon" = CASE "key"
  WHEN 'feature' THEN 'lucide:sparkles'
  WHEN 'bug' THEN 'lucide:bug'
  WHEN 'improvement' THEN 'lucide:trending-up'
  WHEN 'task' THEN 'lucide:square-check-big'
  WHEN 'chore' THEN 'lucide:wrench'
END
WHERE "icon" IS NULL
  AND "projectId" IS NULL
  AND "key" IN ('feature', 'bug', 'improvement', 'task', 'chore');
