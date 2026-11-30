-- The exceptions of an event live in its table "CalendarEventException" only, never in its rule: the rule of a
-- recurring event holds its rhythm alone (frequency, days, end). An occurrence « supprimée » is a row `cancelled`, an
-- occurrence « annulée » a row `calledOff`, an occurrence « modifiée » a row with its own fields.
--
-- Existing data changes here, for every row of "CalendarEvent" whose rule still holds something of an exception
-- (`exceptions`, `changed`, `pauses`, `deletedUncounted`):
--   - its days « supprimée » (a plain day, { date, kind: NONE }, a period { date, to, kind: NONE }, a former pause
--     { from, to }) become rows `cancelled` of its table, on the days that may be days of its rule (its weekdays, its
--     day of the month, its weekday, its month or its week, when chosen), from its first day and up to its end date;
--     a day that already has a row keeps it, marked `cancelled` (the rule took that occurrence away, as it was shown).
--     The days of former pauses past 5000 exceptions of the rule (those it left out: their occurrences were shown) are
--     left out;
--   - its days « annulée » ({ date, kind: CANCELLED }, none was ever written for an event) become rows `calledOff`
--     with the fields of the series that day; a day that already has a row keeps it, marked `calledOff`;
--   - its rule loses `exceptions`, `changed`, `pauses` and `deletedUncounted`.
-- Its number of times (`count`) is not changed: « N fois » are N occurrences that take place, those « supprimées » and
-- « annulées » take none of them. A series that counted some of them (its occurrences « annulées », and its occurrences
-- « supprimées » of a rule saved without `deletedUncounted`) goes on after its former last occurrence, by as many
-- occurrences: no occurrence shown before disappears (« tous les lundis, 5 fois » from Monday 2 November 2026, the 9th
-- « annulée »: it went up to the 30th, it now goes up to Monday 7 December).
-- Nothing else changes; a rule holding nothing of an exception is left as it is, so running this twice does nothing
-- more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many events change, how many rows their days « supprimée » and « annulée » make
-- at most (`rows_at_most`, before those already in the table and those that are no day of the rule), how many former
-- pauses are left out past 5000 exceptions, how many entries of another kind are dropped (none was ever written for
-- an event), and how many series with a number of times go on after their former last occurrence.
--
--   SELECT
--     count(*) FILTER (WHERE jsonb_typeof(e."recurrence") = 'object' AND e."recurrence" ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']) AS events_changed,
--     sum((SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."recurrence"->'exceptions') = 'array' THEN e."recurrence"->'exceptions' ELSE '[]' END) x
--          WHERE jsonb_typeof(x) = 'string' OR x->>'kind' IN ('NONE', 'CANCELLED'))) AS rule_days,
--     sum((SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."recurrence"->'pauses') = 'array' THEN e."recurrence"->'pauses' ELSE '[]' END) p)) AS pauses,
--     sum((SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."recurrence"->'exceptions') = 'array' THEN e."recurrence"->'exceptions' ELSE '[]' END) x
--          WHERE jsonb_typeof(x) = 'object' AND COALESCE(x->>'kind', '') NOT IN ('NONE', 'CANCELLED'))
--       + (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."recurrence"->'changed') = 'array' THEN e."recurrence"->'changed' ELSE '[]' END) c)) AS dropped,
--     count(*) FILTER (WHERE jsonb_typeof(e."recurrence"->'count') = 'number' AND (
--       EXISTS (SELECT 1 FROM "CalendarEventException" r WHERE r."eventId" = e."id" AND r."calledOff" AND NOT r."cancelled" AND r."date" >= e."startDate")
--       OR (COALESCE(e."recurrence"->>'deletedUncounted', 'false') <> 'true'
--         AND EXISTS (SELECT 1 FROM "CalendarEventException" r WHERE r."eventId" = e."id" AND r."cancelled" AND r."date" >= e."startDate")))) AS series_going_on
--   FROM "CalendarEvent" e
--   WHERE jsonb_typeof(e."recurrence") = 'object';
--
-- `series_going_on` also counts series whose occurrences « annulée » or « supprimée » are past their former end (they
-- then show the same occurrences). No occurrence that has comments, times, checklists or routine links disappears: the
-- days made « supprimées » were already taken away by the rule, the series only go on.
--
-- Limits: a period « supprimée » or a former pause makes a row on each day that may be a day of the rule (its
-- interval aside: a row on a day of the pattern the rule skips does nothing). A day « supprimée » of the rule that
-- already had its row « annulée » or « modifiée » is « supprimée » (as it was shown). An entry « modifiée », or a
-- former change of an alarm (`changed`), in the rule of an event (none was ever written) is dropped. A day
-- « annulée » of the rule gets the fields of the series that day, its length that of the event (a length of the rule
-- in weeks or months is not read).

