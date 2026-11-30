-- The exceptions of a routine (its column "moves") take the common shape of the exceptions: one per day of its rule,
-- { date, to?, kind, startDate?, times, apart?, merged?, mergedRows?, previous? }: an occurrence « supprimée »
-- (`NONE`, a period of them with `to`), « annulée » (`CANCELLED`) or « modifiée » (`MOVED`: its new day `startDate`,
-- its times of the day changed `times`). The rules of a routine and of its cases hold their rhythm alone (frequency,
-- days, end): its occurrences « supprimées » are with its other exceptions, in "moves", for every case that falls there.
--
-- Existing data changes here, for every row of "Routine" whose "moves" still has an exception in its former shape, or
-- whose rule, or the rule of one of its cases, still holds something of an exception (a non-empty `exceptions`,
-- `changed` or `pauses`, a `deletedUncounted`):
--   - an exception in its former shape { from, to, times, apart?, merged?, mergedRows?, previous? } becomes
--     { date: from, kind, startDate?, times, apart?, merged?, mergedRows?, previous? }: `to` null is `CANCELLED`
--     (« annulée »), `to` its own day is `MOVED` with other times only, another day `MOVED` with `startDate: to`
--     (moved, kept apart, merged: `apart`, `merged` and `mergedRows` as they were); its `previous` { to, times, apart? }
--     becomes { kind: CANCELLED } when `to` was null (cancelled, then merged), else { kind: MOVED, startDate?, times,
--     apart? } (`startDate` when `to` was another day). Every field is kept; an exception already in the common shape
--     is left as it is;
--   - the occurrences « supprimées » of its rule and of the rules of its cases (a plain day, { date, kind: NONE }, a
--     period { date, to, kind: NONE }, a former pause { from, to }: a period of them) go to "moves" as { date, to?,
--     kind: NONE }, one per day (a period apart; a period of one day is that day). An occurrence « annulée » or
--     « modifiée » held by a rule ({ date, kind: CANCELLED | MOVED, … }, or a former change { date, cancelled?,
--     startDate?, time? }: none was ever written for a routine) goes there too, unless "moves" already has an
--     exception that day;
--   - its rule and the rules of its cases lose `exceptions`, `changed`, `pauses` and `deletedUncounted`.
-- Its number of times (`count`) is not changed: « N fois » are N occurrences that take place, those « supprimées » and
-- « annulées » take none of them; a series « N fois » with an occurrence « annulée » goes on after its former last
-- occurrence, by as many occurrences. Neither the moments (their ranges, « Durée » and days), nor the ticks, nor any
-- other column change. A routine without any exception (an empty "moves", rules holding no exception) is left as it
-- is, so is a routine already converted: running this twice does nothing more the second time. PostgreSQL 9.6
-- compatible.
--
-- Read-only check, to run first: how many routines change, how many exceptions of "moves" take the new shape, how
-- many occurrences « supprimées » leave the rules (days, periods, former pauses), how many occurrences « annulées » or
-- « modifiées » the rules held (none expected) and how many of them are left out because "moves" has that day, how
-- many series « N fois » have an occurrence « annulée » (they go on), and how many routines would keep more than 500
-- occurrences « annulées » or « modifiées ».
--
--   SELECT count(*) AS routines_changed, COALESCE(sum(t.former_moves), 0) AS moves_reshaped, COALESCE(sum(t.rule_deleted), 0) AS deleted_moved,
--     COALESCE(sum(t.rule_changes), 0) AS rule_changes, COALESCE(sum(t.rule_changes_left_out), 0) AS rule_changes_left_out,
--     count(*) FILTER (WHERE t.counted_cancelled) AS series_going_on, count(*) FILTER (WHERE t.changes > 500) AS over_limit,
--     count(*) FILTER (WHERE t.paused) AS paused_rules
--   FROM (
--     SELECT
--       EXISTS (SELECT 1 FROM jsonb_array_elements(jsonb_build_array(r."recurrence") || CASE WHEN jsonb_typeof(r."cases") = 'array'
--            THEN (SELECT COALESCE(jsonb_agg(c->'recurrence'), '[]') FROM jsonb_array_elements(r."cases") c) ELSE '[]' END) q
--          WHERE jsonb_typeof(q->'pauses') = 'array' AND jsonb_array_length(q->'pauses') > 0) AS paused,
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."moves") = 'array' THEN r."moves" ELSE '[]' END) m WHERE jsonb_typeof(m) = 'object' AND m ? 'from') AS former_moves,
--       (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."moves") = 'array' THEN r."moves" ELSE '[]' END) m
--          WHERE jsonb_typeof(m) = 'object' AND COALESCE(m->>'kind', '') <> 'NONE') AS changes,
--       (SELECT count(*) FROM jsonb_array_elements(jsonb_build_array(r."recurrence") || CASE WHEN jsonb_typeof(r."cases") = 'array'
--            THEN (SELECT COALESCE(jsonb_agg(c->'recurrence'), '[]') FROM jsonb_array_elements(r."cases") c) ELSE '[]' END) q,
--          jsonb_array_elements(CASE WHEN jsonb_typeof(q->'exceptions') = 'array' THEN q->'exceptions' ELSE '[]' END
--            || CASE WHEN jsonb_typeof(q->'pauses') = 'array' THEN q->'pauses' ELSE '[]' END) x
--        WHERE jsonb_typeof(x) = 'string' OR x->>'kind' = 'NONE' OR x ? 'from') AS rule_deleted,
--       (SELECT count(*) FROM jsonb_array_elements(jsonb_build_array(r."recurrence") || CASE WHEN jsonb_typeof(r."cases") = 'array'
--            THEN (SELECT COALESCE(jsonb_agg(c->'recurrence'), '[]') FROM jsonb_array_elements(r."cases") c) ELSE '[]' END) q,
--          jsonb_array_elements(CASE WHEN jsonb_typeof(q->'exceptions') = 'array' THEN q->'exceptions' ELSE '[]' END
--            || CASE WHEN jsonb_typeof(q->'changed') = 'array' THEN q->'changed' ELSE '[]' END) x
--        WHERE jsonb_typeof(x) = 'object' AND COALESCE(x->>'kind', 'CHANGED') <> 'NONE' AND NOT x ? 'from') AS rule_changes,
--       (SELECT count(*) FROM jsonb_array_elements(jsonb_build_array(r."recurrence") || CASE WHEN jsonb_typeof(r."cases") = 'array'
--            THEN (SELECT COALESCE(jsonb_agg(c->'recurrence'), '[]') FROM jsonb_array_elements(r."cases") c) ELSE '[]' END) q,
--          jsonb_array_elements(CASE WHEN jsonb_typeof(q->'exceptions') = 'array' THEN q->'exceptions' ELSE '[]' END
--            || CASE WHEN jsonb_typeof(q->'changed') = 'array' THEN q->'changed' ELSE '[]' END) x
--        WHERE jsonb_typeof(x) = 'object' AND COALESCE(x->>'kind', 'CHANGED') <> 'NONE' AND NOT x ? 'from'
--          AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."moves") = 'array' THEN r."moves" ELSE '[]' END) m
--                      WHERE COALESCE(m->>'from', m->>'date') = x->>'date')) AS rule_changes_left_out,
--       (jsonb_typeof(r."recurrence"->'count') = 'number' OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."cases") = 'array' THEN r."cases" ELSE '[]' END) c
--          WHERE jsonb_typeof(c->'recurrence'->'count') = 'number'))
--        AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."moves") = 'array' THEN r."moves" ELSE '[]' END) m
--          WHERE (m ? 'from' AND jsonb_typeof(m->'to') IS DISTINCT FROM 'string') OR m->>'kind' = 'CANCELLED') AS counted_cancelled
--     FROM "Routine" r
--     WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r."moves") = 'array' THEN r."moves" ELSE '[]' END) m WHERE jsonb_typeof(m) = 'object' AND m ? 'from')
--       OR EXISTS (SELECT 1 FROM jsonb_array_elements(jsonb_build_array(r."recurrence") || CASE WHEN jsonb_typeof(r."cases") = 'array'
--            THEN (SELECT COALESCE(jsonb_agg(c->'recurrence'), '[]') FROM jsonb_array_elements(r."cases") c) ELSE '[]' END) q
--          WHERE jsonb_typeof(q) = 'object' AND (q ? 'deletedUncounted'
--            OR (jsonb_typeof(q->'exceptions') = 'array' AND jsonb_array_length(q->'exceptions') > 0)
--            OR (jsonb_typeof(q->'changed') = 'array' AND jsonb_array_length(q->'changed') > 0)
--            OR (jsonb_typeof(q->'pauses') = 'array' AND jsonb_array_length(q->'pauses') > 0)))
--   ) t;
--
-- Read-only check of the sub-routines whose occurrences « supprimées » change with their inheritance (they followed
-- the repetition, they now follow the exceptions, `MOVES`): `heirs_parent_deleted_unseen`, sub-routines taking their
-- repetition or cases from their parent but having exceptions of their own, whose parent's rule holds occurrences
-- « supprimées » (they no longer see them); `heirs_own_deleted_unread`, sub-routines with a repetition of their own
-- holding occurrences « supprimées » but taking the exceptions of their parent (theirs are moved to their own "moves",
-- not read while they inherit them, and those of their parent hold for them); `heirs_former_deleted_read`,
-- sub-routines taking their repetition or cases from their parent, with exceptions of their own, whose own stored rule
-- (a former value, not read while inherited) holds occurrences « supprimées »: those days, moved to their own "moves",
-- are now read (their occurrences disappear).
--
--   SELECT
--     count(*) FILTER (WHERE (c."inheritedFields" && ARRAY['RECURRENCE', 'CASES']) AND NOT 'MOVES' = ANY (c."inheritedFields") AND t.parent_deleted) AS heirs_parent_deleted_unseen,
--     count(*) FILTER (WHERE 'MOVES' = ANY (c."inheritedFields") AND NOT (c."inheritedFields" && ARRAY['RECURRENCE', 'CASES']) AND t.own_deleted) AS heirs_own_deleted_unread,
--     count(*) FILTER (WHERE (c."inheritedFields" && ARRAY['RECURRENCE', 'CASES']) AND NOT 'MOVES' = ANY (c."inheritedFields") AND t.own_deleted) AS heirs_former_deleted_read
--   FROM "Routine" c
--   JOIN "Routine" p ON p."id" = c."parentId",
--   LATERAL (SELECT
--     EXISTS (SELECT 1 FROM jsonb_array_elements(jsonb_build_array(p."recurrence") || CASE WHEN jsonb_typeof(p."cases") = 'array'
--         THEN (SELECT COALESCE(jsonb_agg(x->'recurrence'), '[]') FROM jsonb_array_elements(p."cases") x) ELSE '[]' END) q
--       WHERE (jsonb_typeof(q->'exceptions') = 'array' AND jsonb_array_length(q->'exceptions') > 0)
--          OR (jsonb_typeof(q->'pauses') = 'array' AND jsonb_array_length(q->'pauses') > 0)) AS parent_deleted,
--     EXISTS (SELECT 1 FROM jsonb_array_elements(jsonb_build_array(c."recurrence") || CASE WHEN jsonb_typeof(c."cases") = 'array'
--         THEN (SELECT COALESCE(jsonb_agg(x->'recurrence'), '[]') FROM jsonb_array_elements(c."cases") x) ELSE '[]' END) q
--       WHERE (jsonb_typeof(q->'exceptions') = 'array' AND jsonb_array_length(q->'exceptions') > 0)
--          OR (jsonb_typeof(q->'pauses') = 'array' AND jsonb_array_length(q->'pauses') > 0)) AS own_deleted
--   ) t;
--
-- A sub-routine of a sub-routine is counted against its direct parent only.
--
-- Expected on a workspace that has not used the exceptions yet: 0 everywhere. `series_going_on` counts the series
-- « N fois » with an occurrence « annulée »: they now show as many occurrences more after their former last one
-- (« tous les lundis, 5 fois » from Monday 2 November 2026, the 9th « annulée »: it went up to the 30th, it now goes
-- up to Monday 7 December); no occurrence shown before disappears.
--
-- Limits: an occurrence « supprimée » of the rule of one case took that case away only; next to the cases, the day
-- « supprimé » now holds for every case that falls that day (the list of exceptions offered it for every case that
-- day, so it was so for those added there). A former pause becomes a period « supprimée » (every day of it that is a
-- day of the rule, as it was read; past 5000 exceptions, its last days were read as occurring: no longer left out); a
-- day of it that has an exception of its own in "moves" (« annulée », « modifiée ») follows that exception, as every
-- day of a period does: that occurrence, taken away by the pause before, is shown again, struck through or moved
-- (`paused_rules` above counts the rules that had pauses). An exception of "moves" whose day is also a plain day
-- « supprimée » of a rule keeps its entry next to it (as before, the day being no day of the rule, the exception is
-- ignored and kept as it is). The occurrences « supprimées » follow the inheritance of the exceptions (`MOVES`), no
-- longer that of the repetition: a sub-routine taking its repetition from its parent but with exceptions of its own no
-- longer sees those of its parent, and one with a repetition of its own taking its parent's exceptions sees those of
-- its parent instead of its own (kept in its "moves"); the occurrences « supprimées » of the own stored rule of a
-- sub-routine taking its repetition (a former value) go to its own "moves" and are read when its exceptions are its
-- own. The second read-only check above counts them. A routine may keep 500 occurrences
-- « annulées » or « modifiées » and 5000 exceptions in all: those with more (`over_limit` above) are migrated all the
-- same, and any save of them is refused until some are restored.

