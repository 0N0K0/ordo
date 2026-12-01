-- A weekly event on several weekdays may have other hours on some of them (« Horaires »): a course on Monday from
-- 18:00 to 19:00 and on Thursday from 19:00 to 20:30, in a single series. Its start and end times stay its first
-- hours (those of the days no other line chooses); the other lines are a list of { weekdays, startTime, endTime }.
--
-- No existing data changes here: the column starts empty (NULL) on every event, which keeps its hours every day, as
-- events behaved until now. The column is added only when missing: running this twice does nothing more the second
-- time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many events there are (none changes), and whether the column already exists
-- (0: it will be added).
--
--   SELECT
--     (SELECT count(*) FROM "CalendarEvent") AS events,
--     (SELECT count(*) FROM information_schema.columns WHERE table_name = 'CalendarEvent' AND column_name = 'weekdayHours') AS weekday_hours_column;

ALTER TABLE "CalendarEvent" ADD COLUMN IF NOT EXISTS "weekdayHours" JSONB;
