-- The exceptions of a créneau or an éphéméride take the common shape of the exceptions, kept with the schedule in its
-- column "exceptions", never in the rules of its cases: [{ date, to?, kind: NONE | MOVED, label, cases }] (a day, or a
-- period `date` → `to`; NONE: occurrences « supprimées », no slot those days; MOVED: occurrences « modifiées », the hours
-- of their own `cases` instead of the general ones).
--
-- Existing data changes here, for every row of "WorkSchedule" whose exceptions still have the former shape
-- ({ from, to, label, cases }) or whose cases (those of the schedule, or of one of its exceptions) have a rule still
-- holding something of an exception (`exceptions`, `changed`, `pauses`, `deletedUncounted`):
--   - a former period { from, to, label, cases } becomes { date: from, to, label, cases, kind }: MOVED with cases of its
--     own, NONE without (a period of one day is that day);
--   - the occurrences « supprimées » of the rules of its cases move to the exceptions of the schedule: a plain day or
--     { date, kind: NONE } becomes { date, kind: NONE, label: '', cases: [] }, a period { date, to, kind: NONE } or a
--     former pause { from, to } a period of them. Those of the general cases on a day an exception of the schedule
--     already covered are left out (its own cases held there: they changed nothing); those of the cases of an exception
--     are kept on the days of its period only. One per day (a period apart): an exception already of the schedule wins;
--   - the rules of the cases lose `exceptions`, `changed`, `pauses` and `deletedUncounted`.
-- Nothing else changes; a row with nothing of the former shape is left as it is, so running this twice does nothing
-- more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many schedules change, how many former periods are reshaped, how many exceptions
-- leave the rules of the cases.
--
--   SELECT count(*) AS schedules_changed, sum(w.periods) AS periods_reshaped, sum(w.rule_exceptions) AS rule_exceptions_moved,
--     count(*) FILTER (WHERE w.own + w.rule_exceptions > 5000) AS over_limit
--   FROM (
--     SELECT
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."exceptions") = 'array' THEN s."exceptions" ELSE '[]' END) e) AS own,
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."exceptions") = 'array' THEN s."exceptions" ELSE '[]' END) e
--        WHERE jsonb_typeof(e) = 'object' AND e ? 'from') AS periods,
--       (SELECT count(*) FROM (
--          SELECT c FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."cases") = 'array' THEN s."cases" ELSE '[]' END) c
--          UNION ALL
--          SELECT c FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."exceptions") = 'array' THEN s."exceptions" ELSE '[]' END) e,
--            jsonb_array_elements(CASE WHEN jsonb_typeof(e->'cases') = 'array' THEN e->'cases' ELSE '[]' END) c
--        ) cs, jsonb_array_elements(
--          CASE WHEN jsonb_typeof(cs.c->'rule'->'exceptions') = 'array' THEN cs.c->'rule'->'exceptions' ELSE '[]' END
--          || CASE WHEN jsonb_typeof(cs.c->'rule'->'pauses') = 'array' THEN cs.c->'rule'->'pauses' ELSE '[]' END) x
--        WHERE jsonb_typeof(x) = 'string' OR x->>'kind' = 'NONE' OR x ? 'from') AS rule_exceptions,
--       (SELECT count(*) FROM (
--          SELECT c FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."cases") = 'array' THEN s."cases" ELSE '[]' END) c
--          UNION ALL
--          SELECT c FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s."exceptions") = 'array' THEN s."exceptions" ELSE '[]' END) e,
--            jsonb_array_elements(CASE WHEN jsonb_typeof(e->'cases') = 'array' THEN e->'cases' ELSE '[]' END) c
--        ) cs WHERE jsonb_typeof(cs.c->'rule') = 'object' AND (cs.c->'rule') ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted']) AS rules
--     FROM "WorkSchedule" s
--   ) w
--   WHERE w.periods > 0 OR w.rules > 0;
--
-- `schedules_changed` also counts the schedules whose rules only hold an empty list of exceptions (the list is then
-- removed, nothing else changes). `over_limit`: schedules that would keep more than 5000 exceptions (an upper bound
-- too). `rule_exceptions_moved` is an upper bound: it counts the days « supprimée » of the
-- rules before those left out below (already covered by an exception of the schedule, twice the same day).
--
-- Limits: an occurrence « supprimée » in the rule of one case took that case away only; kept with the schedule, it
-- leaves no slot that day for any of its cases (the list of exceptions offered it for every case that day, so it was
-- so for those added there). An occurrence of several days « supprimée » by its first day left every one of its days
-- out; now that day only. An occurrence « annulée » or « modifiée » in the rule of a case (only an alarm had some) is
-- left out. A period « supprimée » of the rule of a general case (or a former pause of it) that overlaps an exception of
-- the schedule without starting in it is kept whole, its days in the exception included; one that starts in an
-- exception of the schedule is left out whole, its days after that exception included (they have their slots again). A former period without end,
-- or ending before it starts (never read before), is left out. A schedule may keep 5000 exceptions: one that would
-- have more (`over_limit` above) is migrated all the same, and refused on its next save until some are restored.
-- The days « supprimée » of a case saved with hours over several days (read as the days of its rule extended) cover
-- the first day of each occurrence only. A former pause of the schedule (a period without cases) now takes no place in
-- the number of times of a case either (« N fois » counts the occurrences that take place): a case limited to a number
-- of times whose occurrences fall wholly in it goes on as many occurrences later. Two exceptions of the schedule over
-- the very same days: the first one is kept, the other one (its reason, its hours) is left out. A former period with
-- cases that are all unreadable is read as a period « supprimée » (no slot), as it showed before. A slot moved alone
-- to another day from the calendar was kept as its day without slots and the other day with its own: that day is now
-- an occurrence « supprimée », which takes no place in a number of times (the series goes on one more time).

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

