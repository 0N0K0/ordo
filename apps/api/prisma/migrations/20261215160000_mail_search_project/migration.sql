-- The project of a search folder moves from its criteria (JSON `projectId`) to a column with a foreign key. A project
-- that exists in the workspace of the folder is kept; another one (deleted, unknown, of another workspace) is left
-- empty, as a project deleted later leaves it. The key is dropped from the criteria of every folder.
BEGIN;

ALTER TABLE "MailSearch" ADD COLUMN     "projectId" TEXT;

UPDATE "MailSearch" AS search
SET "projectId" = project."id"
FROM "Project" AS project
WHERE jsonb_typeof(search."criteria") = 'object'
  AND project."id" = search."criteria" ->> 'projectId'
  AND project."workspaceId" = search."workspaceId";

UPDATE "MailSearch"
SET "criteria" = "criteria" - 'projectId'
WHERE jsonb_typeof("criteria") = 'object' AND "criteria" ? 'projectId';

CREATE INDEX "MailSearch_projectId_idx" ON "MailSearch"("projectId");

ALTER TABLE "MailSearch" ADD CONSTRAINT "MailSearch_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
