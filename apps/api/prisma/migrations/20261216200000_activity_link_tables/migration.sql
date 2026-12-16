-- The links between rows of the activities and of the projects (sprints of a task, documents of projects linked to a
-- task, a routine or an event, saved timers launched from an item, tasks and routines of a time, tasks of an event and
-- of a shopping list) move from the implicit link tables (two columns A and B, without workspace) to tables of their
-- own with the workspace of the row: each key holds it, (key, workspaceId) -> (id, workspaceId), so a link never joins
-- two workspaces. Every link is kept: read-only check first (the migration fails, naming each table and its count,
-- while a link joins two workspaces; nothing is changed or removed), then copied, counted again, and the old tables
-- dropped.
BEGIN;

DO $$
DECLARE
  link record;
  found bigint;
  wrong text := '';
BEGIN
  FOR link IN SELECT * FROM (VALUES
    ('_TaskSprints', 'Task', 'B', 'Sprint', 'A'),
    ('_TaskProjectResources', 'Task', 'B', 'ProjectResource', 'A'),
    ('_RoutineProjectResources', 'Routine', 'B', 'ProjectResource', 'A'),
    ('_EventProjectResources', 'CalendarEvent', 'A', 'ProjectResource', 'B'),
    ('_TaskSavedCountdowns', 'Task', 'B', 'SavedCountdown', 'A'),
    ('_RoutineSavedCountdowns', 'Routine', 'A', 'SavedCountdown', 'B'),
    ('_EventSavedCountdowns', 'CalendarEvent', 'A', 'SavedCountdown', 'B'),
    ('_ListSavedCountdowns', 'List', 'A', 'SavedCountdown', 'B'),
    ('_TaskToTimeEntry', 'Task', 'A', 'TimeEntry', 'B'),
    ('_RoutineToTimeEntry', 'Routine', 'A', 'TimeEntry', 'B'),
    ('_CalendarEventTasks', 'CalendarEvent', 'A', 'Task', 'B'),
    ('_ShoppingListTasks', 'ShoppingList', 'A', 'Task', 'B')
  ) AS links (old, model_a, col_a, model_b, col_b)
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I AS l JOIN %I AS a ON a."id" = l.%I JOIN %I AS b ON b."id" = l.%I WHERE a."workspaceId" <> b."workspaceId"',
      link.old, link.model_a, link.col_a, link.model_b, link.col_b
    ) INTO found;
    IF found > 0 THEN
      wrong := wrong || format(E'\n%s : %s', link.old, found);
    END IF;
  END LOOP;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Liens entre deux espaces (table : nombre) :%', wrong;
  END IF;
END $$;

-- CreateTable
CREATE TABLE "TaskSprint" (
    "taskId" TEXT NOT NULL,
    "sprintId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskSprint_pkey" PRIMARY KEY ("taskId","sprintId")
);

-- CreateTable
CREATE TABLE "TaskProjectResource" (
    "taskId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskProjectResource_pkey" PRIMARY KEY ("taskId","resourceId")
);

-- CreateTable
CREATE TABLE "RoutineProjectResource" (
    "routineId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineProjectResource_pkey" PRIMARY KEY ("routineId","resourceId")
);

-- CreateTable
CREATE TABLE "CalendarEventProjectResource" (
    "eventId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventProjectResource_pkey" PRIMARY KEY ("eventId","resourceId")
);

-- CreateTable
CREATE TABLE "TaskSavedCountdown" (
    "taskId" TEXT NOT NULL,
    "savedCountdownId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskSavedCountdown_pkey" PRIMARY KEY ("taskId","savedCountdownId")
);

-- CreateTable
CREATE TABLE "RoutineSavedCountdown" (
    "routineId" TEXT NOT NULL,
    "savedCountdownId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineSavedCountdown_pkey" PRIMARY KEY ("routineId","savedCountdownId")
);

-- CreateTable
CREATE TABLE "CalendarEventSavedCountdown" (
    "eventId" TEXT NOT NULL,
    "savedCountdownId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventSavedCountdown_pkey" PRIMARY KEY ("eventId","savedCountdownId")
);

-- CreateTable
CREATE TABLE "ListSavedCountdown" (
    "listId" TEXT NOT NULL,
    "savedCountdownId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ListSavedCountdown_pkey" PRIMARY KEY ("listId","savedCountdownId")
);

