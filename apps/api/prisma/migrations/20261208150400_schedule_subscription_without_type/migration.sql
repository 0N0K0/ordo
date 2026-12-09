-- One subscription at most to the schedules without type of a workspace: the unique (workspace, source, type) does not
-- hold it, a null type being never equal to another; a partial unique index does (not expressible in schema.prisma).
-- No data changes: a duplicate makes this migration fail, to be removed by hand first (unsubscribe, subscribe again).
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (must be 0):
--   SELECT count(*) FROM (SELECT 1 FROM "WorkScheduleSubscription" WHERE "typeId" IS NULL GROUP BY "workspaceId", "sourceWorkspaceId" HAVING count(*) > 1) d;

CREATE UNIQUE INDEX "WorkScheduleSubscription_without_type_key" ON "WorkScheduleSubscription"("workspaceId", "sourceWorkspaceId") WHERE "typeId" IS NULL;
