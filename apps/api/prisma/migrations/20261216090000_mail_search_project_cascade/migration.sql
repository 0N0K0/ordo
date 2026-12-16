-- A search folder is deleted with its project (and with a project deleted as a sub-project of another, or with its
-- client): the foreign key of its project cascades instead of emptying the column.
BEGIN;

ALTER TABLE "MailSearch" DROP CONSTRAINT "MailSearch_projectId_fkey";

ALTER TABLE "MailSearch" ADD CONSTRAINT "MailSearch_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