-- CreateTable
CREATE TABLE "TaskTimeEntry" (
    "taskId" TEXT NOT NULL,
    "timeEntryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskTimeEntry_pkey" PRIMARY KEY ("taskId","timeEntryId")
);

-- CreateTable
CREATE TABLE "RoutineTimeEntry" (
    "routineId" TEXT NOT NULL,
    "timeEntryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineTimeEntry_pkey" PRIMARY KEY ("routineId","timeEntryId")
);

-- CreateTable
CREATE TABLE "CalendarEventTask" (
    "eventId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventTask_pkey" PRIMARY KEY ("eventId","taskId")
);

-- CreateTable
CREATE TABLE "ShoppingListTask" (
    "shoppingListId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingListTask_pkey" PRIMARY KEY ("shoppingListId","taskId")
);

-- CreateIndex
CREATE INDEX "TaskSprint_sprintId_idx" ON "TaskSprint"("sprintId");

-- CreateIndex
CREATE INDEX "TaskSprint_workspaceId_idx" ON "TaskSprint"("workspaceId");

-- CreateIndex
CREATE INDEX "TaskProjectResource_resourceId_idx" ON "TaskProjectResource"("resourceId");

-- CreateIndex
CREATE INDEX "TaskProjectResource_workspaceId_idx" ON "TaskProjectResource"("workspaceId");

-- CreateIndex
CREATE INDEX "RoutineProjectResource_resourceId_idx" ON "RoutineProjectResource"("resourceId");

-- CreateIndex
CREATE INDEX "RoutineProjectResource_workspaceId_idx" ON "RoutineProjectResource"("workspaceId");

-- CreateIndex
CREATE INDEX "CalendarEventProjectResource_resourceId_idx" ON "CalendarEventProjectResource"("resourceId");

-- CreateIndex
CREATE INDEX "CalendarEventProjectResource_workspaceId_idx" ON "CalendarEventProjectResource"("workspaceId");

-- CreateIndex
CREATE INDEX "TaskSavedCountdown_savedCountdownId_idx" ON "TaskSavedCountdown"("savedCountdownId");

-- CreateIndex
CREATE INDEX "TaskSavedCountdown_workspaceId_idx" ON "TaskSavedCountdown"("workspaceId");

-- CreateIndex
CREATE INDEX "RoutineSavedCountdown_savedCountdownId_idx" ON "RoutineSavedCountdown"("savedCountdownId");

-- CreateIndex
CREATE INDEX "RoutineSavedCountdown_workspaceId_idx" ON "RoutineSavedCountdown"("workspaceId");

-- CreateIndex
CREATE INDEX "CalendarEventSavedCountdown_savedCountdownId_idx" ON "CalendarEventSavedCountdown"("savedCountdownId");

-- CreateIndex
CREATE INDEX "CalendarEventSavedCountdown_workspaceId_idx" ON "CalendarEventSavedCountdown"("workspaceId");

-- CreateIndex
CREATE INDEX "ListSavedCountdown_savedCountdownId_idx" ON "ListSavedCountdown"("savedCountdownId");

-- CreateIndex
CREATE INDEX "ListSavedCountdown_workspaceId_idx" ON "ListSavedCountdown"("workspaceId");

-- CreateIndex
CREATE INDEX "TaskTimeEntry_timeEntryId_idx" ON "TaskTimeEntry"("timeEntryId");

-- CreateIndex
CREATE INDEX "TaskTimeEntry_workspaceId_idx" ON "TaskTimeEntry"("workspaceId");

-- CreateIndex
CREATE INDEX "RoutineTimeEntry_timeEntryId_idx" ON "RoutineTimeEntry"("timeEntryId");

-- CreateIndex
CREATE INDEX "RoutineTimeEntry_workspaceId_idx" ON "RoutineTimeEntry"("workspaceId");

-- CreateIndex
CREATE INDEX "CalendarEventTask_taskId_idx" ON "CalendarEventTask"("taskId");

-- CreateIndex
CREATE INDEX "CalendarEventTask_workspaceId_idx" ON "CalendarEventTask"("workspaceId");