-- Whether some cases have a rule still holding something of an exception.
CREATE OR REPLACE FUNCTION pg_temp.ordo_cases_stale(p_cases JSONB) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(pg_temp.ordo_list(p_cases)) c
    WHERE jsonb_typeof(c->'rule') = 'object' AND (c->'rule') ?| ARRAY['exceptions', 'changed', 'pauses', 'deletedUncounted'])
$$;

-- Exceptions of a schedule in the common shape: its own (former periods reshaped), then the occurrences « supprimées »
-- of the rules of its cases, one per day (a period apart), in order of their day.
CREATE OR REPLACE FUNCTION pg_temp.ordo_schedule_exceptions(p_cases JSONB, p_exceptions JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  WITH own AS (
    SELECT CASE WHEN e ? 'from'
        THEN jsonb_build_object(
          'date', e->>'from', 'to', e->>'to',
          'kind', CASE WHEN jsonb_array_length(pg_temp.ordo_list(e->'cases')) > 0 THEN 'MOVED' ELSE 'NONE' END,
          'label', COALESCE(e->>'label', ''),
          'cases', pg_temp.ordo_case_rhythms(pg_temp.ordo_list(e->'cases')))
        ELSE jsonb_set(e, '{cases}', pg_temp.ordo_case_rhythms(pg_temp.ordo_list(e->'cases'))) END AS entry,
      e AS stored, n
    FROM jsonb_array_elements(pg_temp.ordo_list(p_exceptions)) WITH ORDINALITY AS t(e, n)
    -- A former period without end, or ending before it starts, was never read: left out.
    WHERE jsonb_typeof(e) = 'object' AND (NOT (e ? 'from') OR (e->>'to' IS NOT NULL AND e->>'to' >= e->>'from'))
  ),
  added AS (
    -- Of the general cases: not on a day an exception of the schedule covered (its own cases held there).
    SELECT s AS entry, 1 AS source, 0::bigint AS n
    FROM pg_temp.ordo_cases_skipped(p_cases) s
    WHERE NOT EXISTS (
      SELECT 1 FROM own o
      WHERE o.entry->>'date' <= s->>'date' AND s->>'date' <= COALESCE(NULLIF(o.entry->>'to', ''), o.entry->>'date'))
    UNION ALL
    -- Of the cases of an exception: on the days of its period (a period of them cut at its end).
    SELECT CASE WHEN s->>'to' > COALESCE(NULLIF(o.entry->>'to', ''), o.entry->>'date')
        THEN jsonb_set(s, '{to}', to_jsonb(COALESCE(NULLIF(o.entry->>'to', ''), o.entry->>'date')))
        ELSE s END, 2, o.n
    FROM own o, LATERAL pg_temp.ordo_cases_skipped(o.stored->'cases') s
    WHERE o.entry->>'date' <= s->>'date' AND s->>'date' <= COALESCE(NULLIF(o.entry->>'to', ''), o.entry->>'date')
  ),
  entries AS (
    SELECT entry, 0 AS source, n FROM own
    UNION ALL
    SELECT jsonb_build_object('label', '', 'cases', '[]'::jsonb) || jsonb_strip_nulls(entry), source, n FROM added
  ),
  -- A period of one day (or less) is that day.
  normalized AS (
    SELECT CASE WHEN entry->>'to' > entry->>'date' THEN entry ELSE entry - 'to' END AS entry, source, n
    FROM entries
    WHERE entry->>'date' IS NOT NULL
  ),
  kept AS (
    SELECT DISTINCT ON ((entry->>'date') || '/' || COALESCE(entry->>'to', '')) entry
    FROM normalized
    ORDER BY (entry->>'date') || '/' || COALESCE(entry->>'to', ''), source, n
  )
  SELECT COALESCE(jsonb_agg(entry ORDER BY entry->>'date', COALESCE(entry->>'to', entry->>'date')), '[]'::jsonb) FROM kept
$$;

UPDATE "WorkSchedule" w
SET "exceptions" = pg_temp.ordo_schedule_exceptions(w."cases", w."exceptions"), "cases" = pg_temp.ordo_case_rhythms(w."cases")
WHERE pg_temp.ordo_cases_stale(w."cases")
  OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(pg_temp.ordo_list(w."exceptions")) e
    WHERE jsonb_typeof(e) = 'object' AND (e ? 'from' OR pg_temp.ordo_cases_stale(e->'cases')));

DROP FUNCTION pg_temp.ordo_schedule_exceptions(JSONB, JSONB);
DROP FUNCTION pg_temp.ordo_cases_stale(JSONB);
DROP FUNCTION pg_temp.ordo_case_rhythms(JSONB);
DROP FUNCTION pg_temp.ordo_cases_skipped(JSONB);
DROP FUNCTION pg_temp.ordo_rule_skipped(JSONB);
DROP FUNCTION pg_temp.ordo_list(JSONB);
