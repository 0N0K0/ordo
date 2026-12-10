-- The comments of the tasks join those of every other item in "Comment": a task is one more target (column "taskId",
-- deleted with its task), and the GitHub link of a task's comment (its GitHub comment, the body at the last sync, its
-- author on GitHub) becomes three columns of "Comment", empty unless the target is a task. Every row of "TaskComment"
-- is copied with its id, task, text, dates, GitHub link and workspace, then "TaskComment" is dropped.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the first count is the number of comments copied; every other count must be 0):
--   SELECT
--     (SELECT count(*) FROM "TaskComment") AS task_comments,
--     (SELECT count(*) FROM "TaskComment" t JOIN "Comment" c ON c."id" = t."id") AS ids_already_in_comment,
--     (SELECT count(*) FROM "TaskComment" t LEFT JOIN "Task" k ON k."id" = t."taskId" WHERE k."id" IS NULL) AS without_task,
--     (SELECT count(*) FROM "TaskComment" t JOIN "Task" k ON k."id" = t."taskId" WHERE k."workspaceId" <> t."workspaceId") AS other_workspace_than_task,
--     (SELECT count(*) FROM "TaskComment" WHERE "body" IS NULL OR "createdAt" IS NULL OR "updatedAt" IS NULL) AS missing_values;

BEGIN;

ALTER TABLE "Comment"
ADD COLUMN "taskId" TEXT,
ADD COLUMN "githubCommentId" TEXT,
ADD COLUMN "githubBody" TEXT,
ADD COLUMN "githubAuthor" TEXT;

-- The former one-target check does not know "taskId": dropped before the copy, set again after it.
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_one_target_check";

INSERT INTO "Comment" ("id", "body", "createdAt", "updatedAt", "taskId", "githubCommentId", "githubBody", "githubAuthor", "workspaceId")
SELECT "id", "body", "createdAt", "updatedAt", "taskId", "githubCommentId", "githubBody", "githubAuthor", "workspaceId"
FROM "TaskComment";

CREATE INDEX "Comment_taskId_idx" ON "Comment"("taskId");

CREATE UNIQUE INDEX "Comment_githubCommentId_key" ON "Comment"("githubCommentId");

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_one_target_check" CHECK (num_nonnulls("routineId", "eventId", "scheduleId", "timeEntryId", "shoppingListId", "shoppingProductId", "shoppingItemId", "sheetItemId", "stockItemId", "documentId", "importedDocumentId", "catalogItemId", "treasuryEntryId", "budgetId", "relationId", "libraryDocumentId", "mailHeaderId", "taskId") = 1);

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_github_task_check" CHECK ("taskId" IS NOT NULL OR ("githubCommentId" IS NULL AND "githubBody" IS NULL AND "githubAuthor" IS NULL));

DROP TABLE "TaskComment";

COMMIT;
