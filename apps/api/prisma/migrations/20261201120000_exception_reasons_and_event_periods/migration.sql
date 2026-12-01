-- Every exception of a repetition may cover a period (« du 1 au 10 août »), « supprimée », « annulée » or « modifiée »
-- (never moved to another day), and may have a reason (« Motif »), under one name in the common shape of the
-- exceptions: `reason`.
--
-- Existing data changes here:
--   - the exceptions of the créneaux and éphémérides ("WorkSchedule"."exceptions") and of the « Horaires » of the tasks
--     ("Task"."hours"->'exceptions') called their reason `label`: it becomes `reason` (an empty one is dropped), every
--     other field kept as it is;
--   - the table of the exceptions of the events ("CalendarEventException") gets the last day of a period ("to", none:
--     that day only) and the reason ("reason"), both empty for the rows already there.
-- Nothing else changes. An exception already without `label` is left as it is, and the columns are added only when
-- missing: running this twice does nothing more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many créneaux / éphémérides and tasks have exceptions with a `label` (`with_label`),
-- how many of those reasons are empty (`empty_labels`, dropped), and, for every list of exceptions, how many items
-- hold two exceptions sharing a day (`overlapping`): saved again, such an item is refused (« Le 5 août 2026 a déjà une
-- exception : changez-la ou choisissez d’autres jours. ») until one of the two is changed (nothing is lost, nothing is
-- changed by this migration).
--
--   WITH lists AS (
--     SELECT 'WorkSchedule' AS "table", "id", "exceptions" AS list FROM "WorkSchedule"
--     UNION ALL SELECT 'Task', "id", "hours"->'exceptions' FROM "Task"
--     UNION ALL SELECT 'Alarm', "id", "exceptions" FROM "Alarm"
--     UNION ALL SELECT 'TreasuryEntry', "id", "exceptions" FROM "TreasuryEntry"
--     UNION ALL SELECT 'RecurringInvoice', "id", "exceptions" FROM "RecurringInvoice"
--     UNION ALL SELECT 'Routine', "id", "moves" FROM "Routine"
--   ), items AS (
--     -- A plain day (a former shape) is read as that day.
--     SELECT l."table", l."id", CASE WHEN jsonb_typeof(e.value) = 'string' THEN jsonb_build_object('date', e.value #>> '{}') ELSE e.value END AS e, e.ordinality AS i
--     FROM lists l, jsonb_array_elements(CASE WHEN jsonb_typeof(l.list) = 'array' THEN l.list ELSE '[]'::jsonb END) WITH ORDINALITY e
--     WHERE jsonb_typeof(e.value) = 'string' OR (jsonb_typeof(e.value) = 'object' AND e.value ? 'date')
--   )
--   SELECT "table",
--     count(DISTINCT "id") FILTER (WHERE e ? 'label') AS with_label,
--     count(*) FILTER (WHERE e ? 'label' AND COALESCE(e->>'label', '') = '') AS empty_labels,
--     (SELECT count(DISTINCT a."id") FROM items a JOIN items b ON a."table" = b."table" AND a."id" = b."id" AND a.i < b.i
--       WHERE a."table" = items."table"
--         AND a.e->>'date' <= COALESCE(b.e->>'to', b.e->>'date') AND b.e->>'date' <= COALESCE(a.e->>'to', a.e->>'date')) AS overlapping
--   FROM items GROUP BY "table" ORDER BY "table";

ALTER TABLE "CalendarEventException" ADD COLUMN IF NOT EXISTS "to" DATE;
ALTER TABLE "CalendarEventException" ADD COLUMN IF NOT EXISTS "reason" TEXT;

UPDATE "WorkSchedule" w
SET "exceptions" = (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN jsonb_typeof(e.value) = 'object' AND e.value ? 'label'
        THEN (e.value - 'label') || CASE WHEN COALESCE(btrim(e.value->>'label'), '') <> '' THEN jsonb_build_object('reason', btrim(e.value->>'label')) ELSE '{}'::jsonb END
      ELSE e.value
    END ORDER BY e.ordinality), '[]'::jsonb)
  FROM jsonb_array_elements(w."exceptions") WITH ORDINALITY e
)
WHERE jsonb_typeof(w."exceptions") = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(w."exceptions") x WHERE jsonb_typeof(x) = 'object' AND x ? 'label');

UPDATE "Task" t
SET "hours" = jsonb_set(t."hours", '{exceptions}', (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN jsonb_typeof(e.value) = 'object' AND e.value ? 'label'
        THEN (e.value - 'label') || CASE WHEN COALESCE(btrim(e.value->>'label'), '') <> '' THEN jsonb_build_object('reason', btrim(e.value->>'label')) ELSE '{}'::jsonb END
      ELSE e.value
    END ORDER BY e.ordinality), '[]'::jsonb)
  FROM jsonb_array_elements(t."hours"->'exceptions') WITH ORDINALITY e
))
WHERE jsonb_typeof(t."hours") = 'object' AND jsonb_typeof(t."hours"->'exceptions') = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(t."hours"->'exceptions') x WHERE jsonb_typeof(x) = 'object' AND x ? 'label');
