-- The links of a category (to an event, a task, a routine, a project, a list, a treasury entry, line or budget, the
-- invoices or credit notes of the company profile) become tables of their own, with the workspace of the row: each
-- link holds it in both keys, (itemId, workspaceId) -> item (id, workspaceId) and (categoryId, workspaceId) -> Category
-- (id, workspaceId), so the database refuses a link between two workspaces. Every link is kept, with the workspace of
-- its item.
-- Read-only check first: no link may join an item and a category of two workspaces; the migration fails, naming each
-- table and its count, while one does (nothing is changed or removed).
BEGIN;

DO $$
DECLARE
  link record;
  found bigint;
  wrong text := '';
BEGIN
  FOR link IN SELECT * FROM (VALUES
    ('_CalendarEventCategories', 'CalendarEvent', 'A', 'B'),
    ('_TaskCategories', 'Task', 'B', 'A'),
    ('_RoutineCategories', 'Routine', 'B', 'A'),
    ('_ProjectCategories', 'Project', 'B', 'A'),
    ('_ListCategories', 'List', 'B', 'A'),
    ('_TreasuryEntryCategories', 'TreasuryEntry', 'B', 'A'),
    ('_TreasuryLineCategories', 'TreasuryEntryLine', 'B', 'A'),
    ('_TreasuryBudgetCategories', 'TreasuryBudget', 'B', 'A'),
    ('_InvoiceCategories', 'CompanyProfile', 'B', 'A'),
    ('_CreditNoteCategories', 'CompanyProfile', 'B', 'A')
  ) AS links (link_table, item_table, item_column, category_column)
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I l JOIN %I i ON i."id" = l.%I JOIN "Category" c ON c."id" = l.%I WHERE i."workspaceId" <> c."workspaceId"',
      link.link_table, link.item_table, link.item_column, link.category_column
    ) INTO found;
    IF found > 0 THEN
      wrong := wrong || format(E'\n%s : %s', link.link_table, found);
    END IF;
  END LOOP;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Liens entre une catégorie et un élément de deux espaces (table : nombre) :%', wrong;
  END IF;
END $$;

-- CreateTable
CREATE TABLE "CalendarEventCategory" (
    "eventId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CalendarEventCategory_pkey" PRIMARY KEY ("eventId","categoryId")
);

CREATE TABLE "TaskCategory" (
    "taskId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TaskCategory_pkey" PRIMARY KEY ("taskId","categoryId")
);

CREATE TABLE "RoutineCategory" (
    "routineId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "RoutineCategory_pkey" PRIMARY KEY ("routineId","categoryId")
);

CREATE TABLE "ProjectCategory" (
    "projectId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ProjectCategory_pkey" PRIMARY KEY ("projectId","categoryId")
);

CREATE TABLE "ListCategory" (
    "listId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ListCategory_pkey" PRIMARY KEY ("listId","categoryId")
);

CREATE TABLE "TreasuryEntryCategory" (
    "entryId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryEntryCategory_pkey" PRIMARY KEY ("entryId","categoryId")
);

CREATE TABLE "TreasuryLineCategory" (
    "lineId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryLineCategory_pkey" PRIMARY KEY ("lineId","categoryId")
);

CREATE TABLE "TreasuryBudgetCategory" (
    "budgetId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryBudgetCategory_pkey" PRIMARY KEY ("budgetId","categoryId")
);

CREATE TABLE "InvoiceCategory" (
    "profileId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "InvoiceCategory_pkey" PRIMARY KEY ("profileId","categoryId")
);

CREATE TABLE "CreditNoteCategory" (
    "profileId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "CreditNoteCategory_pkey" PRIMARY KEY ("profileId","categoryId")
);

-- The links, each with the workspace of its item.
INSERT INTO "CalendarEventCategory" ("eventId", "categoryId", "workspaceId")
SELECT l."A", l."B", i."workspaceId" FROM "_CalendarEventCategories" l JOIN "CalendarEvent" i ON i."id" = l."A";