CREATE OR REPLACE FUNCTION pg_temp.ordo_list(p JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END
$$;

-- An object with a field more, when its value is neither absent nor null.
CREATE OR REPLACE FUNCTION pg_temp.ordo_put(p_object JSONB, p_key TEXT, p_value JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN p_object ELSE p_object || jsonb_build_object(p_key, p_value) END
$$;

-- What a cancel or a merge kept, { to, times, apart? }, in the common shape, for an exception of the day `p_from`.
CREATE OR REPLACE FUNCTION pg_temp.ordo_previous(p_previous JSONB, p_from TEXT) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_previous IS NULL OR jsonb_typeof(p_previous) <> 'object' OR p_previous ? 'kind' THEN p_previous
    WHEN jsonb_typeof(p_previous->'to') IS DISTINCT FROM 'string' THEN jsonb_build_object('kind', 'CANCELLED', 'times', 'null'::jsonb)
    ELSE pg_temp.ordo_put(
      pg_temp.ordo_put(
        jsonb_build_object('kind', 'MOVED', 'times', COALESCE(p_previous->'times', 'null'::jsonb)),
        'startDate', CASE WHEN p_previous->>'to' <> p_from THEN p_previous->'to' END),
      'apart', p_previous->'apart')
  END
$$;

-- An exception of "moves" in the common shape (one in its former shape { from, to, times, … } converted, every field
-- kept; any other left as it is).
CREATE OR REPLACE FUNCTION pg_temp.ordo_routine_exception(e JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(e) <> 'object' OR NOT e ? 'from' THEN e
    ELSE
      pg_temp.ordo_put(pg_temp.ordo_put(pg_temp.ordo_put(pg_temp.ordo_put(pg_temp.ordo_put(
        jsonb_build_object(
          'date', e->'from',
          'kind', CASE WHEN jsonb_typeof(e->'to') = 'string' THEN 'MOVED' ELSE 'CANCELLED' END,
          'times', COALESCE(e->'times', 'null'::jsonb)),
        'startDate', CASE WHEN jsonb_typeof(e->'to') = 'string' AND e->>'to' <> e->>'from' THEN e->'to' END),
        'apart', e->'apart'),
        'merged', e->'merged'),
        'mergedRows', e->'mergedRows'),
        'previous', pg_temp.ordo_previous(e->'previous', e->>'from'))
  END
$$;

-- Rules of a routine: its own, and those of its cases.
CREATE OR REPLACE FUNCTION pg_temp.ordo_rules(p_recurrence JSONB, p_cases JSONB) RETURNS SETOF JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT p_recurrence WHERE jsonb_typeof(p_recurrence) = 'object'
  UNION ALL
  SELECT c->'recurrence' FROM jsonb_array_elements(pg_temp.ordo_list(p_cases)) c WHERE jsonb_typeof(c->'recurrence') = 'object'
$$;

-- Occurrences « supprimées » a rule holds: its plain days, its exceptions NONE, its former pauses (periods of them).
CREATE OR REPLACE FUNCTION pg_temp.ordo_rule_deleted(p_rule JSONB) RETURNS SETOF JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(e) = 'string' THEN jsonb_build_object('date', e, 'kind', 'NONE')
              ELSE pg_temp.ordo_put(jsonb_build_object('date', e->'date', 'kind', 'NONE'), 'to', e->'to') END
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'exceptions')) e
  WHERE jsonb_typeof(e) = 'string' OR (jsonb_typeof(e) = 'object' AND e->>'kind' = 'NONE' AND jsonb_typeof(e->'date') = 'string')
  UNION ALL
  SELECT jsonb_build_object('date', p->'from', 'to', p->'to', 'kind', 'NONE')
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'pauses')) p
  WHERE jsonb_typeof(p) = 'object' AND jsonb_typeof(p->'from') = 'string' AND jsonb_typeof(p->'to') = 'string'
