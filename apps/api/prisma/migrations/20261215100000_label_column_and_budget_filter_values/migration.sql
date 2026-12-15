-- The stored table views and column defaults hold only the current ids and values, which the app reads as they are:
-- - the label column is `label`: the old ids `title` (tasks, routines, catalog, documents of a project, accounting
--   documents) and `name` (recurring invoices, lists, shopping lists, items of a shopping list, products, work
--   schedules) left in a saved view (column order, hidden columns, widths, sorts, grouping, footer, filter conditions)
--   or in the column defaults of those tables are renamed `label`; the views of the old kinds TASKS and ROUTINES (`title`) and SHOPPING_LISTS
--   (`name`) are converted too. In the column order and the hidden columns of those views and column defaults, each id
--   is kept once, at its first place; a width or a footer already kept under `label` stays, the one of the old id
--   dropped.
-- - « Moi » and the everyday context in the filters of the budget tables (« who » and « context ») are `me`: the old
--   value `none` of their conditions is renamed `me` (each value once).
-- Anything else stays as it is. Replayed, it changes nothing. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (rows that may need converting: upper bounds, as a filter value or a text holding the
-- word is counted too, so a count may stay above 0 afterwards):
--   SELECT
--     (SELECT count(*) FROM "TaskView" WHERE (("kind" = 'TABLE' AND ("tableKey" IN ('tasks', 'routines', 'catalog', 'project-documents')
--        OR "tableKey" LIKE 'documents-%')) OR "kind" IN ('TASKS', 'ROUTINES')) AND "config"::text LIKE '%"title"%') AS title_views,
--     (SELECT count(*) FROM "TaskView" WHERE (("kind" = 'TABLE' AND "tableKey" IN ('recurring-invoices', 'lists', 'shopping-lists',
--        'shopping-list', 'shopping-products', 'work-schedules')) OR "kind" = 'SHOPPING_LISTS') AND "config"::text LIKE '%"name"%') AS name_views,
--     (SELECT count(*) FROM "Workspace" WHERE "tableColumns"::text LIKE '%"title"%' OR "tableColumns"::text LIKE '%"name"%') AS column_defaults,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('treasury-budgets', 'treasury-budget-report', 'treasury-budget-outside')
--        AND "config"::text LIKE '%"none"%') AS budget_views;

BEGIN;

-- An array kept with each value once, at its first place (as it is when not an array).
CREATE FUNCTION pg_temp.distinct_values(items jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(items) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(element ORDER BY position), '[]'::jsonb)
      FROM (
        SELECT element, position, row_number() OVER (PARTITION BY element ORDER BY position) AS rank
        FROM jsonb_array_elements(items) WITH ORDINALITY AS t(element, position)
      ) AS numbered
      WHERE rank = 1
    )
    ELSE items
  END
$$;

