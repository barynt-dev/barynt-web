-- BARY-298: clearer default icons. Statuses and priorities without an icon
-- of their own follow their category/rank in code; two kinds of rows carry
-- the old look as data and move along here — only seeded defaults, and only
-- where nobody picked an icon themselves. A row someone created by hand
-- (it has a `workflow.created` entry in the audit log) keeps what it has,
-- even if it reuses a default key.

-- The default "In Review" keeps telling itself apart from "In Progress".
UPDATE "Status" s
SET "icon" = 'lucide:scan-eye'
WHERE s."key" = 'in_review'
  AND s."icon" = 'lucide:circle-ellipsis'
  AND s."category" = 'started'
  AND s."projectId" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "AuditLog" a
    WHERE a."action" = 'workflow.created'
      AND a."targetType" = 'workflowValue'
      AND a."targetId" = s."id"
  );

-- The default types were drawn in code by their key; now they carry icons.
UPDATE "IssueType" t
SET "icon" = CASE t."key"
  WHEN 'feature' THEN 'lucide:sparkles'
  WHEN 'bug' THEN 'lucide:bug'
  WHEN 'improvement' THEN 'lucide:trending-up'
  WHEN 'task' THEN 'lucide:square-check-big'
  WHEN 'chore' THEN 'lucide:wrench'
END
WHERE t."icon" IS NULL
  AND t."projectId" IS NULL
  AND t."key" IN ('feature', 'bug', 'improvement', 'task', 'chore')
  AND NOT EXISTS (
    SELECT 1 FROM "AuditLog" a
    WHERE a."action" = 'workflow.created'
      AND a."targetType" = 'workflowValue'
      AND a."targetId" = t."id"
  );