$$;

-- Occurrences « annulées » or « modifiées » a rule holds (none was ever written for a routine): its exceptions of
-- those kinds, its former changes { date, cancelled?, startDate?, time? }.
CREATE OR REPLACE FUNCTION pg_temp.ordo_rule_changes(p_rule JSONB) RETURNS SETOF JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT (e - 'to') || jsonb_build_object('times', 'null'::jsonb)
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'exceptions')) e
  WHERE jsonb_typeof(e) = 'object' AND e->>'kind' IN ('CANCELLED', 'MOVED') AND jsonb_typeof(e->'date') = 'string'
  UNION ALL
  SELECT pg_temp.ordo_put(pg_temp.ordo_put(
      jsonb_build_object('date', c->'date', 'kind', CASE WHEN c->>'cancelled' = 'true' THEN 'CANCELLED' ELSE 'MOVED' END, 'times', 'null'::jsonb),
      'startDate', c->'startDate'),
    'time', c->'time')
  FROM jsonb_array_elements(pg_temp.ordo_list(p_rule->'changed')) c
  WHERE jsonb_typeof(c) = 'object' AND jsonb_typeof(c->'date') = 'string'
$$;

-- A rule of its rhythm alone.
CREATE OR REPLACE FUNCTION pg_temp.ordo_rhythm(p_rule JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p_rule) = 'object' THEN p_rule - 'exceptions' - 'changed' - 'pauses' - 'deletedUncounted' ELSE p_rule END
$$;

