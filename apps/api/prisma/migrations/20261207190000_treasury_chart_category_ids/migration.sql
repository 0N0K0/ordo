-- The category filter of the treasury charts (« treasury.categories » of a chart configuration and of each of its data
-- sets) holds category ids instead of label paths (« Logement › Loyer », or a bare label in older filters): a path, or a
-- bare label, becomes the ids of the categories of the chart's workspace having it (both, when a category of money in
-- and one of money out shared it); a value matching no category is dropped. Runs before the categories lose their
-- direction (their labels as the filters were saved). PostgreSQL 9.6 compatible.
-- Run once, by the migrations only: replayed by hand, the ids it wrote would be read as labels and dropped.
--
-- Read-only check, to run first (charts whose configuration or data sets filter treasury categories):
--   SELECT c.id, c."workspaceId", c.config -> 'treasury' -> 'categories' AS categories,
--          (SELECT jsonb_agg(d -> 'treasury' -> 'categories') FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.config -> 'datasets') = 'array' THEN c.config -> 'datasets' ELSE '[]'::jsonb END) AS d) AS dataset_categories
--   FROM "DashboardChart" c
--   WHERE c.config -> 'source' = '"treasury"' OR c.config::text LIKE '%"source": "treasury"%';

-- Full path of every category (« Parent › Enfant »), with its label and workspace.
CREATE TEMP TABLE treasury_category_paths AS
WITH RECURSIVE paths AS (
  SELECT id, "workspaceId", label, label::text AS path FROM "TreasuryCategory" WHERE "parentId" IS NULL
  UNION ALL
  SELECT child.id, child."workspaceId", child.label, paths.path || ' › ' || child.label
  FROM "TreasuryCategory" child JOIN paths ON child."parentId" = paths.id
)
SELECT id, "workspaceId", label, path FROM paths;

-- Ids of the categories of a workspace a list of paths (or bare labels) names; unknown values dropped. As it is when
-- not an array.
CREATE FUNCTION pg_temp.category_ids(workspace text, names jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(names) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(DISTINCT p.id), '[]'::jsonb)
      FROM jsonb_array_elements_text(names) AS t(name)
      JOIN treasury_category_paths p ON p."workspaceId" = workspace AND (p.path = t.name OR (position(' › ' IN t.name) = 0 AND p.label = t.name))
    )
    ELSE names
  END
$$;

-- A data set (or a chart configuration) with its category filter as ids; as it is without one.
CREATE FUNCTION pg_temp.with_category_ids(workspace text, item jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(item -> 'treasury' -> 'categories') = 'array' THEN jsonb_set(item, '{treasury,categories}', pg_temp.category_ids(workspace, item -> 'treasury' -> 'categories'))
    ELSE item
  END
$$;

UPDATE "DashboardChart" c
SET config = pg_temp.with_category_ids(c."workspaceId", c.config)
WHERE jsonb_typeof(c.config -> 'treasury' -> 'categories') = 'array' AND jsonb_array_length(c.config -> 'treasury' -> 'categories') > 0;

UPDATE "DashboardChart" c
SET config = jsonb_set(c.config, '{datasets}', (
  SELECT COALESCE(jsonb_agg(pg_temp.with_category_ids(c."workspaceId", t.dataset) ORDER BY t.position), '[]'::jsonb)
  FROM jsonb_array_elements(c.config -> 'datasets') WITH ORDINALITY AS t(dataset, position)
))
WHERE jsonb_typeof(c.config -> 'datasets') = 'array' AND jsonb_array_length(c.config -> 'datasets') > 0;

DROP TABLE treasury_category_paths;
