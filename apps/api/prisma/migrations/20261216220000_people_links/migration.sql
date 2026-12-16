-- The links of the people (assignees, beneficiaries and relations of the events, tasks and routines, contributors of a
-- project, beneficiaries of the shopping products and items and of the list items) become tables of their own, with
-- the workspace of the row: each link holds it in both keys, (itemId, workspaceId) -> item (id, workspaceId) and
-- (contributorId or relationId, workspaceId) -> Contributor or TreasuryRelation (id, workspaceId), so the database
-- refuses a link between two workspaces. Every link is kept, with the workspace of its item.
-- Read-only check first: no link may join an item and a person of two workspaces; the migration fails, naming each
-- table and its count, while one does (nothing is changed or removed).
BEGIN;

DO $$
DECLARE
  link record;
  found bigint;
  wrong text := '';
BEGIN
  FOR link IN SELECT * FROM (VALUES
    ('_CalendarEventToContributor', 'CalendarEvent', 'A', 'Contributor', 'B'),
    ('_ContributorToTask', 'Task', 'B', 'Contributor', 'A'),
    ('_RoutineAssignees', 'Routine', 'B', 'Contributor', 'A'),
    ('_ProjectContributors', 'Project', 'B', 'Contributor', 'A'),
    ('_ShoppingProductMembers', 'ShoppingProduct', 'B', 'Contributor', 'A'),
    ('_ShoppingItemMembers', 'ShoppingItem', 'B', 'Contributor', 'A'),
    ('_ListItemMembers', 'ListItem', 'B', 'Contributor', 'A'),
    ('_TaskBeneficiaries', 'Task', 'B', 'Contributor', 'A'),
    ('_RoutineBeneficiaries', 'Routine', 'B', 'Contributor', 'A'),
    ('_EventBeneficiaries', 'CalendarEvent', 'A', 'Contributor', 'B'),
    ('_CalendarEventToTreasuryRelation', 'CalendarEvent', 'A', 'TreasuryRelation', 'B'),
    ('_EventBeneficiaryRelations', 'CalendarEvent', 'A', 'TreasuryRelation', 'B'),
    ('_ListItemRelations', 'ListItem', 'A', 'TreasuryRelation', 'B'),
    ('_RoutineBeneficiaryRelations', 'Routine', 'A', 'TreasuryRelation', 'B'),
    ('_ShoppingItemRelations', 'ShoppingItem', 'A', 'TreasuryRelation', 'B'),
    ('_ShoppingProductRelations', 'ShoppingProduct', 'A', 'TreasuryRelation', 'B'),
    ('_TaskBeneficiaryRelations', 'Task', 'A', 'TreasuryRelation', 'B')
  ) AS links (link_table, item_table, item_column, person_table, person_column)
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I l JOIN %I i ON i."id" = l.%I JOIN %I p ON p."id" = l.%I WHERE i."workspaceId" <> p."workspaceId"',
      link.link_table, link.item_table, link.item_column, link.person_table, link.person_column
    ) INTO found;
    IF found > 0 THEN
      wrong := wrong || format(E'\n%s : %s', link.link_table, found);
    END IF;
  END LOOP;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Liens entre une personne et un élément de deux espaces (table : nombre) :%', wrong;
  END IF;
END $$;

-- CreateTable
CREATE TABLE "CalendarEventContributor" (
    "eventId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventContributor_pkey" PRIMARY KEY ("eventId","contributorId")
);

CREATE TABLE "TaskAssignee" (
    "taskId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskAssignee_pkey" PRIMARY KEY ("taskId","contributorId")
);

CREATE TABLE "RoutineAssignee" (
    "routineId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineAssignee_pkey" PRIMARY KEY ("routineId","contributorId")
);

CREATE TABLE "ProjectContributor" (
    "projectId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ProjectContributor_pkey" PRIMARY KEY ("projectId","contributorId")
);

CREATE TABLE "ShoppingProductMember" (
    "productId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingProductMember_pkey" PRIMARY KEY ("productId","contributorId")
);

CREATE TABLE "ShoppingItemMember" (
    "itemId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingItemMember_pkey" PRIMARY KEY ("itemId","contributorId")
);

CREATE TABLE "ListItemMember" (
    "itemId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ListItemMember_pkey" PRIMARY KEY ("itemId","contributorId")
);

CREATE TABLE "TaskBeneficiary" (
    "taskId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskBeneficiary_pkey" PRIMARY KEY ("taskId","contributorId")
);