-- Cases with rules of their rhythm alone.
CREATE OR REPLACE FUNCTION pg_temp.ordo_case_rhythms(p_cases JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p_cases) <> 'array' THEN p_cases ELSE (
    SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(c->'recurrence') = 'object' THEN jsonb_set(c, '{recurrence}', pg_temp.ordo_rhythm(c->'recurrence')) ELSE c END ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(p_cases) WITH ORDINALITY AS t(c, n)) END
$$;

-- Exceptions of a routine in the common shape: those of "moves" (converted), then the occurrences « supprimées » of
-- its rules (one per day, a period apart; a period of one day is that day; none already there), then the occurrences
-- « annulées » or « modifiées » its rules held (unless "moves" has that day), in order of their day.
CREATE OR REPLACE FUNCTION pg_temp.ordo_routine_exceptions(p_moves JSONB, p_recurrence JSONB, p_cases JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  WITH own AS (
    SELECT pg_temp.ordo_routine_exception(m) AS entry, n FROM jsonb_array_elements(pg_temp.ordo_list(p_moves)) WITH ORDINALITY AS t(m, n)
  ),
  deleted AS (
    SELECT DISTINCT ON (key) entry FROM (
      SELECT CASE WHEN d->>'to' > d->>'date' THEN d ELSE d - 'to' END AS entry,
             (d->>'date') || '/' || CASE WHEN d->>'to' > d->>'date' THEN d->>'to' ELSE '' END AS key
      FROM pg_temp.ordo_rules(p_recurrence, p_cases) q, LATERAL pg_temp.ordo_rule_deleted(q) d
    ) s
    WHERE NOT EXISTS (SELECT 1 FROM own o WHERE o.entry->>'kind' = 'NONE' AND (o.entry->>'date') || '/' || COALESCE(o.entry->>'to', '') = s.key)
    ORDER BY key
  ),
  changes AS (
    SELECT DISTINCT ON (entry->>'date') entry FROM (
      SELECT c AS entry FROM pg_temp.ordo_rules(p_recurrence, p_cases) q, LATERAL pg_temp.ordo_rule_changes(q) c
    ) s
    WHERE NOT EXISTS (SELECT 1 FROM own o WHERE o.entry->>'date' = s.entry->>'date')
    ORDER BY entry->>'date'
  ),
  every AS (
    SELECT entry, 0 AS part, n FROM own
    UNION ALL SELECT entry, 1, 0 FROM deleted
    UNION ALL SELECT entry, 2, 0 FROM changes
  )
  SELECT COALESCE(jsonb_agg(entry ORDER BY entry->>'date', part, n), '[]'::jsonb) FROM every
$$;

-- Whether a routine still has something to convert: an exception of "moves" in its former shape, or a rule holding
-- something of an exception.
CREATE OR REPLACE FUNCTION pg_temp.ordo_to_convert(p_moves JSONB, p_recurrence JSONB, p_cases JSONB) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ordo_list(p_moves)) m WHERE jsonb_typeof(m) = 'object' AND m ? 'from')
    OR EXISTS (SELECT 1 FROM pg_temp.ordo_rules(p_recurrence, p_cases) q
               WHERE q ? 'deletedUncounted'
                  OR jsonb_array_length(pg_temp.ordo_list(q->'exceptions')) > 0
                  OR jsonb_array_length(pg_temp.ordo_list(q->'changed')) > 0
                  OR jsonb_array_length(pg_temp.ordo_list(q->'pauses')) > 0)
