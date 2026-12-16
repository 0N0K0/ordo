-- A personal workspace has no invoicing: those already personal lose it from their dashboards, as a workspace becoming
-- personal does. Its dashboards of the accounting go with their charts; a chart whose own source is the invoicing
-- (`documents`) goes; a chart of another source loses its data sets of the invoicing, a data set stacked on one of them
-- stacks on its own and a comparison of one of them goes.
BEGIN;

DELETE FROM "Dashboard" AS dashboard
USING "Workspace" AS workspace
WHERE workspace."id" = dashboard."workspaceId" AND workspace."kind" = 'PERSO' AND dashboard."section" = 'ACCOUNTING';

DELETE FROM "DashboardChart" AS chart
USING "Workspace" AS workspace
WHERE workspace."id" = chart."workspaceId" AND workspace."kind" = 'PERSO'
  AND jsonb_typeof(chart."config") = 'object' AND chart."config" ->> 'source' = 'documents';

WITH gone AS (
  SELECT chart."id", array_agg(dataset ->> 'id') AS "ids"
  FROM "DashboardChart" AS chart
  JOIN "Workspace" AS workspace ON workspace."id" = chart."workspaceId"
  CROSS JOIN LATERAL jsonb_array_elements(chart."config" -> 'datasets') AS dataset
  WHERE workspace."kind" = 'PERSO' AND jsonb_typeof(chart."config") = 'object'
    AND jsonb_typeof(chart."config" -> 'datasets') = 'array' AND dataset ->> 'source' = 'documents'
  GROUP BY chart."id"
)
UPDATE "DashboardChart" AS chart
SET "config" = chart."config"
  || jsonb_build_object('datasets', COALESCE((
    SELECT jsonb_agg(CASE WHEN dataset ->> 'stack' = ANY (gone."ids") THEN jsonb_set(dataset, '{stack}', 'null'::jsonb) ELSE dataset END ORDER BY place)
    FROM jsonb_array_elements(chart."config" -> 'datasets') WITH ORDINALITY AS kept(dataset, place)
    WHERE (dataset ->> 'source') IS DISTINCT FROM 'documents'
  ), '[]'::jsonb))
  || jsonb_build_object('comparisons', COALESCE((
    SELECT jsonb_agg(comparison ORDER BY place)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(chart."config" -> 'comparisons') = 'array' THEN chart."config" -> 'comparisons' ELSE '[]'::jsonb END)
      WITH ORDINALITY AS kept(comparison, place)
    WHERE NOT COALESCE(comparison ->> 'a' = ANY (gone."ids"), FALSE) AND NOT COALESCE(comparison ->> 'b' = ANY (gone."ids"), FALSE)
  ), '[]'::jsonb))
FROM gone
WHERE gone."id" = chart."id";

COMMIT;