CREATE TABLE "RoutineBeneficiary" (
    "routineId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineBeneficiary_pkey" PRIMARY KEY ("routineId","contributorId")
);

CREATE TABLE "CalendarEventBeneficiary" (
    "eventId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventBeneficiary_pkey" PRIMARY KEY ("eventId","contributorId")
);

CREATE TABLE "CalendarEventRelation" (
    "eventId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventRelation_pkey" PRIMARY KEY ("eventId","relationId")
);

CREATE TABLE "CalendarEventBeneficiaryRelation" (
    "eventId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventBeneficiaryRelation_pkey" PRIMARY KEY ("eventId","relationId")
);

CREATE TABLE "ListItemRelation" (
    "itemId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ListItemRelation_pkey" PRIMARY KEY ("itemId","relationId")
);

CREATE TABLE "RoutineBeneficiaryRelation" (
    "routineId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineBeneficiaryRelation_pkey" PRIMARY KEY ("routineId","relationId")
);

CREATE TABLE "ShoppingItemRelation" (
    "itemId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingItemRelation_pkey" PRIMARY KEY ("itemId","relationId")
);

CREATE TABLE "ShoppingProductRelation" (
    "productId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingProductRelation_pkey" PRIMARY KEY ("productId","relationId")
);

CREATE TABLE "TaskBeneficiaryRelation" (
    "taskId" TEXT NOT NULL,
    "relationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskBeneficiaryRelation_pkey" PRIMARY KEY ("taskId","relationId")
);

