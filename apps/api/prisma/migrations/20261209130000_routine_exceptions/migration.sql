-- The exceptions of a routine (occurrences removed, cancelled, changed or moved) are in `exceptions`, the name of the
-- exceptions of the other repeated items; a sub-routine inheriting its parent's lists `EXCEPTIONS` in its
-- "inheritedFields". The rows keep their values: a rename of the column (no index nor constraint on it), and the value
-- of the array replaced in place, its order kept. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (routines, those with exceptions, those inheriting their parent's):
--   SELECT COUNT(*) AS routines,
--     COUNT(*) FILTER (WHERE "moves" <> '[]'::jsonb) AS with_exceptions,
--     COUNT(*) FILTER (WHERE 'MOVES' = ANY ("inheritedFields")) AS inheriting_exceptions
--   FROM "Routine";
-- After the migration, the same counts on the new names:
--   SELECT COUNT(*) AS routines,
--     COUNT(*) FILTER (WHERE "exceptions" <> '[]'::jsonb) AS with_exceptions,
--     COUNT(*) FILTER (WHERE 'EXCEPTIONS' = ANY ("inheritedFields")) AS inheriting_exceptions
--   FROM "Routine";
-- and none left with the former value:
--   SELECT COUNT(*) FROM "Routine" WHERE 'MOVES' = ANY ("inheritedFields");

BEGIN;

ALTER TABLE "Routine" RENAME COLUMN "moves" TO "exceptions";

UPDATE "Routine"
SET "inheritedFields" = array_replace("inheritedFields", 'MOVES', 'EXCEPTIONS')
WHERE 'MOVES' = ANY ("inheritedFields");

COMMIT;