$$;

UPDATE "Routine" r
SET "moves" = pg_temp.ordo_routine_exceptions(r."moves", r."recurrence", r."cases"),
    "recurrence" = pg_temp.ordo_rhythm(r."recurrence"),
    "cases" = pg_temp.ordo_case_rhythms(r."cases")
WHERE pg_temp.ordo_to_convert(r."moves", r."recurrence", r."cases");

DROP FUNCTION pg_temp.ordo_to_convert(JSONB, JSONB, JSONB);
DROP FUNCTION pg_temp.ordo_routine_exceptions(JSONB, JSONB, JSONB);
DROP FUNCTION pg_temp.ordo_case_rhythms(JSONB);
DROP FUNCTION pg_temp.ordo_rhythm(JSONB);
DROP FUNCTION pg_temp.ordo_rule_changes(JSONB);
DROP FUNCTION pg_temp.ordo_rule_deleted(JSONB);
DROP FUNCTION pg_temp.ordo_rules(JSONB, JSONB);
DROP FUNCTION pg_temp.ordo_routine_exception(JSONB);
DROP FUNCTION pg_temp.ordo_previous(JSONB, TEXT);
DROP FUNCTION pg_temp.ordo_put(JSONB, TEXT, JSONB);
DROP FUNCTION pg_temp.ordo_list(JSONB);
