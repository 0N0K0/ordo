-- The workspace of a ring (`AlarmRing.workspaceId`) and of a timer (`Countdown.workspaceId`) becomes a foreign key:
-- deleting the workspace deletes its rings and timers (cascade). No data changes: a ring or a timer of a workspace
-- that no longer exists makes this migration fail. Such rows are not always cleaned by the app (a ring is forgotten
-- only at the next ring of its user, a paused or never rung timer never): they stay until removed by hand.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (each count must be 0):
--   SELECT (SELECT count(*) FROM "AlarmRing" r WHERE r."workspaceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = r."workspaceId")) AS rings,
--          (SELECT count(*) FROM "Countdown" c WHERE c."workspaceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = c."workspaceId")) AS timers;
--
-- Not 0: those rings and timers belong to a deleted workspace (passing data, nothing else points to them); delete them
-- by hand, then run this migration:
--   DELETE FROM "AlarmRing" r WHERE r."workspaceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = r."workspaceId");
--   DELETE FROM "Countdown" c WHERE c."workspaceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = c."workspaceId");

-- CreateIndex
CREATE INDEX "AlarmRing_workspaceId_idx" ON "AlarmRing"("workspaceId");

-- CreateIndex
CREATE INDEX "Countdown_workspaceId_idx" ON "Countdown"("workspaceId");

-- AddForeignKey
ALTER TABLE "AlarmRing" ADD CONSTRAINT "AlarmRing_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