INSERT INTO "TaskCategory" ("taskId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_TaskCategories" l JOIN "Task" i ON i."id" = l."B";

INSERT INTO "RoutineCategory" ("routineId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_RoutineCategories" l JOIN "Routine" i ON i."id" = l."B";

INSERT INTO "ProjectCategory" ("projectId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ProjectCategories" l JOIN "Project" i ON i."id" = l."B";

INSERT INTO "ListCategory" ("listId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_ListCategories" l JOIN "List" i ON i."id" = l."B";

INSERT INTO "TreasuryEntryCategory" ("entryId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_TreasuryEntryCategories" l JOIN "TreasuryEntry" i ON i."id" = l."B";

INSERT INTO "TreasuryLineCategory" ("lineId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_TreasuryLineCategories" l JOIN "TreasuryEntryLine" i ON i."id" = l."B";

INSERT INTO "TreasuryBudgetCategory" ("budgetId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_TreasuryBudgetCategories" l JOIN "TreasuryBudget" i ON i."id" = l."B";

INSERT INTO "InvoiceCategory" ("profileId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_InvoiceCategories" l JOIN "CompanyProfile" i ON i."id" = l."B";

INSERT INTO "CreditNoteCategory" ("profileId", "categoryId", "workspaceId")
SELECT l."B", l."A", i."workspaceId" FROM "_CreditNoteCategories" l JOIN "CompanyProfile" i ON i."id" = l."B";

-- DropTable
DROP TABLE "_CalendarEventCategories";
DROP TABLE "_TaskCategories";
DROP TABLE "_RoutineCategories";
DROP TABLE "_ProjectCategories";
DROP TABLE "_ListCategories";
DROP TABLE "_TreasuryEntryCategories";
DROP TABLE "_TreasuryLineCategories";
DROP TABLE "_TreasuryBudgetCategories";
DROP TABLE "_InvoiceCategories";
DROP TABLE "_CreditNoteCategories";

-- CreateIndex
CREATE INDEX "CalendarEventCategory_categoryId_idx" ON "CalendarEventCategory"("categoryId");
CREATE INDEX "CalendarEventCategory_workspaceId_idx" ON "CalendarEventCategory"("workspaceId");
CREATE INDEX "TaskCategory_categoryId_idx" ON "TaskCategory"("categoryId");
CREATE INDEX "TaskCategory_workspaceId_idx" ON "TaskCategory"("workspaceId");
CREATE INDEX "RoutineCategory_categoryId_idx" ON "RoutineCategory"("categoryId");
CREATE INDEX "RoutineCategory_workspaceId_idx" ON "RoutineCategory"("workspaceId");
CREATE INDEX "ProjectCategory_categoryId_idx" ON "ProjectCategory"("categoryId");
CREATE INDEX "ProjectCategory_workspaceId_idx" ON "ProjectCategory"("workspaceId");
CREATE INDEX "ListCategory_categoryId_idx" ON "ListCategory"("categoryId");
CREATE INDEX "ListCategory_workspaceId_idx" ON "ListCategory"("workspaceId");
CREATE INDEX "TreasuryEntryCategory_categoryId_idx" ON "TreasuryEntryCategory"("categoryId");
CREATE INDEX "TreasuryEntryCategory_workspaceId_idx" ON "TreasuryEntryCategory"("workspaceId");
CREATE INDEX "TreasuryLineCategory_categoryId_idx" ON "TreasuryLineCategory"("categoryId");
CREATE INDEX "TreasuryLineCategory_workspaceId_idx" ON "TreasuryLineCategory"("workspaceId");
CREATE INDEX "TreasuryBudgetCategory_categoryId_idx" ON "TreasuryBudgetCategory"("categoryId");
CREATE INDEX "TreasuryBudgetCategory_workspaceId_idx" ON "TreasuryBudgetCategory"("workspaceId");
CREATE INDEX "InvoiceCategory_categoryId_idx" ON "InvoiceCategory"("categoryId");
CREATE INDEX "InvoiceCategory_workspaceId_idx" ON "InvoiceCategory"("workspaceId");
CREATE INDEX "CreditNoteCategory_categoryId_idx" ON "CreditNoteCategory"("categoryId");
CREATE INDEX "CreditNoteCategory_workspaceId_idx" ON "CreditNoteCategory"("workspaceId");
CREATE UNIQUE INDEX "CompanyProfile_id_workspaceId_key" ON "CompanyProfile"("id", "workspaceId");

-- AddForeignKey
ALTER TABLE "CalendarEventCategory" ADD CONSTRAINT "CalendarEventCategory_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventCategory" ADD CONSTRAINT "CalendarEventCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarEventCategory" ADD CONSTRAINT "CalendarEventCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskCategory" ADD CONSTRAINT "TaskCategory_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskCategory" ADD CONSTRAINT "TaskCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskCategory" ADD CONSTRAINT "TaskCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineCategory" ADD CONSTRAINT "RoutineCategory_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineCategory" ADD CONSTRAINT "RoutineCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutineCategory" ADD CONSTRAINT "RoutineCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectCategory" ADD CONSTRAINT "ProjectCategory_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectCategory" ADD CONSTRAINT "ProjectCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectCategory" ADD CONSTRAINT "ProjectCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListCategory" ADD CONSTRAINT "ListCategory_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListCategory" ADD CONSTRAINT "ListCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListCategory" ADD CONSTRAINT "ListCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntryCategory" ADD CONSTRAINT "TreasuryEntryCategory_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntryCategory" ADD CONSTRAINT "TreasuryEntryCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntryCategory" ADD CONSTRAINT "TreasuryEntryCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryLineCategory" ADD CONSTRAINT "TreasuryLineCategory_lineId_workspaceId_fkey" FOREIGN KEY ("lineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryLineCategory" ADD CONSTRAINT "TreasuryLineCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryLineCategory" ADD CONSTRAINT "TreasuryLineCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryBudgetCategory" ADD CONSTRAINT "TreasuryBudgetCategory_budgetId_workspaceId_fkey" FOREIGN KEY ("budgetId", "workspaceId") REFERENCES "TreasuryBudget"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryBudgetCategory" ADD CONSTRAINT "TreasuryBudgetCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryBudgetCategory" ADD CONSTRAINT "TreasuryBudgetCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceCategory" ADD CONSTRAINT "InvoiceCategory_profileId_workspaceId_fkey" FOREIGN KEY ("profileId", "workspaceId") REFERENCES "CompanyProfile"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceCategory" ADD CONSTRAINT "InvoiceCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceCategory" ADD CONSTRAINT "InvoiceCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNoteCategory" ADD CONSTRAINT "CreditNoteCategory_profileId_workspaceId_fkey" FOREIGN KEY ("profileId", "workspaceId") REFERENCES "CompanyProfile"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNoteCategory" ADD CONSTRAINT "CreditNoteCategory_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNoteCategory" ADD CONSTRAINT "CreditNoteCategory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
