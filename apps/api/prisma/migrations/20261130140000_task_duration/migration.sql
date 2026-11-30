-- « Durée » of a task: the time doing it takes, in minutes (1 minute to 24 hours, checked by the API), none by
-- default. A new column "duration" of "Task", NULL for every existing task: no data changes. The « Durée » of a moment
-- of a routine lives in its JSON ("moments", "cases"), with no migration: moments saved before have none.
-- Added only when missing, so running this twice does nothing more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many tasks get the column (all of them, with no « Durée »), and whether it
-- already exists.
--
--   SELECT (SELECT count(*) FROM "Task") AS tasks,
--     EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'Task' AND column_name = 'duration') AS column_exists;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'Task' AND column_name = 'duration'
  ) THEN
    ALTER TABLE "Task" ADD COLUMN "duration" INTEGER;
  END IF;
END
$$;
