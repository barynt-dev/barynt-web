-- Keep both sections in the old Relationships slot for stored layouts.
-- Layouts that removed Relationships keep both sections hidden.
WITH combined_fields AS (
    SELECT s."key", field.value ->> 'region' AS region, field.ordinality - 1 AS position
    FROM "IssueLayoutSetting" AS s
    CROSS JOIN LATERAL jsonb_array_elements(s."layout" -> 'fields')
        WITH ORDINALITY AS field(value, ordinality)
    WHERE field.value ->> 'field' = 'relations'
        AND NOT (s."layout" -> 'fields' @> '[{"field":"subIssues"}]'::jsonb)
)
UPDATE "IssueLayoutSetting" AS s
SET "layout" = jsonb_insert(
    s."layout",
    ARRAY['fields', combined_fields.position::text],
    jsonb_build_object('field', 'subIssues', 'region', combined_fields.region)
)
FROM combined_fields
WHERE s."key" = combined_fields."key";
