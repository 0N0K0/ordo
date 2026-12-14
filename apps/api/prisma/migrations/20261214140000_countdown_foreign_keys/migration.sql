-- A countdown points to the item it was launched for (a task, a routine, an event, a list) by a foreign key, one item
-- at most. Deleting the item empties the link: the countdown goes on, with its name and the link of its ring.
--
-- Read-only check before running it (rows whose link is emptied, rows that point to several items):
--   SELECT (SELECT count(*) FROM "Countdown" c WHERE c."taskId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Task" t WHERE t."id" = c."taskId"))
--        + (SELECT count(*) FROM "Countdown" c WHERE c."routineId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Routine" r WHERE r."id" = c."routineId"))
--        + (SELECT count(*) FROM "Countdown" c WHERE c."eventId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CalendarEvent" e WHERE e."id" = c."eventId"))
--        + (SELECT count(*) FROM "Countdown" c WHERE c."listId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "List" l WHERE l."id" = c."listId")) AS emptied,
--          (SELECT count(*) FROM "Countdown" WHERE num_nonnulls("taskId", "routineId", "eventId", "listId") > 1) AS several;

BEGIN;

-- A link to an item deleted since the countdown started is emptied, as deleting the item now does.
UPDATE "Countdown" c SET "taskId" = NULL WHERE c."taskId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Task" t WHERE t."id" = c."taskId");
UPDATE "Countdown" c SET "routineId" = NULL WHERE c."routineId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Routine" r WHERE r."id" = c."routineId");
UPDATE "Countdown" c SET "eventId" = NULL WHERE c."eventId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CalendarEvent" e WHERE e."id" = c."eventId");
UPDATE "Countdown" c SET "listId" = NULL WHERE c."listId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "List" l WHERE l."id" = c."listId");

-- A countdown pointing to several items keeps the one the app shows it under: the task, else the list, else the routine,
-- else the event.
UPDATE "Countdown" SET "listId" = NULL, "routineId" = NULL, "eventId" = NULL WHERE "taskId" IS NOT NULL AND num_nonnulls("listId", "routineId", "eventId") > 0;
UPDATE "Countdown" SET "routineId" = NULL, "eventId" = NULL WHERE "listId" IS NOT NULL AND num_nonnulls("routineId", "eventId") > 0;
UPDATE "Countdown" SET "eventId" = NULL WHERE "routineId" IS NOT NULL AND "eventId" IS NOT NULL;

ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_one_target_check" CHECK (num_nonnulls("taskId", "routineId", "eventId", "listId") <= 1);

-- CreateIndex
CREATE INDEX "Countdown_taskId_idx" ON "Countdown"("taskId");
-- CreateIndex
CREATE INDEX "Countdown_routineId_idx" ON "Countdown"("routineId");
-- CreateIndex
CREATE INDEX "Countdown_eventId_idx" ON "Countdown"("eventId");
-- CreateIndex
CREATE INDEX "Countdown_listId_idx" ON "Countdown"("listId");
-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_listId_fkey" FOREIGN KEY ("listId") REFERENCES "List"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
