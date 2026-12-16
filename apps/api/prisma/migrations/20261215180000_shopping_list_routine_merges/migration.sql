-- Links of shopping lists with occurrences of routines that a merge dropped (the list had a link with the occurrence of
-- the day it went to), kept to be made again when the merge is undone.
CREATE TABLE "ShoppingListRoutineMerge" (
    "id" TEXT NOT NULL,
    "routineId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "shoppingListId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingListRoutineMerge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShoppingListRoutineMerge_routineId_date_shoppingListId_key" ON "ShoppingListRoutineMerge"("routineId", "date", "shoppingListId");
CREATE INDEX "ShoppingListRoutineMerge_shoppingListId_idx" ON "ShoppingListRoutineMerge"("shoppingListId");
CREATE INDEX "ShoppingListRoutineMerge_workspaceId_idx" ON "ShoppingListRoutineMerge"("workspaceId");

ALTER TABLE "ShoppingListRoutineMerge" ADD CONSTRAINT "ShoppingListRoutineMerge_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingListRoutineMerge" ADD CONSTRAINT "ShoppingListRoutineMerge_shoppingListId_fkey" FOREIGN KEY ("shoppingListId") REFERENCES "ShoppingList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingListRoutineMerge" ADD CONSTRAINT "ShoppingListRoutineMerge_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
