-- The categories of a task are named `categories` wherever an id of them is kept (they were still named « tags »):
-- - the column of the task table `tags` → `categories`: in the saved views of the tasks (column order, hidden columns,
--   widths, sorts, grouping, footer, filter conditions; the views of the old kind TASKS too), in the column defaults
--   of the tasks of each workspace, in the task filter and the task block fields of the views of the calendar, in the
--   task filter of « Ma journée », in the task filters of the dashboard charts (main data set and other data sets) and
--   in the conditions of the task rules;
-- - the grouping of the charts `tags` → `categories` (axis and series, of the main data set and of the others);
-- - the field of the task rules `TAGS` → `CATEGORIES` (the field of their trigger and of each of their actions).
-- Only these keys are rewritten: a filter value, a label or any other text holding « tags » stays as it is.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (rows to convert; each count is 0 afterwards unless a value of a filter is the word
-- « tags » or « TAGS »):
--   SELECT
--     (SELECT count(*) FROM "TaskView" WHERE (("kind" = 'TABLE' AND "tableKey" IN ('tasks', 'calendar')) OR "kind" = 'TASKS')
--        AND "config"::text LIKE '%"tags"%') AS views,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object'
--        AND ("tableColumns" -> 'tasks')::text LIKE '%"tags"%') AS column_defaults,
--     (SELECT count(*) FROM "UserWorkspaceSettings" WHERE "myDay"::text LIKE '%"tags"%') AS my_day,
--     (SELECT count(*) FROM "DashboardChart" WHERE "config"::text LIKE '%"tags"%') AS charts,
--     (SELECT count(*) FROM "TaskAutomation" WHERE "trigger"::text LIKE '%"TAGS"%' OR "actions"::text LIKE '%"TAGS"%'
--        OR "condition"::text LIKE '%"tags"%') AS rules;

BEGIN;