-- A value, the new one for the old one (as it is otherwise).
CREATE FUNCTION pg_temp.renamed_value(item jsonb, old_value text, new_value text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN item = to_jsonb(old_value) THEN to_jsonb(new_value) ELSE item END
$$;

-- A value or an array of values, the old one renamed; an array holding it then keeps each value once (as it is otherwise).
CREATE FUNCTION pg_temp.renamed_values(items jsonb, old_value text, new_value text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(items) = 'array' AND items @> jsonb_build_array(old_value) THEN pg_temp.distinct_values((
      SELECT COALESCE(jsonb_agg(pg_temp.renamed_value(element, old_value, new_value) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(items) WITH ORDINALITY AS t(element, position)
    ))
    WHEN jsonb_typeof(items) = 'array' THEN items
    ELSE pg_temp.renamed_value(items, old_value, new_value)
  END
$$;

-- An object keyed by column, the old key renamed `label` (a value already under `label` kept; as it is without the old key).
CREATE FUNCTION pg_temp.label_key(item jsonb, old_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(item) = 'object' AND item ? old_id AND item ? 'label' THEN item - old_id
    WHEN jsonb_typeof(item) = 'object' AND item ? old_id THEN (item - old_id) || jsonb_build_object('label', item -> old_id)
    ELSE item
  END
$$;

-- An array of sorts ({ id, desc }), the old id renamed `label`, in the same order.
CREATE FUNCTION pg_temp.label_sorts(sorts jsonb, old_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(sorts) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(element) = 'object' AND element ? 'id' THEN jsonb_set(element, '{id}', pg_temp.renamed_value(element -> 'id', old_id, 'label')) ELSE element END ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(sorts) WITH ORDINALITY AS t(element, position)
    )
    ELSE sorts
  END
$$;

-- A filter group or condition, the old id renamed `label` in the field of every condition, at any depth.
CREATE FUNCTION pg_temp.label_filter(node jsonb, old_id text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) IS DISTINCT FROM 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.label_filter(child, old_id) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node ? 'field' THEN
    RETURN jsonb_set(node, '{field}', pg_temp.renamed_value(node -> 'field', old_id, 'label'));
  END IF;
  RETURN node;
END
$$;

-- A saved view (or column defaults) with the old id of its label column renamed `label` wherever a column id is kept,
-- each id of its column order and hidden columns once.
CREATE FUNCTION pg_temp.with_label_column(config jsonb, old_id text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
BEGIN
  IF jsonb_typeof(config) IS DISTINCT FROM 'object' THEN
    RETURN config;
  END IF;
  IF result ? 'columnOrder' THEN result := jsonb_set(result, '{columnOrder}', pg_temp.distinct_values(pg_temp.renamed_values(result -> 'columnOrder', old_id, 'label'))); END IF;
  IF result ? 'hiddenColumns' THEN result := jsonb_set(result, '{hiddenColumns}', pg_temp.distinct_values(pg_temp.renamed_values(result -> 'hiddenColumns', old_id, 'label'))); END IF;
  IF result ? 'columnSizing' THEN result := jsonb_set(result, '{columnSizing}', pg_temp.label_key(result -> 'columnSizing', old_id)); END IF;
  IF result ? 'footer' THEN result := jsonb_set(result, '{footer}', pg_temp.label_key(result -> 'footer', old_id)); END IF;
  IF result ? 'sorting' THEN result := jsonb_set(result, '{sorting}', pg_temp.label_sorts(result -> 'sorting', old_id)); END IF;
  IF result ? 'groupBy' THEN result := jsonb_set(result, '{groupBy}', pg_temp.renamed_value(result -> 'groupBy', old_id, 'label')); END IF;
  IF result ? 'filter' THEN result := jsonb_set(result, '{filter}', pg_temp.label_filter(result -> 'filter', old_id)); END IF;
  RETURN result;
END
$$;

-- Old id of the label column of a table (its key), null for a table that never had one.
CREATE FUNCTION pg_temp.old_label_id(table_key text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN table_key IN ('tasks', 'routines', 'catalog', 'project-documents') OR table_key LIKE 'documents-%' THEN 'title'
    WHEN table_key IN ('recurring-invoices', 'lists', 'shopping-lists', 'shopping-list', 'shopping-products', 'work-schedules') THEN 'name'
    ELSE NULL
  END
$$;

-- The column defaults of every table of a workspace (by table key), the old id of each one's label column renamed.
CREATE FUNCTION pg_temp.label_column_defaults(defaults jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(defaults) = 'object' THEN (
      SELECT COALESCE(jsonb_object_agg(key, CASE WHEN pg_temp.old_label_id(key) IS NULL THEN value ELSE pg_temp.with_label_column(value, pg_temp.old_label_id(key)) END), '{}'::jsonb)
      FROM jsonb_each(defaults)
    )
    ELSE defaults
  END
$$;

-- A filter group or condition of a budget table, `none` renamed `me` in the value of its « who » and « context »
-- conditions, at any depth.
CREATE FUNCTION pg_temp.budget_filter(node jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) IS DISTINCT FROM 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.budget_filter(child) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node -> 'field' IN ('"who"'::jsonb, '"context"'::jsonb) AND node ? 'value' THEN
    RETURN jsonb_set(node, '{value}', pg_temp.renamed_values(node -> 'value', 'none', 'me'));
  END IF;
  RETURN node;
END
$$;

-- A saved view of a budget table, the old values of its filter renamed.
CREATE FUNCTION pg_temp.budget_view(config jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(config) = 'object' AND config ? 'filter' THEN jsonb_set(config, '{filter}', pg_temp.budget_filter(config -> 'filter')) ELSE config END
$$;

-- `title`: the tasks, routines, catalog and documents (and the task and routine views of the old kinds).
UPDATE "TaskView" SET "config" = pg_temp.with_label_column("config", 'title')
WHERE (("kind" = 'TABLE' AND pg_temp.old_label_id("tableKey") = 'title') OR "kind" IN ('TASKS', 'ROUTINES'))
  AND "config" <> pg_temp.with_label_column("config", 'title');

-- `name`: the recurring invoices, lists, shopping lists, their items, the products and the work schedules (and the
-- shopping list views of the old kind).
UPDATE "TaskView" SET "config" = pg_temp.with_label_column("config", 'name')
WHERE (("kind" = 'TABLE' AND pg_temp.old_label_id("tableKey") = 'name') OR "kind" = 'SHOPPING_LISTS')
  AND "config" <> pg_temp.with_label_column("config", 'name');

-- The column defaults of the tables of each workspace.
UPDATE "Workspace" SET "tableColumns" = pg_temp.label_column_defaults("tableColumns")
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" <> pg_temp.label_column_defaults("tableColumns");

-- « Moi » and the everyday context in the filters of the budget tables.
UPDATE "TaskView" SET "config" = pg_temp.budget_view("config")
WHERE "kind" = 'TABLE' AND "tableKey" IN ('treasury-budgets', 'treasury-budget-report', 'treasury-budget-outside')
  AND "config" <> pg_temp.budget_view("config");

DROP FUNCTION pg_temp.budget_view(jsonb);
DROP FUNCTION pg_temp.budget_filter(jsonb);
DROP FUNCTION pg_temp.label_column_defaults(jsonb);
DROP FUNCTION pg_temp.old_label_id(text);
DROP FUNCTION pg_temp.with_label_column(jsonb, text);
DROP FUNCTION pg_temp.label_filter(jsonb, text);
DROP FUNCTION pg_temp.label_sorts(jsonb, text);
DROP FUNCTION pg_temp.label_key(jsonb, text);
DROP FUNCTION pg_temp.renamed_values(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_value(jsonb, text, text);
DROP FUNCTION pg_temp.distinct_values(jsonb);

COMMIT;
