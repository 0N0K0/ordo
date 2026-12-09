-- A task never blocks nor relates to itself, a routine never depends nor relates to itself: held by the database. No
-- data changes: a row breaking it makes this migration fail, to be removed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (each count must be 0):
--   SELECT (SELECT count(*) FROM "TaskBlock" WHERE "blockerId" = "blockedId") AS task_blocks,
--          (SELECT count(*) FROM "TaskRelation" WHERE "taskAId" = "taskBId") AS task_relations,
--          (SELECT count(*) FROM "RoutineDependency" WHERE "routineId" = "requiredId") AS routine_dependencies,
--          (SELECT count(*) FROM "RoutineRelation" WHERE "routineAId" = "routineBId") AS routine_relations;

ALTER TABLE "TaskBlock" ADD CONSTRAINT "TaskBlock_not_self_check" CHECK ("blockerId" <> "blockedId");
ALTER TABLE "TaskRelation" ADD CONSTRAINT "TaskRelation_not_self_check" CHECK ("taskAId" <> "taskBId");
ALTER TABLE "RoutineDependency" ADD CONSTRAINT "RoutineDependency_not_self_check" CHECK ("routineId" <> "requiredId");
ALTER TABLE "RoutineRelation" ADD CONSTRAINT "RoutineRelation_not_self_check" CHECK ("routineAId" <> "routineBId");