-- The id itself, the new one for the old one (as it is otherwise).
CREATE FUNCTION pg_temp.renamed_id(id jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN id = to_jsonb(old_id) THEN to_jsonb(new_id) ELSE id END
$$;

-- An array of ids, the old one renamed, in the same order, the new id kept once (where it is first: a list holding
-- both ids keeps the first of them); as it is when not an array.
CREATE FUNCTION pg_temp.renamed_ids(ids jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(ids) = 'array' THEN (
      WITH renamed AS (
        SELECT pg_temp.renamed_id(element, old_id, new_id) AS element, position
        FROM jsonb_array_elements(ids) WITH ORDINALITY AS t(element, position)
      )
      SELECT COALESCE(jsonb_agg(element ORDER BY position), '[]'::jsonb) FROM renamed
      WHERE element <> to_jsonb(new_id) OR position = (SELECT min(position) FROM renamed WHERE element = to_jsonb(new_id))
    )
    ELSE ids
  END
$$;

-- An object keyed by column, the old key renamed; when it has both keys, the value of the new one kept (as it is
-- without the old key).
CREATE FUNCTION pg_temp.renamed_key(item jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(item) = 'object' AND item ? old_id AND item ? new_id THEN item - old_id
    WHEN jsonb_typeof(item) = 'object' AND item ? old_id THEN (item - old_id) || jsonb_build_object(new_id, item -> old_id)
    ELSE item
  END
$$;

-- An array of objects, the old id renamed in the given key of each, in the same order (sorts { id, desc }, actions
-- { kind, field, value }).
CREATE FUNCTION pg_temp.renamed_in_each(items jsonb, key text, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(items) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(element) = 'object' AND element ? key THEN jsonb_set(element, ARRAY[key], pg_temp.renamed_id(element -> key, old_id, new_id)) ELSE element END ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(items) WITH ORDINALITY AS t(element, position)
    )
    ELSE items
  END
$$;

-- A filter group or condition, the old id renamed in the field of every condition, at any depth (values kept).
CREATE FUNCTION pg_temp.renamed_filter(node jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) IS DISTINCT FROM 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.renamed_filter(child, old_id, new_id) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node ? 'field' THEN
    RETURN jsonb_set(node, '{field}', pg_temp.renamed_id(node -> 'field', old_id, new_id));
  END IF;
  RETURN node;
END
$$;

-- An object with the given key changed by a function of it (as it is without that key, or when not an object).
-- `change` names what is done: 'id', 'ids' or 'filter'.
CREATE FUNCTION pg_temp.changed_at(item jsonb, key text, change text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT item ? key THEN
    RETURN item;
  END IF;
  RETURN jsonb_set(item, ARRAY[key], CASE change
    WHEN 'id' THEN pg_temp.renamed_id(item -> key, 'tags', 'categories')
    WHEN 'ids' THEN pg_temp.renamed_ids(item -> key, 'tags', 'categories')
    ELSE pg_temp.renamed_filter(item -> key, 'tags', 'categories')
  END);
END
$$;

-- A saved view of the tasks (or their column defaults) with the column renamed wherever a column id is kept.
CREATE FUNCTION pg_temp.task_view(config jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
BEGIN
  IF jsonb_typeof(config) IS DISTINCT FROM 'object' THEN
    RETURN config;
  END IF;
  result := pg_temp.changed_at(result, 'columnOrder', 'ids');
  result := pg_temp.changed_at(result, 'hiddenColumns', 'ids');
  IF result ? 'columnSizing' THEN result := jsonb_set(result, '{columnSizing}', pg_temp.renamed_key(result -> 'columnSizing', 'tags', 'categories')); END IF;
  IF result ? 'footer' THEN result := jsonb_set(result, '{footer}', pg_temp.renamed_key(result -> 'footer', 'tags', 'categories')); END IF;
  IF result ? 'sorting' THEN result := jsonb_set(result, '{sorting}', pg_temp.renamed_in_each(result -> 'sorting', 'id', 'tags', 'categories')); END IF;
  result := pg_temp.changed_at(result, 'groupBy', 'id');
  result := pg_temp.changed_at(result, 'filter', 'filter');
  RETURN result;
END
$$;

-- A view of the calendar or the settings of « Ma journée »: the filter of the tasks, and the fields of their blocks.
CREATE FUNCTION pg_temp.calendar_view(config jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
BEGIN
  IF jsonb_typeof(result -> 'filters') = 'object' THEN
    result := jsonb_set(result, '{filters}', pg_temp.changed_at(result -> 'filters', 'tasks', 'filter'));
  END IF;
  IF jsonb_typeof(result -> 'blockFields') = 'object' THEN
    result := jsonb_set(result, '{blockFields}', pg_temp.changed_at(result -> 'blockFields', 'tasks', 'ids'));
  END IF;
  RETURN result;
END
$$;

-- A data set of a chart (the main one is the chart itself): its axis, its series and its filter of the tasks.
CREATE FUNCTION pg_temp.chart_data_set(config jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.changed_at(pg_temp.changed_at(pg_temp.changed_at(config, 'dimension', 'id'), 'series', 'id'), 'filter', 'filter')
$$;

-- A chart: its main data set and each of the others, in the same order.
CREATE FUNCTION pg_temp.chart(config jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := pg_temp.chart_data_set(config);
BEGIN
  IF jsonb_typeof(result -> 'datasets') = 'array' THEN
    result := jsonb_set(result, '{datasets}', (
      SELECT COALESCE(jsonb_agg(pg_temp.chart_data_set(dataset) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(result -> 'datasets') WITH ORDINALITY AS t(dataset, position)
    ));
  END IF;
  RETURN result;
END
$$;

UPDATE "TaskView" SET "config" = pg_temp.task_view("config")
WHERE (("kind" = 'TABLE' AND "tableKey" = 'tasks') OR "kind" = 'TASKS') AND "config" <> pg_temp.task_view("config");

UPDATE "TaskView" SET "config" = pg_temp.calendar_view("config")
WHERE "kind" = 'TABLE' AND "tableKey" = 'calendar' AND "config" <> pg_temp.calendar_view("config");

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{tasks}', pg_temp.task_view("tableColumns" -> 'tasks'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'tasks'
  AND "tableColumns" -> 'tasks' <> pg_temp.task_view("tableColumns" -> 'tasks');

UPDATE "UserWorkspaceSettings" SET "myDay" = pg_temp.calendar_view("myDay")
WHERE jsonb_typeof("myDay") = 'object' AND "myDay" <> pg_temp.calendar_view("myDay");

UPDATE "DashboardChart" SET "config" = pg_temp.chart("config")
WHERE jsonb_typeof("config") = 'object' AND "config" <> pg_temp.chart("config");

UPDATE "TaskAutomation" SET
  "trigger" = CASE WHEN jsonb_typeof("trigger") = 'object' AND "trigger" ? 'field' THEN jsonb_set("trigger", '{field}', pg_temp.renamed_id("trigger" -> 'field', 'TAGS', 'CATEGORIES')) ELSE "trigger" END,
  "actions" = pg_temp.renamed_in_each("actions", 'field', 'TAGS', 'CATEGORIES'),
  "condition" = pg_temp.renamed_filter("condition", 'tags', 'categories')
WHERE "trigger"::text LIKE '%"TAGS"%' OR "actions"::text LIKE '%"TAGS"%' OR "condition"::text LIKE '%"tags"%';

DROP FUNCTION pg_temp.chart(jsonb);
DROP FUNCTION pg_temp.chart_data_set(jsonb);
DROP FUNCTION pg_temp.calendar_view(jsonb);
DROP FUNCTION pg_temp.task_view(jsonb);
DROP FUNCTION pg_temp.changed_at(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_filter(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_in_each(jsonb, text, text, text);
DROP FUNCTION pg_temp.renamed_key(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_ids(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_id(jsonb, text, text);

COMMIT;