-- CreateIndex
CREATE INDEX "ShoppingListTask_taskId_idx" ON "ShoppingListTask"("taskId");

-- CreateIndex
CREATE INDEX "ShoppingListTask_workspaceId_idx" ON "ShoppingListTask"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectResource_id_workspaceId_key" ON "ProjectResource"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedCountdown_id_workspaceId_key" ON "SavedCountdown"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Sprint_id_workspaceId_key" ON "Sprint"("id", "workspaceId");

-- AddForeignKey
ALTER TABLE "TaskSprint" ADD CONSTRAINT "TaskSprint_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSprint" ADD CONSTRAINT "TaskSprint_sprintId_workspaceId_fkey" FOREIGN KEY ("sprintId", "workspaceId") REFERENCES "Sprint"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSprint" ADD CONSTRAINT "TaskSprint_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProjectResource" ADD CONSTRAINT "TaskProjectResource_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProjectResource" ADD CONSTRAINT "TaskProjectResource_resourceId_workspaceId_fkey" FOREIGN KEY ("resourceId", "workspaceId") REFERENCES "ProjectResource"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProjectResource" ADD CONSTRAINT "TaskProjectResource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineProjectResource" ADD CONSTRAINT "RoutineProjectResource_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineProjectResource" ADD CONSTRAINT "RoutineProjectResource_resourceId_workspaceId_fkey" FOREIGN KEY ("resourceId", "workspaceId") REFERENCES "ProjectResource"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineProjectResource" ADD CONSTRAINT "RoutineProjectResource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventProjectResource" ADD CONSTRAINT "CalendarEventProjectResource_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventProjectResource" ADD CONSTRAINT "CalendarEventProjectResource_resourceId_workspaceId_fkey" FOREIGN KEY ("resourceId", "workspaceId") REFERENCES "ProjectResource"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventProjectResource" ADD CONSTRAINT "CalendarEventProjectResource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSavedCountdown" ADD CONSTRAINT "TaskSavedCountdown_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSavedCountdown" ADD CONSTRAINT "TaskSavedCountdown_savedCountdownId_workspaceId_fkey" FOREIGN KEY ("savedCountdownId", "workspaceId") REFERENCES "SavedCountdown"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSavedCountdown" ADD CONSTRAINT "TaskSavedCountdown_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineSavedCountdown" ADD CONSTRAINT "RoutineSavedCountdown_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineSavedCountdown" ADD CONSTRAINT "RoutineSavedCountdown_savedCountdownId_workspaceId_fkey" FOREIGN KEY ("savedCountdownId", "workspaceId") REFERENCES "SavedCountdown"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineSavedCountdown" ADD CONSTRAINT "RoutineSavedCountdown_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventSavedCountdown" ADD CONSTRAINT "CalendarEventSavedCountdown_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventSavedCountdown" ADD CONSTRAINT "CalendarEventSavedCountdown_savedCountdownId_workspaceId_fkey" FOREIGN KEY ("savedCountdownId", "workspaceId") REFERENCES "SavedCountdown"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventSavedCountdown" ADD CONSTRAINT "CalendarEventSavedCountdown_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListSavedCountdown" ADD CONSTRAINT "ListSavedCountdown_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListSavedCountdown" ADD CONSTRAINT "ListSavedCountdown_savedCountdownId_workspaceId_fkey" FOREIGN KEY ("savedCountdownId", "workspaceId") REFERENCES "SavedCountdown"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListSavedCountdown" ADD CONSTRAINT "ListSavedCountdown_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskTimeEntry" ADD CONSTRAINT "TaskTimeEntry_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskTimeEntry" ADD CONSTRAINT "TaskTimeEntry_timeEntryId_workspaceId_fkey" FOREIGN KEY ("timeEntryId", "workspaceId") REFERENCES "TimeEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskTimeEntry" ADD CONSTRAINT "TaskTimeEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineTimeEntry" ADD CONSTRAINT "RoutineTimeEntry_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineTimeEntry" ADD CONSTRAINT "RoutineTimeEntry_timeEntryId_workspaceId_fkey" FOREIGN KEY ("timeEntryId", "workspaceId") REFERENCES "TimeEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineTimeEntry" ADD CONSTRAINT "RoutineTimeEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventTask" ADD CONSTRAINT "CalendarEventTask_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventTask" ADD CONSTRAINT "CalendarEventTask_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventTask" ADD CONSTRAINT "CalendarEventTask_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListTask" ADD CONSTRAINT "ShoppingListTask_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListTask" ADD CONSTRAINT "ShoppingListTask_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListTask" ADD CONSTRAINT "ShoppingListTask_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CopyLinks
INSERT INTO "TaskSprint" ("taskId", "sprintId", "workspaceId")
SELECT l."B", l."A", a."workspaceId" FROM "_TaskSprints" l JOIN "Task" a ON a."id" = l."B";
INSERT INTO "TaskProjectResource" ("taskId", "resourceId", "workspaceId")
SELECT l."B", l."A", a."workspaceId" FROM "_TaskProjectResources" l JOIN "Task" a ON a."id" = l."B";
INSERT INTO "RoutineProjectResource" ("routineId", "resourceId", "workspaceId")
SELECT l."B", l."A", a."workspaceId" FROM "_RoutineProjectResources" l JOIN "Routine" a ON a."id" = l."B";
INSERT INTO "CalendarEventProjectResource" ("eventId", "resourceId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_EventProjectResources" l JOIN "CalendarEvent" a ON a."id" = l."A";
INSERT INTO "TaskSavedCountdown" ("taskId", "savedCountdownId", "workspaceId")
SELECT l."B", l."A", a."workspaceId" FROM "_TaskSavedCountdowns" l JOIN "Task" a ON a."id" = l."B";
INSERT INTO "RoutineSavedCountdown" ("routineId", "savedCountdownId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_RoutineSavedCountdowns" l JOIN "Routine" a ON a."id" = l."A";
INSERT INTO "CalendarEventSavedCountdown" ("eventId", "savedCountdownId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_EventSavedCountdowns" l JOIN "CalendarEvent" a ON a."id" = l."A";
INSERT INTO "ListSavedCountdown" ("listId", "savedCountdownId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_ListSavedCountdowns" l JOIN "List" a ON a."id" = l."A";
INSERT INTO "TaskTimeEntry" ("taskId", "timeEntryId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_TaskToTimeEntry" l JOIN "Task" a ON a."id" = l."A";
INSERT INTO "RoutineTimeEntry" ("routineId", "timeEntryId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_RoutineToTimeEntry" l JOIN "Routine" a ON a."id" = l."A";
INSERT INTO "CalendarEventTask" ("eventId", "taskId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_CalendarEventTasks" l JOIN "CalendarEvent" a ON a."id" = l."A";
INSERT INTO "ShoppingListTask" ("shoppingListId", "taskId", "workspaceId")
SELECT l."A", l."B", a."workspaceId" FROM "_ShoppingListTasks" l JOIN "ShoppingList" a ON a."id" = l."A";

-- Every link copied.
DO $$
DECLARE
  link record;
  before bigint;
  after bigint;
BEGIN
  FOR link IN SELECT * FROM (VALUES
    ('_TaskSprints', 'TaskSprint'),
    ('_TaskProjectResources', 'TaskProjectResource'),
    ('_RoutineProjectResources', 'RoutineProjectResource'),
    ('_EventProjectResources', 'CalendarEventProjectResource'),
    ('_TaskSavedCountdowns', 'TaskSavedCountdown'),
    ('_RoutineSavedCountdowns', 'RoutineSavedCountdown'),
    ('_EventSavedCountdowns', 'CalendarEventSavedCountdown'),
    ('_ListSavedCountdowns', 'ListSavedCountdown'),
    ('_TaskToTimeEntry', 'TaskTimeEntry'),
    ('_RoutineToTimeEntry', 'RoutineTimeEntry'),
    ('_CalendarEventTasks', 'CalendarEventTask'),
    ('_ShoppingListTasks', 'ShoppingListTask')
  ) AS links (old, new)
  LOOP
    EXECUTE format('SELECT count(*) FROM %I', link.old) INTO before;
    EXECUTE format('SELECT count(*) FROM %I', link.new) INTO after;
    IF before <> after THEN
      RAISE EXCEPTION 'Copie de % : % liens attendus, % trouvés.', link.old, before, after;
    END IF;
  END LOOP;
END $$;

-- DropForeignKey
ALTER TABLE "_CalendarEventTasks" DROP CONSTRAINT "_CalendarEventTasks_A_fkey";

-- DropForeignKey
ALTER TABLE "_CalendarEventTasks" DROP CONSTRAINT "_CalendarEventTasks_B_fkey";

-- DropForeignKey
ALTER TABLE "_EventProjectResources" DROP CONSTRAINT "_EventProjectResources_A_fkey";

-- DropForeignKey
ALTER TABLE "_EventProjectResources" DROP CONSTRAINT "_EventProjectResources_B_fkey";

-- DropForeignKey
ALTER TABLE "_EventSavedCountdowns" DROP CONSTRAINT "_EventSavedCountdowns_A_fkey";

-- DropForeignKey
ALTER TABLE "_EventSavedCountdowns" DROP CONSTRAINT "_EventSavedCountdowns_B_fkey";

-- DropForeignKey
ALTER TABLE "_ListSavedCountdowns" DROP CONSTRAINT "_ListSavedCountdowns_A_fkey";

-- DropForeignKey
ALTER TABLE "_ListSavedCountdowns" DROP CONSTRAINT "_ListSavedCountdowns_B_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineProjectResources" DROP CONSTRAINT "_RoutineProjectResources_A_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineProjectResources" DROP CONSTRAINT "_RoutineProjectResources_B_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineSavedCountdowns" DROP CONSTRAINT "_RoutineSavedCountdowns_A_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineSavedCountdowns" DROP CONSTRAINT "_RoutineSavedCountdowns_B_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineToTimeEntry" DROP CONSTRAINT "_RoutineToTimeEntry_A_fkey";

-- DropForeignKey
ALTER TABLE "_RoutineToTimeEntry" DROP CONSTRAINT "_RoutineToTimeEntry_B_fkey";

-- DropForeignKey
ALTER TABLE "_ShoppingListTasks" DROP CONSTRAINT "_ShoppingListTasks_A_fkey";

-- DropForeignKey
ALTER TABLE "_ShoppingListTasks" DROP CONSTRAINT "_ShoppingListTasks_B_fkey";

-- DropForeignKey
ALTER TABLE "_TaskProjectResources" DROP CONSTRAINT "_TaskProjectResources_A_fkey";

-- DropForeignKey
ALTER TABLE "_TaskProjectResources" DROP CONSTRAINT "_TaskProjectResources_B_fkey";

-- DropForeignKey
ALTER TABLE "_TaskSavedCountdowns" DROP CONSTRAINT "_TaskSavedCountdowns_A_fkey";

-- DropForeignKey
ALTER TABLE "_TaskSavedCountdowns" DROP CONSTRAINT "_TaskSavedCountdowns_B_fkey";

-- DropForeignKey
ALTER TABLE "_TaskSprints" DROP CONSTRAINT "_TaskSprints_A_fkey";

-- DropForeignKey
ALTER TABLE "_TaskSprints" DROP CONSTRAINT "_TaskSprints_B_fkey";

-- DropForeignKey
ALTER TABLE "_TaskToTimeEntry" DROP CONSTRAINT "_TaskToTimeEntry_A_fkey";

-- DropForeignKey
ALTER TABLE "_TaskToTimeEntry" DROP CONSTRAINT "_TaskToTimeEntry_B_fkey";

-- DropTable
DROP TABLE "_CalendarEventTasks";

-- DropTable
DROP TABLE "_EventProjectResources";

-- DropTable
DROP TABLE "_EventSavedCountdowns";

-- DropTable
DROP TABLE "_ListSavedCountdowns";

-- DropTable
DROP TABLE "_RoutineProjectResources";

-- DropTable
DROP TABLE "_RoutineSavedCountdowns";

-- DropTable
DROP TABLE "_RoutineToTimeEntry";

-- DropTable
DROP TABLE "_ShoppingListTasks";

-- DropTable
DROP TABLE "_TaskProjectResources";

-- DropTable
DROP TABLE "_TaskSavedCountdowns";

-- DropTable
DROP TABLE "_TaskSprints";

-- DropTable
DROP TABLE "_TaskToTimeEntry";

COMMIT;
