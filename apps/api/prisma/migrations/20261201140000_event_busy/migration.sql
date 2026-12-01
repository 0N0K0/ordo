-- An event says whether it keeps its contributors busy (« Occupé(e) »): one not busy (a delivery to wait for at home)
-- blocks no task or routine, and reminders do not wait for its end. It holds for the whole series.
--
-- Existing data changes here: every event already there gets « Occupé(e) » (true), as events behaved until now.
-- Nothing else changes. The column is added only when missing: running this twice does nothing more the second time.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many events there are (all of them become « Occupé(e) »), and whether the column
-- already exists (0: it will be added).
--
--   SELECT
--     (SELECT count(*) FROM "CalendarEvent") AS events,
--     (SELECT count(*) FROM information_schema.columns WHERE table_name = 'CalendarEvent' AND column_name = 'busy') AS busy_column;

ALTER TABLE "CalendarEvent" ADD COLUMN IF NOT EXISTS "busy" BOOLEAN NOT NULL DEFAULT true;
