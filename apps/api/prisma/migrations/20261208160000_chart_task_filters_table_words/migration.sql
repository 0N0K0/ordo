-- The task filters of the dashboard charts (« filter » of a chart configuration and of each of its data sets) saved
-- with the former task filters are rewritten in the words of the task table, as the app read them until now: fields
-- renamed (dependsOn → blockedBy, blocks → blocking, relatedTo → related, trackedHours → trackedTime); for project,
-- parent and sprint, the operators in / inTree become anyOf
-- and notIn becomes noneOf; a relative sprint operator (current, previous, next, past, future) becomes anyOf of that
-- value. Every other condition, group and value is kept as it is (a condition on `title`, a field the task table no
-- longer has, too): nothing is lost, and a filter already in those words is unchanged (the migration can be replayed).
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (charts whose main filter or a data set filter still has a former field or operator):
--   SELECT c.id, c."workspaceId", c.config -> 'filter' AS filter,
--          (SELECT jsonb_agg(d -> 'filter') FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.config -> 'datasets') = 'array' THEN c.config -> 'datasets' ELSE '[]'::jsonb END) AS d) AS dataset_filters
--   FROM "DashboardChart" c
--   WHERE c.config::text ~ '"field": "(dependsOn|blocks|relatedTo|trackedHours)"'
--      OR c.config::text ~ '"operator": "(in|inTree|notIn|current|previous|next|past|future)"';

-- A condition in the words of the task table.
CREATE FUNCTION pg_temp.table_words_condition(node jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  field text := node ->> 'field';
  operator text := node ->> 'operator';
  result jsonb := node;
BEGIN
  field := CASE field
    WHEN 'dependsOn' THEN 'blockedBy'
    WHEN 'blocks' THEN 'blocking'
    WHEN 'relatedTo' THEN 'related'
    WHEN 'trackedHours' THEN 'trackedTime'
    ELSE field
  END;
  IF field IS NOT NULL THEN
    result := jsonb_set(result, '{field}', to_jsonb(field));
  END IF;
  IF field IN ('project', 'parent', 'sprint') THEN
    IF field = 'sprint' AND operator IN ('current', 'previous', 'next', 'past', 'future') THEN
      result := jsonb_set(jsonb_set(result, '{operator}', '"anyOf"'::jsonb), '{value}', jsonb_build_array(operator));
    ELSIF operator IN ('in', 'inTree') THEN
      result := jsonb_set(result, '{operator}', '"anyOf"'::jsonb);
    ELSIF operator = 'notIn' THEN
      result := jsonb_set(result, '{operator}', '"noneOf"'::jsonb);
    END IF;
  END IF;
  RETURN result;
END
$$;

-- A filter group or condition in the words of the task table, at any depth.
CREATE FUNCTION pg_temp.table_words_filter(node jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) IS DISTINCT FROM 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.table_words_filter(child) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node ? 'field' THEN
    RETURN pg_temp.table_words_condition(node);
  END IF;
  RETURN node;
END
$$;

-- A chart configuration (or a data set) with its task filter in the words of the task table; as it is without a
-- filter group.
CREATE FUNCTION pg_temp.with_table_words(item jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(item -> 'filter') = 'object' AND item -> 'filter' ->> 'type' = 'group' THEN jsonb_set(item, '{filter}', pg_temp.table_words_filter(item -> 'filter'))
    ELSE item
  END
$$;

UPDATE "DashboardChart" c
SET config = pg_temp.with_table_words(c.config)
WHERE c.config <> pg_temp.with_table_words(c.config);

UPDATE "DashboardChart" c
SET config = jsonb_set(c.config, '{datasets}', (
  SELECT COALESCE(jsonb_agg(pg_temp.with_table_words(t.dataset) ORDER BY t.position), '[]'::jsonb)
  FROM jsonb_array_elements(c.config -> 'datasets') WITH ORDINALITY AS t(dataset, position)
))
WHERE jsonb_typeof(c.config -> 'datasets') = 'array' AND jsonb_array_length(c.config -> 'datasets') > 0;
