-- The rule of a repetition holds its rhythm alone (frequency, days, end); its exceptions are kept with the item, in
-- one shape: [{ date, to?, kind: NONE | CANCELLED | MOVED, startDate?, time?, amount? }] (`to`: a period of
-- occurrences « supprimée »). This migration does it for the alarms, the forecasts of the treasury and the recurring
-- invoices: a new column "exceptions" next to their "recurrence".
--
-- Existing data changes here, for every row of "Alarm", "TreasuryEntry" and "RecurringInvoice" whose rule still holds
-- something of an exception (`exceptions`, `changed`, `pauses`, `deletedUncounted`):
--   - its exceptions move to "exceptions" (added to those already there): a plain day becomes { date, kind: NONE }
--     (« supprimée »); an exception with a kind stays as it is; a former change of an alarm (`changed`) becomes
--     CANCELLED (« annulée ») when it was cancelled, else MOVED (« modifiée ») with its other day and time; a former
--     pause { from, to } becomes { date: from, to, kind: NONE } (every occurrence of the period deleted). One per day
--     (a period apart): a « supprimée » wins, else the first one;
--   - its number of times (`count`) is lowered by its occurrences « annulée » (from its first day on): a cancelled
--     occurrence no longer takes one of the N places, so the same occurrences stay shown, at least 1;
--   - the rule loses `exceptions`, `changed`, `pauses` and `deletedUncounted`.
-- Nothing else changes; a row whose rule holds nothing of an exception is left as it is, so running this twice does
-- nothing more the second time (the columns are added only if missing). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many rows change, and how many have their number of times lowered.
--
--   SELECT t.name, count(*) AS rows_changed,
--     count(*) FILTER (WHERE jsonb_typeof(t.rule->'count') = 'number'
--       AND (EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.rule->'exceptions') = 'array' THEN t.rule->'exceptions' ELSE '[]' END) e WHERE e->>'kind' = 'CANCELLED')
--         OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.rule->'changed') = 'array' THEN t.rule->'changed' ELSE '[]' END) c WHERE c->>'cancelled' = 'true'))) AS counts_lowered
--   FROM (
--     SELECT 'Alarm' AS name, "recurrence" AS rule FROM "Alarm"
--     UNION ALL SELECT 'TreasuryEntry', "recurrence" FROM "TreasuryEntry"
--     UNION ALL SELECT 'RecurringInvoice', "recurrence" FROM "RecurringInvoice"
--   ) t
--   WHERE jsonb_typeof(t.rule) = 'object' AND t.rule ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']
--   GROUP BY t.name;
--
-- `counts_lowered` is an upper bound: it also counts rows whose cancelled occurrences are all before the first day or
-- past the end of the series (their count is then lowered too, see below).
--
-- Limits: the number of times is lowered by every « annulée » from the first day of the rule, even one that took no
-- place: left past the end of the series (never saved since the occurrences were pruned), or on a day that is no
-- longer a day of the rule (the rule changed since). Cancelled occurrences at the very
-- end of a series (« 3 fois », the 3rd cancelled) are no longer shown: a cancelled one after the last that takes place
-- ends the series (1, 2, 3 struck becomes 1, 2). A series whose occurrences were all cancelled keeps 1 that takes
-- place (the next one is shown). A former pause is now a period: past 5000 days of pause, the days it left out are
-- deleted too; a day of it cancelled or modified alone stays so.

ALTER TABLE "Alarm" ADD COLUMN IF NOT EXISTS "exceptions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "TreasuryEntry" ADD COLUMN IF NOT EXISTS "exceptions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "RecurringInvoice" ADD COLUMN IF NOT EXISTS "exceptions" JSONB NOT NULL DEFAULT '[]';

