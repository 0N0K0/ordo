-- A scheduled mail points to the project it was written from by a foreign key: the project deleted, the mail still goes,
-- without project. A project already gone is emptied first.
--
-- Read-only check, to run first (scheduled mails whose project no longer exists):
--   SELECT count(*) FROM "ScheduledMail" s WHERE s."projectId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Project" p WHERE p.id = s."projectId");

UPDATE "ScheduledMail" s SET "projectId" = NULL WHERE s."projectId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Project" p WHERE p.id = s."projectId");

CREATE INDEX "ScheduledMail_projectId_idx" ON "ScheduledMail"("projectId");

ALTER TABLE "ScheduledMail" ADD CONSTRAINT "ScheduledMail_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