-- Whether a day may be a day of a rule, whatever its first day: its weekdays, its day of the month, its weekday, its
-- month or its week, when chosen (`mayOccurOn`).
CREATE FUNCTION pg_temp.ordo_may_occur(p_rule JSONB, p_day DATE) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_rule->>'frequency' = 'WEEKLY' THEN
      COALESCE(jsonb_typeof(p_rule->'weekdays'), '') <> 'array' OR jsonb_array_length(p_rule->'weekdays') = 0
        OR (p_rule->'weekdays') @> to_jsonb(extract(isodow FROM p_day)::int)
    WHEN p_rule->>'frequency' = 'DAILY' THEN TRUE
    WHEN p_rule->>'frequency' = 'YEARLY' AND p_rule->>'monthlyMode' = 'WEEK' THEN
      (COALESCE(jsonb_typeof(p_rule->'week'), '') <> 'number' OR extract(week FROM p_day)::int = (p_rule->>'week')::int)
        AND (COALESCE(jsonb_typeof(p_rule->'weekday'), '') <> 'number' OR extract(isodow FROM p_day)::int = (p_rule->>'weekday')::int)
    WHEN p_rule->>'frequency' = 'YEARLY' AND jsonb_typeof(p_rule->'month') = 'number' AND extract(month FROM p_day)::int <> (p_rule->>'month')::int THEN FALSE
    WHEN p_rule->>'monthlyMode' = 'WEEKDAY' THEN
      COALESCE(jsonb_typeof(p_rule->'weekday'), '') <> 'number' OR extract(isodow FROM p_day)::int = (p_rule->>'weekday')::int
    WHEN COALESCE(jsonb_typeof(p_rule->'monthDay'), '') <> 'number' THEN TRUE
    ELSE extract(day FROM p_day)::int = CASE
      WHEN (p_rule->>'monthDay')::int = -1 THEN extract(day FROM (date_trunc('month', p_day) + interval '1 month - 1 day'))::int
      ELSE LEAST((p_rule->>'monthDay')::int, extract(day FROM (date_trunc('month', p_day) + interval '1 month - 1 day'))::int)
    END
  END
$$;