-- Exceptions of a rule as stored apart: those already kept, then those of the rule, its former changes and pauses, one
-- per day (a period apart), in order of their day.
CREATE FUNCTION pg_temp.ordo_exceptions_apart(p_rule JSONB, p_kept JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  WITH entries AS (
    SELECT e.value AS entry, 0 AS source, e.n
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_kept) = 'array' THEN p_kept ELSE '[]' END) WITH ORDINALITY AS e(value, n)
    UNION ALL
    SELECT CASE WHEN jsonb_typeof(e.value) = 'string' THEN jsonb_build_object('date', e.value #>> '{}', 'kind', 'NONE') ELSE jsonb_strip_nulls(e.value) END, 1, e.n
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rule->'exceptions') = 'array' THEN p_rule->'exceptions' ELSE '[]' END) WITH ORDINALITY AS e(value, n)
    UNION ALL
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'date', c.value->>'date',
        'kind', CASE WHEN c.value->>'cancelled' = 'true' THEN 'CANCELLED' ELSE 'MOVED' END,
        'startDate', NULLIF(c.value->>'startDate', ''),
        'time', NULLIF(c.value->>'time', ''))), 2, c.n
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rule->'changed') = 'array' THEN p_rule->'changed' ELSE '[]' END) WITH ORDINALITY AS c(value, n)
    UNION ALL
    SELECT jsonb_build_object('date', p.value->>'from', 'to', p.value->>'to', 'kind', 'NONE'), 3, p.n
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rule->'pauses') = 'array' THEN p_rule->'pauses' ELSE '[]' END) WITH ORDINALITY AS p(value, n)
  ),
  -- A period of one day (or less) is that day.
  normalized AS (
    SELECT CASE WHEN entry->>'to' > entry->>'date' THEN entry ELSE entry - 'to' END AS entry, source, n
    FROM entries
    WHERE jsonb_typeof(entry) = 'object' AND entry ? 'date' AND entry ? 'kind'
  ),
  kept AS (
    SELECT DISTINCT ON ((entry->>'date') || '/' || COALESCE(entry->>'to', '')) entry
    FROM normalized
    ORDER BY (entry->>'date') || '/' || COALESCE(entry->>'to', ''), (entry->>'kind' <> 'NONE'), source, n
  )
  SELECT COALESCE(jsonb_agg(entry ORDER BY entry->>'date', COALESCE(entry->>'to', entry->>'date')), '[]'::jsonb) FROM kept
$$;

-- Rule of its rhythm alone: its number of times lowered by its occurrences « annulée » moved apart (those not already
-- kept apart), from its first day, at least 1.
CREATE FUNCTION pg_temp.ordo_rhythm(p_rule JSONB, p_merged JSONB, p_kept JSONB, p_start DATE) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(r.rhythm->'count') = 'number' THEN jsonb_set(r.rhythm, '{count}', to_jsonb(GREATEST(1, (r.rhythm->>'count')::int - (
      SELECT count(*)::int FROM jsonb_array_elements(p_merged) m
      WHERE m->>'kind' = 'CANCELLED'
        AND (p_start IS NULL OR m->>'date' >= to_char(p_start, 'YYYY-MM-DD'))
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_kept) = 'array' THEN p_kept ELSE '[]' END) k
          WHERE k->>'date' = m->>'date' AND k->>'kind' = 'CANCELLED')))))
    ELSE r.rhythm
  END
  FROM (SELECT p_rule - 'exceptions' - 'changed' - 'pauses' - 'deletedUncounted' AS rhythm) r
$$;

UPDATE "Alarm" a
SET "exceptions" = x.merged, "recurrence" = pg_temp.ordo_rhythm(a."recurrence", x.merged, a."exceptions", a."startDate")
FROM (
  SELECT "id", pg_temp.ordo_exceptions_apart("recurrence", "exceptions") AS merged
  FROM "Alarm"
  WHERE jsonb_typeof("recurrence") = 'object' AND "recurrence" ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']
) x
WHERE x."id" = a."id";

UPDATE "TreasuryEntry" t
SET "exceptions" = x.merged, "recurrence" = pg_temp.ordo_rhythm(t."recurrence", x.merged, t."exceptions", t."date")
FROM (
  SELECT "id", pg_temp.ordo_exceptions_apart("recurrence", "exceptions") AS merged
  FROM "TreasuryEntry"
  WHERE jsonb_typeof("recurrence") = 'object' AND "recurrence" ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']
) x
WHERE x."id" = t."id";

UPDATE "RecurringInvoice" r
SET "exceptions" = x.merged, "recurrence" = pg_temp.ordo_rhythm(r."recurrence", x.merged, r."exceptions", r."startDate")
FROM (
  SELECT "id", pg_temp.ordo_exceptions_apart("recurrence", "exceptions") AS merged
  FROM "RecurringInvoice"
  WHERE jsonb_typeof("recurrence") = 'object' AND "recurrence" ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']
) x
WHERE x."id" = r."id";

DROP FUNCTION pg_temp.ordo_exceptions_apart(JSONB, JSONB);
DROP FUNCTION pg_temp.ordo_rhythm(JSONB, JSONB, JSONB, DATE);
