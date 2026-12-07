-- A stored rule is its rhythm alone: its item keeps its exceptions apart. The keys "exceptions", "changed" and "pauses"
-- left EMPTY in stored rules (an empty list written by an older version) are removed; a key holding anything is left
-- as it is (none should: see the check below). The rules of the alarms, events, recurring invoices, forecasts and
-- routines, those of the cases of the routines and of the créneaux and éphémérides (their exceptions' cases too), and
-- those of the hours of the tasks.
--
-- Nothing else changes: the rules keep their rhythm, the exceptions kept apart are untouched. Running this twice does
-- nothing more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: for each place, the rules holding a non-empty "exceptions", "changed" or "pauses"
-- (expected 0 everywhere: they would be kept, and no longer read), and those holding one of these keys at all (the
-- empty ones are removed).
--
--   WITH rules(source, r) AS (
--     SELECT 'Alarm', recurrence FROM "Alarm" WHERE jsonb_typeof(recurrence) = 'object'
--     UNION ALL SELECT 'CalendarEvent', recurrence FROM "CalendarEvent" WHERE jsonb_typeof(recurrence) = 'object'
--     UNION ALL SELECT 'RecurringInvoice', recurrence FROM "RecurringInvoice" WHERE jsonb_typeof(recurrence) = 'object'
--     UNION ALL SELECT 'TreasuryEntry', recurrence FROM "TreasuryEntry" WHERE jsonb_typeof(recurrence) = 'object'
--     UNION ALL SELECT 'Routine', recurrence FROM "Routine" WHERE jsonb_typeof(recurrence) = 'object'
--     UNION ALL SELECT 'Routine.cases', c->'recurrence' FROM "Routine", jsonb_array_elements(CASE WHEN jsonb_typeof(cases) = 'array' THEN cases ELSE '[]' END) c
--     UNION ALL SELECT 'WorkSchedule.cases', c->'rule' FROM "WorkSchedule", jsonb_array_elements(CASE WHEN jsonb_typeof(cases) = 'array' THEN cases ELSE '[]' END) c
--     UNION ALL SELECT 'WorkSchedule.exceptions', c->'rule' FROM "WorkSchedule", jsonb_array_elements(CASE WHEN jsonb_typeof(exceptions) = 'array' THEN exceptions ELSE '[]' END) e, jsonb_array_elements(CASE WHEN jsonb_typeof(e->'cases') = 'array' THEN e->'cases' ELSE '[]' END) c
--     UNION ALL SELECT 'Task.hours', c->'rule' FROM "Task", jsonb_array_elements(CASE WHEN jsonb_typeof(hours->'cases') = 'array' THEN hours->'cases' ELSE '[]' END) c
--     UNION ALL SELECT 'Task.hours.exceptions', c->'rule' FROM "Task", jsonb_array_elements(CASE WHEN jsonb_typeof(hours->'exceptions') = 'array' THEN hours->'exceptions' ELSE '[]' END) e, jsonb_array_elements(CASE WHEN jsonb_typeof(e->'cases') = 'array' THEN e->'cases' ELSE '[]' END) c
--   )
--   SELECT source,
--          count(*) FILTER (WHERE (r ? 'exceptions' AND r->'exceptions' <> '[]') OR (r ? 'changed' AND r->'changed' <> '[]') OR (r ? 'pauses' AND r->'pauses' <> '[]')) AS not_empty,
--          count(*) FILTER (WHERE r ? 'exceptions' OR r ? 'changed' OR r ? 'pauses') AS with_keys
--   FROM rules WHERE jsonb_typeof(r) = 'object' GROUP BY source ORDER BY source;

-- A rule without its empty "exceptions", "changed" and "pauses".
CREATE FUNCTION pg_temp.rhythm_only(r jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  -- One key at a time: « jsonb - text[] » only came with PostgreSQL 10.
  SELECT CASE WHEN p IS NOT NULL AND jsonb_typeof(p) = 'object' AND p -> 'pauses' = '[]'::jsonb THEN p - 'pauses' ELSE p END
  FROM (
    SELECT CASE WHEN c IS NOT NULL AND jsonb_typeof(c) = 'object' AND c -> 'changed' = '[]'::jsonb THEN c - 'changed' ELSE c END AS p
    FROM (SELECT CASE WHEN r IS NOT NULL AND jsonb_typeof(r) = 'object' AND r -> 'exceptions' = '[]'::jsonb THEN r - 'exceptions' ELSE r END AS c) AS e
  ) AS t
$$;

-- Cases (a list) whose rule, under a field, is its rhythm alone.
CREATE FUNCTION pg_temp.cases_rhythm_only(cases jsonb, field text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN cases IS NULL OR jsonb_typeof(cases) <> 'array' OR jsonb_array_length(cases) = 0 THEN cases
    ELSE (
      SELECT jsonb_agg(CASE WHEN jsonb_typeof(c) = 'object' AND c ? field THEN jsonb_set(c, ARRAY[field], pg_temp.rhythm_only(c -> field)) ELSE c END ORDER BY i)
      FROM jsonb_array_elements(cases) WITH ORDINALITY AS t(c, i)
    )
  END
$$;

-- Exceptions (a list) whose cases have their rule as its rhythm alone.
CREATE FUNCTION pg_temp.exception_cases_rhythm_only(exceptions jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN exceptions IS NULL OR jsonb_typeof(exceptions) <> 'array' OR jsonb_array_length(exceptions) = 0 THEN exceptions
    ELSE (
      SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' AND e ? 'cases' THEN jsonb_set(e, '{cases}', pg_temp.cases_rhythm_only(e -> 'cases', 'rule')) ELSE e END ORDER BY i)
      FROM jsonb_array_elements(exceptions) WITH ORDINALITY AS t(e, i)
    )
  END
$$;

UPDATE "Alarm" SET recurrence = pg_temp.rhythm_only(recurrence) WHERE recurrence IS DISTINCT FROM pg_temp.rhythm_only(recurrence);
UPDATE "CalendarEvent" SET recurrence = pg_temp.rhythm_only(recurrence) WHERE recurrence IS DISTINCT FROM pg_temp.rhythm_only(recurrence);
UPDATE "RecurringInvoice" SET recurrence = pg_temp.rhythm_only(recurrence) WHERE recurrence IS DISTINCT FROM pg_temp.rhythm_only(recurrence);
UPDATE "TreasuryEntry" SET recurrence = pg_temp.rhythm_only(recurrence) WHERE recurrence IS DISTINCT FROM pg_temp.rhythm_only(recurrence);
UPDATE "Routine" SET recurrence = pg_temp.rhythm_only(recurrence) WHERE recurrence IS DISTINCT FROM pg_temp.rhythm_only(recurrence);
UPDATE "Routine" SET cases = pg_temp.cases_rhythm_only(cases, 'recurrence') WHERE cases IS DISTINCT FROM pg_temp.cases_rhythm_only(cases, 'recurrence');
UPDATE "WorkSchedule" SET cases = pg_temp.cases_rhythm_only(cases, 'rule') WHERE cases IS DISTINCT FROM pg_temp.cases_rhythm_only(cases, 'rule');
UPDATE "WorkSchedule" SET exceptions = pg_temp.exception_cases_rhythm_only(exceptions) WHERE exceptions IS DISTINCT FROM pg_temp.exception_cases_rhythm_only(exceptions);
UPDATE "Task" SET hours = jsonb_set(hours, '{cases}', pg_temp.cases_rhythm_only(hours -> 'cases', 'rule'))
  WHERE jsonb_typeof(hours) = 'object' AND jsonb_typeof(hours -> 'cases') = 'array' AND hours -> 'cases' IS DISTINCT FROM pg_temp.cases_rhythm_only(hours -> 'cases', 'rule');
UPDATE "Task" SET hours = jsonb_set(hours, '{exceptions}', pg_temp.exception_cases_rhythm_only(hours -> 'exceptions'))
  WHERE jsonb_typeof(hours) = 'object' AND jsonb_typeof(hours -> 'exceptions') = 'array' AND hours -> 'exceptions' IS DISTINCT FROM pg_temp.exception_cases_rhythm_only(hours -> 'exceptions');

DROP FUNCTION pg_temp.exception_cases_rhythm_only(jsonb);
DROP FUNCTION pg_temp.cases_rhythm_only(jsonb, text);
DROP FUNCTION pg_temp.rhythm_only(jsonb);
