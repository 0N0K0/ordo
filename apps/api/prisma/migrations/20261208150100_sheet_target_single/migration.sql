-- The target of a sheet link and of a checklist held by the database: exactly one of a routine, an event and a task.
-- The API only writes one; deleting the target deletes the row (cascade), so none is ever left without one. No data
-- changes: a row breaking it makes this migration fail, to be fixed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (each count must be 0):
--   SELECT (SELECT count(*) FROM "SheetLink" WHERE num_nonnulls("routineId", "eventId", "taskId") <> 1) AS sheet_links,
--          (SELECT count(*) FROM "Checklist" WHERE num_nonnulls("routineId", "eventId", "taskId") <> 1) AS checklists;

ALTER TABLE "SheetLink" ADD CONSTRAINT "SheetLink_one_target_check" CHECK (num_nonnulls("routineId", "eventId", "taskId") = 1);
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_one_target_check" CHECK (num_nonnulls("routineId", "eventId", "taskId") = 1);
