-- Rules held by the services, now held by the database too: a comment has exactly one target; the pair of a
-- symmetric link (« relative à » of tasks and of routines) is stored once, the smaller id first (byte order, as the
-- service compares them); the label of a calendar is unique in its workspace (exact label, archived calendars
-- included); the label of a place at the top (no parent) is unique in its workspace (exact label, archived places
-- included; the zones of a place are already held by "Place_workspaceId_parentId_label_key"). No data changes: a row
-- breaking one of them makes this migration fail, to be fixed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (each count must be 0):
--   SELECT
--     (SELECT count(*) FROM "Comment" WHERE num_nonnulls("routineId", "eventId", "scheduleId", "timeEntryId",
--        "shoppingListId", "shoppingProductId", "shoppingItemId", "sheetItemId", "stockItemId", "documentId",
--        "importedDocumentId", "catalogItemId", "treasuryEntryId", "budgetId", "relationId", "libraryDocumentId",
--        "mailHeaderId") <> 1) AS comments_not_one_target,
--     (SELECT count(*) FROM "TaskRelation" WHERE NOT ("taskAId" < "taskBId" COLLATE "C")) AS task_pairs_unordered,
--     (SELECT count(*) FROM "RoutineRelation" WHERE NOT ("routineAId" < "routineBId" COLLATE "C")) AS routine_pairs_unordered,
--     (SELECT count(*) FROM (SELECT 1 FROM "Calendar" GROUP BY "workspaceId", "label" HAVING count(*) > 1) d) AS calendar_labels_taken_twice,
--     (SELECT count(*) FROM (SELECT 1 FROM "Place" WHERE "parentId" IS NULL GROUP BY "workspaceId", "label" HAVING count(*) > 1) d) AS top_place_labels_taken_twice;

BEGIN;

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_one_target_check" CHECK (num_nonnulls("routineId", "eventId", "scheduleId", "timeEntryId", "shoppingListId", "shoppingProductId", "shoppingItemId", "sheetItemId", "stockItemId", "documentId", "importedDocumentId", "catalogItemId", "treasuryEntryId", "budgetId", "relationId", "libraryDocumentId", "mailHeaderId") = 1);

ALTER TABLE "TaskRelation" ADD CONSTRAINT "TaskRelation_ordered_pair_check" CHECK ("taskAId" < "taskBId" COLLATE "C");

ALTER TABLE "RoutineRelation" ADD CONSTRAINT "RoutineRelation_ordered_pair_check" CHECK ("routineAId" < "routineBId" COLLATE "C");

CREATE UNIQUE INDEX "Calendar_workspaceId_label_key" ON "Calendar"("workspaceId", "label");

CREATE UNIQUE INDEX "Place_top_label_key" ON "Place"("workspaceId", "label") WHERE "parentId" IS NULL;

COMMIT;
