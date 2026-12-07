-- One checklist per task and per one-off event (as per occurrence already), a time linked once to an occurrence of an
-- event. Checked on the production database before: no duplicate. The checklist of a one-off event is on its single
-- occurrence, without a day (as its comments): those saved with a day lose it, several of one event merged first (the
-- items of the later ones go to the oldest).
--
-- Read-only check, to run first (each count must be 0):
--   SELECT count(*) FROM (SELECT "taskId" FROM "Checklist" WHERE "taskId" IS NOT NULL GROUP BY "taskId" HAVING count(*) > 1) d;
--   SELECT count(*) FROM (SELECT c."eventId" FROM "Checklist" c JOIN "CalendarEvent" e ON e.id = c."eventId" WHERE (e.recurrence IS NULL OR e.recurrence::text = 'null') GROUP BY c."eventId" HAVING count(*) > 1) d;
--   (not 0: those lists are merged by this migration, the items of the later ones into the oldest)
--   SELECT count(*) FROM (SELECT 1 FROM "TimeEntryEvent" GROUP BY "timeEntryId", "eventId", "occurrenceDate" HAVING count(*) > 1) d;
-- Checklists of a one-off event: the later ones merged into the oldest, then without a day.
UPDATE "ChecklistItem" i SET "listId" = k.keep, "position" = i."position" + 10000
  FROM (
    SELECT c.id, first_value(c.id) OVER (PARTITION BY c."eventId" ORDER BY c."createdAt", c.id) AS keep
    FROM "Checklist" c JOIN "CalendarEvent" e ON e.id = c."eventId"
    WHERE (e.recurrence IS NULL OR e.recurrence::text = 'null')
  ) k
  WHERE i."listId" = k.id AND k.id <> k.keep;
DELETE FROM "Checklist" c
  USING (
    SELECT c2.id, first_value(c2.id) OVER (PARTITION BY c2."eventId" ORDER BY c2."createdAt", c2.id) AS keep
    FROM "Checklist" c2 JOIN "CalendarEvent" e ON e.id = c2."eventId"
    WHERE (e.recurrence IS NULL OR e.recurrence::text = 'null')
  ) k
  WHERE c.id = k.id AND k.id <> k.keep;
UPDATE "Checklist" c SET "occurrenceDate" = NULL
  FROM "CalendarEvent" e
  WHERE e.id = c."eventId" AND (e.recurrence IS NULL OR e.recurrence::text = 'null') AND c."occurrenceDate" IS NOT NULL;
DROP INDEX IF EXISTS "Checklist_taskId_idx";
CREATE UNIQUE INDEX "Checklist_taskId_key" ON "Checklist"("taskId");
CREATE UNIQUE INDEX "Checklist_eventId_single_key" ON "Checklist"("eventId") WHERE "occurrenceDate" IS NULL;
CREATE UNIQUE INDEX "TimeEntryEvent_timeEntryId_eventId_occurrenceDate_key" ON "TimeEntryEvent"("timeEntryId", "eventId", "occurrenceDate");
CREATE UNIQUE INDEX "TimeEntryEvent_one_off_key" ON "TimeEntryEvent"("timeEntryId", "eventId") WHERE "occurrenceDate" IS NULL;
