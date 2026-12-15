-- A shopping list and an order get a project of their own (set by hand; deleted with the project: none).
ALTER TABLE "ShoppingList" ADD COLUMN "projectId" TEXT;
ALTER TABLE "ShoppingOrder" ADD COLUMN "projectId" TEXT;

CREATE INDEX "ShoppingList_projectId_idx" ON "ShoppingList"("projectId");
CREATE INDEX "ShoppingOrder_projectId_idx" ON "ShoppingOrder"("projectId");

ALTER TABLE "ShoppingList" ADD CONSTRAINT "ShoppingList_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Occurrences of routines a shopping list is for, each by the day that identifies it.
CREATE TABLE "ShoppingListRoutine" (
    "id" TEXT NOT NULL,
    "shoppingListId" TEXT NOT NULL,
    "routineId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingListRoutine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShoppingListRoutine_shoppingListId_routineId_date_key" ON "ShoppingListRoutine"("shoppingListId", "routineId", "date");
CREATE INDEX "ShoppingListRoutine_routineId_idx" ON "ShoppingListRoutine"("routineId");
CREATE INDEX "ShoppingListRoutine_workspaceId_idx" ON "ShoppingListRoutine"("workspaceId");

ALTER TABLE "ShoppingListRoutine" ADD CONSTRAINT "ShoppingListRoutine_shoppingListId_fkey" FOREIGN KEY ("shoppingListId") REFERENCES "ShoppingList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingListRoutine" ADD CONSTRAINT "ShoppingListRoutine_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingListRoutine" ADD CONSTRAINT "ShoppingListRoutine_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A list whose tasks all belong to one same project is put in that project; the others stay without one.
UPDATE "ShoppingList" l
SET "projectId" = t."projectId"
FROM (
    SELECT st."A" AS "listId", MIN(task."projectId") AS "projectId"
    FROM "_ShoppingListTasks" st
    JOIN "Task" task ON task."id" = st."B"
    GROUP BY st."A"
    HAVING COUNT(*) = COUNT(task."projectId") AND COUNT(DISTINCT task."projectId") = 1
) t
WHERE l."id" = t."listId";