-- Days of the exceptions still in the rule of an event, with their kind (`called_off`: « annulée », else
-- « supprimée »): its own (a plain day, a day or a period « supprimée », a day « annulée »), then the days of its former
-- pauses, those past 5000 exceptions left out; from its first day, up to its end date, on days that may be days of it.
CREATE FUNCTION pg_temp.ordo_rule_days(p_rule JSONB, p_start DATE) RETURNS TABLE (day DATE, called_off BOOLEAN) LANGUAGE sql IMMUTABLE AS $$
  WITH entries AS (
    SELECT CASE WHEN jsonb_typeof(x) = 'string' THEN x #>> '{}' ELSE x->>'date' END AS first_day,
      CASE WHEN jsonb_typeof(x) = 'object' AND x->>'to' > x->>'date' THEN x->>'to' END AS last_day,
      jsonb_typeof(x) = 'object' AND x->>'kind' = 'CANCELLED' AS called_off
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rule->'exceptions') = 'array' THEN p_rule->'exceptions' ELSE '[]' END) x
    WHERE jsonb_typeof(x) = 'string' OR (jsonb_typeof(x) = 'object' AND x ? 'date' AND x->>'kind' IN ('NONE', 'CANCELLED'))
  ),
  -- Days written YYYY-MM-DD only (read before they are turned into dates).
  own AS (
    SELECT first_day::date AS first_day, COALESCE(last_day, first_day)::date AS last_day, called_off
    FROM entries
    WHERE first_day ~ '^\d{4}-\d{2}-\d{2}$' AND (last_day IS NULL OR last_day ~ '^\d{4}-\d{2}-\d{2}$')
  ),
  own_days AS (
    SELECT DISTINCT d.day::date AS day, o.called_off
    FROM own o, generate_series(o.first_day, LEAST(o.last_day, o.first_day + 36600), interval '1 day') AS d(day)
  ),
  pauses AS (
    SELECT (p->>'from')::date AS first_day, (p->>'to')::date AS last_day
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rule->'pauses') = 'array' THEN p_rule->'pauses' ELSE '[]' END) p
    WHERE p->>'from' ~ '^\d{4}-\d{2}-\d{2}$' AND p->>'to' ~ '^\d{4}-\d{2}-\d{2}$'
  ),
  paused AS (
    SELECT d.day::date AS day
    FROM pauses p, generate_series(p.first_day, LEAST(p.last_day, p.first_day + 36600), interval '1 day') AS d(day)
  ),
  -- The days of the pauses that may be days of the rule and are not already its own, numbered after its own days.
  paused_kept AS (
    SELECT day, row_number() OVER (ORDER BY day) + (SELECT count(*) FROM own WHERE NOT called_off) AS n
    FROM (SELECT DISTINCT day FROM paused) q
    WHERE pg_temp.ordo_may_occur(p_rule, day)
      AND (COALESCE(jsonb_typeof(p_rule->'until'), '') <> 'string' OR day <= (p_rule->>'until')::date)
      AND NOT EXISTS (SELECT 1 FROM own_days o WHERE o.day = q.day)
  )
  SELECT day, bool_and(called_off) AS called_off
  FROM (
    SELECT day, called_off FROM own_days
    UNION ALL
    SELECT day, FALSE FROM paused_kept WHERE n <= 5000
  ) a
  WHERE day >= p_start
    AND pg_temp.ordo_may_occur(p_rule, day)
    AND (COALESCE(jsonb_typeof(p_rule->'until'), '') <> 'string' OR day <= (p_rule->>'until')::date)
  GROUP BY day
$$;

-- Its days « supprimée »: a row `cancelled` each (one already there is marked so).
INSERT INTO "CalendarEventException" ("id", "eventId", "date", "cancelled", "workspaceId")
SELECT 'evx' || substr(md5(e."id" || to_char(d.day, 'YYYY-MM-DD')), 1, 22), e."id", d.day, TRUE, e."workspaceId"
FROM "CalendarEvent" e, pg_temp.ordo_rule_days(e."recurrence", e."startDate") d
WHERE jsonb_typeof(e."recurrence") = 'object' AND e."recurrence" ?| ARRAY['exceptions', 'pauses'] AND NOT d.called_off
ON CONFLICT ("eventId", "date") DO UPDATE SET "cancelled" = TRUE;

-- Its days « annulée »: a row `calledOff` each, with the fields of the series that day (one already there is marked so).
INSERT INTO "CalendarEventException" (
  "id", "eventId", "date", "calledOff", "label", "description", "location", "locationLat", "locationLon", "links", "allDay",
  "startDate", "startTime", "endDate", "endTime", "travelBefore", "travelAfter", "workspaceId"
)
SELECT 'evx' || substr(md5(e."id" || to_char(d.day, 'YYYY-MM-DD')), 1, 22), e."id", d.day, TRUE, e."label", e."description", e."location",
  e."locationLat", e."locationLon", e."links", e."allDay", d.day, e."startTime", d.day + (e."endDate" - e."startDate"), e."endTime",
  e."travelBefore", e."travelAfter", e."workspaceId"
FROM "CalendarEvent" e, pg_temp.ordo_rule_days(e."recurrence", e."startDate") d
WHERE jsonb_typeof(e."recurrence") = 'object' AND e."recurrence" ? 'exceptions' AND d.called_off
ON CONFLICT ("eventId", "date") DO UPDATE SET "calledOff" = TRUE;

-- The rule keeps its rhythm alone; its number of times is not changed.
UPDATE "CalendarEvent"
SET "recurrence" = "recurrence" - 'exceptions' - 'changed' - 'pauses' - 'deletedUncounted'
WHERE jsonb_typeof("recurrence") = 'object' AND "recurrence" ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted'];

DROP FUNCTION pg_temp.ordo_rule_days(JSONB, DATE);
DROP FUNCTION pg_temp.ordo_may_occur(JSONB, DATE);
