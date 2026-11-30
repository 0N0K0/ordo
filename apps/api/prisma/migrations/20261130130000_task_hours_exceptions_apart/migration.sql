-- The « Horaires » of a task keep their exceptions next to their cases, in the common shape of the exceptions of a
-- créneau, never in the rules of their cases: the column "hours" of "Task" becomes { cases, exceptions }, `cases` the
-- cases as before (their rules holding their rhythm alone), `exceptions` [{ date, to?, kind: NONE, label, cases: [] }]
-- (a day, or a period `date` → `to`: occurrences « supprimées », no slot those days). No case: any time.
--
-- Existing data changes here, for every row of "Task" whose hours are still a list of cases (or anything else than an
-- object):
--   - the occurrences « supprimées » of the rules of its cases move to `exceptions`: a plain day or { date, kind: NONE }
--     becomes { date, kind: NONE, label: '', cases: [] }, a period { date, to, kind: NONE } or a former pause
--     { from, to } a period of them (a period of one day is that day). One per day (a period apart), in order of their
--     day;
--   - the rules of the cases lose `exceptions`, `changed`, `pauses` and `deletedUncounted`;
--   - hours without any case become { cases: [], exceptions: [] }, the new default of the column.
-- Nothing else changes; a row whose hours are already an object is left as it is, so running this twice does nothing
-- more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many tasks change, how many of them have hours, how many exceptions leave the
-- rules of their cases, and how many tasks would keep more than 5000 exceptions.
--
--   SELECT count(*) AS tasks_changed, count(*) FILTER (WHERE t.cases > 0) AS tasks_with_hours,
--     COALESCE(sum(t.rule_exceptions), 0) AS rule_exceptions_moved, count(*) FILTER (WHERE t.rule_exceptions > 5000) AS over_limit
--   FROM (
--     SELECT
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(k."hours") = 'array' THEN k."hours" ELSE '[]' END) c) AS cases,
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(k."hours") = 'array' THEN k."hours" ELSE '[]' END) c,
--          jsonb_array_elements(
--            CASE WHEN jsonb_typeof(c->'rule'->'exceptions') = 'array' THEN c->'rule'->'exceptions' ELSE '[]' END
--            || CASE WHEN jsonb_typeof(c->'rule'->'pauses') = 'array' THEN c->'rule'->'pauses' ELSE '[]' END) x
--        WHERE jsonb_typeof(x) = 'string' OR x->>'kind' = 'NONE' OR x ? 'from') AS rule_exceptions
--     FROM "Task" k
--     WHERE jsonb_typeof(k."hours") <> 'object'
--   ) t;
--
-- `tasks_changed` counts every task still in the former shape, those without hours (`[]`) included: they only take the
-- new empty shape. `rule_exceptions_moved` and `over_limit` are upper bounds: they count the days « supprimée » of the
-- rules before those left out below (twice the same day).
--
-- Limits: an occurrence « supprimée » in the rule of one case took that case away only; kept next to the cases, the day
-- « supprimé » of a single case now holds for every case that day (no slot of the hours that day: the list of
-- exceptions offered it for every case that day, so it was so for those added there). An occurrence « annulée » or
-- « modifiée » in the rule of a case (only an alarm had some) is left out: the hours of a task have occurrences
-- « supprimées » only. A day no longer one of the cases (the cases changed since) is kept, and dropped on the next
-- save of the hours. An occurrence of several days « supprimée » by its first day left every one of its days out; now
-- that day only. Hours may keep 5000 exceptions: those that would have more (`over_limit` above) are migrated all the
-- same, and refused on their next save until some are restored.

CREATE OR REPLACE FUNCTION pg_temp.ordo_list(p JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END
$$;

-- Occurrences « supprimées » a rule holds: its plain days, its exceptions NONE, its former pauses.
CREATE OR REPLACE FUNCTION pg_temp.ordo_rule_skipped(p_rule JSONB) RETURNS SETOF JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(e) = 'string' THEN jsonb_build_object('date', jsonb_build_array(e)->>0, 'kind', 'NONE')
              ELSE jsonb_build_object('date', e->>'date', 'to', e->>'to', 'kind', 'NONE') END
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'exceptions')) e
  WHERE jsonb_typeof(e) = 'string' OR (jsonb_typeof(e) = 'object' AND e->>'kind' = 'NONE' AND e->>'date' IS NOT NULL)
  UNION ALL
  SELECT jsonb_build_object('date', p->>'from', 'to', p->>'to', 'kind', 'NONE')
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'pauses')) p
  WHERE jsonb_typeof(p) = 'object' AND p->>'from' IS NOT NULL AND p->>'to' IS NOT NULL
$$;

-- Occurrences « supprimées » of the rules of some cases.
CREATE OR REPLACE FUNCTION pg_temp.ordo_cases_skipped(p_cases JSONB) RETURNS SETOF JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT s FROM jsonb_array_elements(pg_temp.ordo_list(p_cases)) c, LATERAL pg_temp.ordo_rule_skipped(c->'rule') s
$$;

-- Cases with rules of their rhythm alone.
CREATE OR REPLACE FUNCTION pg_temp.ordo_case_rhythms(p_cases JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p_cases) <> 'array' THEN p_cases ELSE (
    SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(c->'rule') = 'object'
        THEN jsonb_set(c, '{rule}', (c->'rule') - 'exceptions' - 'changed' - 'pauses' - 'deletedUncounted')
        ELSE c END ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(p_cases) WITH ORDINALITY AS t(c, n)) END
$$;

-- « Horaires » of a task in their new shape: their cases with rules of their rhythm alone, and the occurrences
-- « supprimées » of those rules next to them, one per day (a period apart), in order of their day.
CREATE OR REPLACE FUNCTION pg_temp.ordo_task_hours(p_hours JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  WITH entries AS (
    SELECT jsonb_build_object('label', '', 'cases', '[]'::jsonb) || jsonb_strip_nulls(s) AS entry
    FROM pg_temp.ordo_cases_skipped(p_hours) s
  ),
  -- A period of one day (or less) is that day.
  normalized AS (
    SELECT CASE WHEN entry->>'to' > entry->>'date' THEN entry ELSE entry - 'to' END AS entry
    FROM entries
    WHERE entry->>'date' IS NOT NULL
  ),
  kept AS (
    SELECT DISTINCT ON ((entry->>'date') || '/' || COALESCE(entry->>'to', '')) entry
    FROM normalized
    ORDER BY (entry->>'date') || '/' || COALESCE(entry->>'to', '')
  )
  SELECT jsonb_build_object(
    'cases', pg_temp.ordo_case_rhythms(pg_temp.ordo_list(p_hours)),
    'exceptions', COALESCE((SELECT jsonb_agg(entry ORDER BY entry->>'date', COALESCE(entry->>'to', entry->>'date')) FROM kept), '[]'::jsonb))
$$;

UPDATE "Task" t
SET "hours" = pg_temp.ordo_task_hours(t."hours")
WHERE jsonb_typeof(t."hours") <> 'object';

ALTER TABLE "Task" ALTER COLUMN "hours" SET DEFAULT '{"cases": [], "exceptions": []}';

DROP FUNCTION pg_temp.ordo_task_hours(JSONB);
DROP FUNCTION pg_temp.ordo_case_rhythms(JSONB);
DROP FUNCTION pg_temp.ordo_cases_skipped(JSONB);
DROP FUNCTION pg_temp.ordo_rule_skipped(JSONB);
DROP FUNCTION pg_temp.ordo_list(JSONB);