-- The links, each with the workspace of its item.
INSERT INTO "CalendarEventContributor" ("eventId", "contributorId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_CalendarEventToContributor" l JOIN "CalendarEvent" i ON i."id" = l."A";

INSERT INTO "TaskAssignee" ("taskId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ContributorToTask" l JOIN "Task" i ON i."id" = l."B";

INSERT INTO "RoutineAssignee" ("routineId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_RoutineAssignees" l JOIN "Routine" i ON i."id" = l."B";

INSERT INTO "ProjectContributor" ("projectId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ProjectContributors" l JOIN "Project" i ON i."id" = l."B";

INSERT INTO "ShoppingProductMember" ("productId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ShoppingProductMembers" l JOIN "ShoppingProduct" i ON i."id" = l."B";

INSERT INTO "ShoppingItemMember" ("itemId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ShoppingItemMembers" l JOIN "ShoppingItem" i ON i."id" = l."B";

INSERT INTO "ListItemMember" ("itemId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ListItemMembers" l JOIN "ListItem" i ON i."id" = l."B";

INSERT INTO "TaskBeneficiary" ("taskId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_TaskBeneficiaries" l JOIN "Task" i ON i."id" = l."B";

INSERT INTO "RoutineBeneficiary" ("routineId", "contributorId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_RoutineBeneficiaries" l JOIN "Routine" i ON i."id" = l."B";

INSERT INTO "CalendarEventBeneficiary" ("eventId", "contributorId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_EventBeneficiaries" l JOIN "CalendarEvent" i ON i."id" = l."A";

INSERT INTO "CalendarEventRelation" ("eventId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_CalendarEventToTreasuryRelation" l JOIN "CalendarEvent" i ON i."id" = l."A";

INSERT INTO "CalendarEventBeneficiaryRelation" ("eventId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_EventBeneficiaryRelations" l JOIN "CalendarEvent" i ON i."id" = l."A";

INSERT INTO "ListItemRelation" ("itemId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_ListItemRelations" l JOIN "ListItem" i ON i."id" = l."A";

INSERT INTO "RoutineBeneficiaryRelation" ("routineId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_RoutineBeneficiaryRelations" l JOIN "Routine" i ON i."id" = l."A";

INSERT INTO "ShoppingItemRelation" ("itemId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_ShoppingItemRelations" l JOIN "ShoppingItem" i ON i."id" = l."A";

INSERT INTO "ShoppingProductRelation" ("productId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_ShoppingProductRelations" l JOIN "ShoppingProduct" i ON i."id" = l."A";

INSERT INTO "TaskBeneficiaryRelation" ("taskId", "relationId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_TaskBeneficiaryRelations" l JOIN "Task" i ON i."id" = l."A";

-- DropTable
DROP TABLE "_CalendarEventToContributor";
DROP TABLE "_ContributorToTask";
DROP TABLE "_RoutineAssignees";
DROP TABLE "_ProjectContributors";
DROP TABLE "_ShoppingProductMembers";
DROP TABLE "_ShoppingItemMembers";
DROP TABLE "_ListItemMembers";
DROP TABLE "_TaskBeneficiaries";
DROP TABLE "_RoutineBeneficiaries";
DROP TABLE "_EventBeneficiaries";
DROP TABLE "_CalendarEventToTreasuryRelation";
DROP TABLE "_EventBeneficiaryRelations";
DROP TABLE "_ListItemRelations";
DROP TABLE "_RoutineBeneficiaryRelations";
DROP TABLE "_ShoppingItemRelations";
DROP TABLE "_ShoppingProductRelations";
DROP TABLE "_TaskBeneficiaryRelations";

-- CreateIndex
CREATE INDEX "CalendarEventContributor_contributorId_idx" ON "CalendarEventContributor"("contributorId");
CREATE INDEX "CalendarEventContributor_workspaceId_idx" ON "CalendarEventContributor"("workspaceId");
CREATE INDEX "TaskAssignee_contributorId_idx" ON "TaskAssignee"("contributorId");
CREATE INDEX "TaskAssignee_workspaceId_idx" ON "TaskAssignee"("workspaceId");
CREATE INDEX "RoutineAssignee_contributorId_idx" ON "RoutineAssignee"("contributorId");
CREATE INDEX "RoutineAssignee_workspaceId_idx" ON "RoutineAssignee"("workspaceId");
CREATE INDEX "ProjectContributor_contributorId_idx" ON "ProjectContributor"("contributorId");
CREATE INDEX "ProjectContributor_workspaceId_idx" ON "ProjectContributor"("workspaceId");
CREATE INDEX "ShoppingProductMember_contributorId_idx" ON "ShoppingProductMember"("contributorId");
CREATE INDEX "ShoppingProductMember_workspaceId_idx" ON "ShoppingProductMember"("workspaceId");
CREATE INDEX "ShoppingItemMember_contributorId_idx" ON "ShoppingItemMember"("contributorId");
CREATE INDEX "ShoppingItemMember_workspaceId_idx" ON "ShoppingItemMember"("workspaceId");
CREATE INDEX "ListItemMember_contributorId_idx" ON "ListItemMember"("contributorId");
CREATE INDEX "ListItemMember_workspaceId_idx" ON "ListItemMember"("workspaceId");
CREATE INDEX "TaskBeneficiary_contributorId_idx" ON "TaskBeneficiary"("contributorId");
CREATE INDEX "TaskBeneficiary_workspaceId_idx" ON "TaskBeneficiary"("workspaceId");
CREATE INDEX "RoutineBeneficiary_contributorId_idx" ON "RoutineBeneficiary"("contributorId");
CREATE INDEX "RoutineBeneficiary_workspaceId_idx" ON "RoutineBeneficiary"("workspaceId");
CREATE INDEX "CalendarEventBeneficiary_contributorId_idx" ON "CalendarEventBeneficiary"("contributorId");
CREATE INDEX "CalendarEventBeneficiary_workspaceId_idx" ON "CalendarEventBeneficiary"("workspaceId");
CREATE INDEX "CalendarEventRelation_relationId_idx" ON "CalendarEventRelation"("relationId");
CREATE INDEX "CalendarEventRelation_workspaceId_idx" ON "CalendarEventRelation"("workspaceId");
CREATE INDEX "CalendarEventBeneficiaryRelation_relationId_idx" ON "CalendarEventBeneficiaryRelation"("relationId");
CREATE INDEX "CalendarEventBeneficiaryRelation_workspaceId_idx" ON "CalendarEventBeneficiaryRelation"("workspaceId");
CREATE INDEX "ListItemRelation_relationId_idx" ON "ListItemRelation"("relationId");
CREATE INDEX "ListItemRelation_workspaceId_idx" ON "ListItemRelation"("workspaceId");
CREATE INDEX "RoutineBeneficiaryRelation_relationId_idx" ON "RoutineBeneficiaryRelation"("relationId");
CREATE INDEX "RoutineBeneficiaryRelation_workspaceId_idx" ON "RoutineBeneficiaryRelation"("workspaceId");
CREATE INDEX "ShoppingItemRelation_relationId_idx" ON "ShoppingItemRelation"("relationId");
CREATE INDEX "ShoppingItemRelation_workspaceId_idx" ON "ShoppingItemRelation"("workspaceId");
CREATE INDEX "ShoppingProductRelation_relationId_idx" ON "ShoppingProductRelation"("relationId");
CREATE INDEX "ShoppingProductRelation_workspaceId_idx" ON "ShoppingProductRelation"("workspaceId");
CREATE INDEX "TaskBeneficiaryRelation_relationId_idx" ON "TaskBeneficiaryRelation"("relationId");
CREATE INDEX "TaskBeneficiaryRelation_workspaceId_idx" ON "TaskBeneficiaryRelation"("workspaceId");

-- AddForeignKey
ALTER TABLE "CalendarEventContributor" ADD CONSTRAINT "CalendarEventContributor_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventContributor" ADD CONSTRAINT "CalendarEventContributor_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventContributor" ADD CONSTRAINT "CalendarEventContributor_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskAssignee" ADD CONSTRAINT "TaskAssignee_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskAssignee" ADD CONSTRAINT "TaskAssignee_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskAssignee" ADD CONSTRAINT "TaskAssignee_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineAssignee" ADD CONSTRAINT "RoutineAssignee_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineAssignee" ADD CONSTRAINT "RoutineAssignee_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineAssignee" ADD CONSTRAINT "RoutineAssignee_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectContributor" ADD CONSTRAINT "ProjectContributor_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectContributor" ADD CONSTRAINT "ProjectContributor_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectContributor" ADD CONSTRAINT "ProjectContributor_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductMember" ADD CONSTRAINT "ShoppingProductMember_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductMember" ADD CONSTRAINT "ShoppingProductMember_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductMember" ADD CONSTRAINT "ShoppingProductMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemMember" ADD CONSTRAINT "ShoppingItemMember_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ShoppingItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemMember" ADD CONSTRAINT "ShoppingItemMember_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemMember" ADD CONSTRAINT "ShoppingItemMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemMember" ADD CONSTRAINT "ListItemMember_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ListItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemMember" ADD CONSTRAINT "ListItemMember_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemMember" ADD CONSTRAINT "ListItemMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiary" ADD CONSTRAINT "TaskBeneficiary_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiary" ADD CONSTRAINT "TaskBeneficiary_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiary" ADD CONSTRAINT "TaskBeneficiary_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiary" ADD CONSTRAINT "RoutineBeneficiary_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiary" ADD CONSTRAINT "RoutineBeneficiary_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiary" ADD CONSTRAINT "RoutineBeneficiary_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiary" ADD CONSTRAINT "CalendarEventBeneficiary_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiary" ADD CONSTRAINT "CalendarEventBeneficiary_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiary" ADD CONSTRAINT "CalendarEventBeneficiary_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventRelation" ADD CONSTRAINT "CalendarEventRelation_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventRelation" ADD CONSTRAINT "CalendarEventRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventRelation" ADD CONSTRAINT "CalendarEventRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiaryRelation" ADD CONSTRAINT "CalendarEventBeneficiaryRelation_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiaryRelation" ADD CONSTRAINT "CalendarEventBeneficiaryRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventBeneficiaryRelation" ADD CONSTRAINT "CalendarEventBeneficiaryRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemRelation" ADD CONSTRAINT "ListItemRelation_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ListItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemRelation" ADD CONSTRAINT "ListItemRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListItemRelation" ADD CONSTRAINT "ListItemRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiaryRelation" ADD CONSTRAINT "RoutineBeneficiaryRelation_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiaryRelation" ADD CONSTRAINT "RoutineBeneficiaryRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineBeneficiaryRelation" ADD CONSTRAINT "RoutineBeneficiaryRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemRelation" ADD CONSTRAINT "ShoppingItemRelation_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ShoppingItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemRelation" ADD CONSTRAINT "ShoppingItemRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemRelation" ADD CONSTRAINT "ShoppingItemRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductRelation" ADD CONSTRAINT "ShoppingProductRelation_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductRelation" ADD CONSTRAINT "ShoppingProductRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProductRelation" ADD CONSTRAINT "ShoppingProductRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiaryRelation" ADD CONSTRAINT "TaskBeneficiaryRelation_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiaryRelation" ADD CONSTRAINT "TaskBeneficiaryRelation_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBeneficiaryRelation" ADD CONSTRAINT "TaskBeneficiaryRelation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
