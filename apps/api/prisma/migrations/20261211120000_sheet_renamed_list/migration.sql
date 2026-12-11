-- The reusable list (« Liste » on screen) takes the name `List` in the database too: its tables, columns, keys,
-- indexes and checks named after `Sheet` are renamed (`Sheet` → `List`, `SheetItem` → `ListItem`, `SheetLink` →
-- `ListLink`, `SheetCategory` → `ListCategory`, `sheetId` → `listId`, `childSheetId` → `childListId`,
-- `Comment.sheetItemId` → `listItemId`, the join tables `_Sheet…` → `_List…`), every row kept as it is. The join
-- table of its saved timers is made again as `_ListSavedCountdowns`: its two columns change places (`A` is now the
-- list, `B` the saved timer), each link copied. The values stored that name the old notion move to the new names:
-- - the saved views of its tables (`sheets` → `lists`, `sheet-items` → `list-items`) and their column defaults;
-- - the column of the lists in the tables of the items of a shopping list or an order (`sheets` → `lists`: column
--   order, hidden columns, widths, sorts, grouping, footer, filter conditions) in their saved views and column
--   defaults;
-- - the page of a list (`/sheets/…` → `/lists/…`) that timers and their rings link to.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (rows of each table renamed, rows pointing to a list, and values to convert; each
-- count is the same afterwards under the new names):
--   SELECT
--     (SELECT count(*) FROM "Sheet") AS lists,
--     (SELECT count(*) FROM "SheetItem") AS list_items,
--     (SELECT count(*) FROM "SheetLink") AS list_links,
--     (SELECT count(*) FROM "SheetCategory") AS list_categories,
--     (SELECT count(*) FROM "_SheetCategories") AS list_category_links,
--     (SELECT count(*) FROM "_SheetItemMembers") AS list_item_members,
--     (SELECT count(*) FROM "_SheetItemRelations") AS list_item_relations,
--     (SELECT count(*) FROM "_SheetSavedCountdowns") AS list_saved_timers,
--     (SELECT count(*) FROM "SheetItem" WHERE "childSheetId" IS NOT NULL) AS lists_in_lists,
--     (SELECT count(*) FROM "ShoppingItemSource" WHERE "sheetId" IS NOT NULL) AS shopping_shares,
--     (SELECT count(*) FROM "ChecklistItemSource" WHERE "sheetId" IS NOT NULL) AS checklist_shares,
--     (SELECT count(*) FROM "StockMovement" WHERE "sheetId" IS NOT NULL) AS stock_movements,
--     (SELECT count(*) FROM "Countdown" WHERE "sheetId" IS NOT NULL) AS timers,
--     (SELECT count(*) FROM "Comment" WHERE "sheetItemId" IS NOT NULL) AS comments,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('sheets', 'sheet-items')) AS list_views,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('lists', 'list-items')) AS list_views_taken,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object' AND ("tableColumns" ? 'sheets' OR "tableColumns" ? 'sheet-items')) AS list_column_defaults,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object' AND ("tableColumns" ? 'lists' OR "tableColumns" ? 'list-items')) AS list_column_defaults_taken,
--     (SELECT count(*) FROM "TaskView" WHERE (("kind" = 'TABLE' AND "tableKey" IN ('shopping-list', 'shopping-order')) OR "kind" = 'SHOPPING_LISTS')
--        AND "config"::text LIKE '%"sheets"%') AS shopping_views_with_list_column,
--     (SELECT count(*) FROM "Workspace" WHERE ("tableColumns" -> 'shopping-list')::text LIKE '%"sheets"%'
--        OR ("tableColumns" -> 'shopping-order')::text LIKE '%"sheets"%') AS shopping_column_defaults_with_list_column,
--     (SELECT count(*) FROM "Countdown" WHERE "path" ~ '^/sheets(/|$)') AS timer_paths,
--     (SELECT count(*) FROM "AlarmRing" WHERE "path" ~ '^/sheets(/|$)') AS ring_paths;

BEGIN;

-- Tables.
ALTER TABLE "SheetCategory" RENAME TO "ListCategory";
ALTER TABLE "Sheet" RENAME TO "List";
ALTER TABLE "SheetItem" RENAME TO "ListItem";
ALTER TABLE "SheetLink" RENAME TO "ListLink";
ALTER TABLE "_SheetItemMembers" RENAME TO "_ListItemMembers";
ALTER TABLE "_SheetCategories" RENAME TO "_ListCategories";
ALTER TABLE "_SheetItemRelations" RENAME TO "_ListItemRelations";

-- Columns.
ALTER TABLE "Countdown" RENAME COLUMN "sheetId" TO "listId";
ALTER TABLE "Comment" RENAME COLUMN "sheetItemId" TO "listItemId";
ALTER TABLE "StockMovement" RENAME COLUMN "sheetId" TO "listId";
ALTER TABLE "ListItem" RENAME COLUMN "sheetId" TO "listId";
ALTER TABLE "ListItem" RENAME COLUMN "childSheetId" TO "childListId";
ALTER TABLE "ShoppingItemSource" RENAME COLUMN "sheetId" TO "listId";
ALTER TABLE "ChecklistItemSource" RENAME COLUMN "sheetId" TO "listId";
ALTER TABLE "ListLink" RENAME COLUMN "sheetId" TO "listId";

-- Primary keys, foreign keys and checks.
ALTER TABLE "ListCategory" RENAME CONSTRAINT "SheetCategory_pkey" TO "ListCategory_pkey";
ALTER TABLE "List" RENAME CONSTRAINT "Sheet_pkey" TO "List_pkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_pkey" TO "ListItem_pkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_pkey" TO "ListLink_pkey";
ALTER TABLE "_ListItemMembers" RENAME CONSTRAINT "_SheetItemMembers_AB_pkey" TO "_ListItemMembers_AB_pkey";
ALTER TABLE "_ListCategories" RENAME CONSTRAINT "_SheetCategories_AB_pkey" TO "_ListCategories_AB_pkey";
ALTER TABLE "_ListItemRelations" RENAME CONSTRAINT "_SheetItemRelations_AB_pkey" TO "_ListItemRelations_AB_pkey";
ALTER TABLE "Comment" RENAME CONSTRAINT "Comment_sheetItemId_fkey" TO "Comment_listItemId_fkey";
ALTER TABLE "StockMovement" RENAME CONSTRAINT "StockMovement_sheetId_fkey" TO "StockMovement_listId_fkey";
ALTER TABLE "ListCategory" RENAME CONSTRAINT "SheetCategory_iconId_fkey" TO "ListCategory_iconId_fkey";
ALTER TABLE "ListCategory" RENAME CONSTRAINT "SheetCategory_workspaceId_fkey" TO "ListCategory_workspaceId_fkey";
ALTER TABLE "List" RENAME CONSTRAINT "Sheet_iconId_fkey" TO "List_iconId_fkey";
ALTER TABLE "List" RENAME CONSTRAINT "Sheet_projectId_fkey" TO "List_projectId_fkey";
ALTER TABLE "List" RENAME CONSTRAINT "Sheet_workspaceId_fkey" TO "List_workspaceId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_sheetId_fkey" TO "ListItem_listId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_productId_fkey" TO "ListItem_productId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_childSheetId_fkey" TO "ListItem_childListId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_categoryId_fkey" TO "ListItem_categoryId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_unitId_fkey" TO "ListItem_unitId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_storeId_fkey" TO "ListItem_storeId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_storageId_fkey" TO "ListItem_storageId_fkey";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_workspaceId_fkey" TO "ListItem_workspaceId_fkey";
ALTER TABLE "ShoppingItemSource" RENAME CONSTRAINT "ShoppingItemSource_sheetId_fkey" TO "ShoppingItemSource_listId_fkey";
ALTER TABLE "ChecklistItemSource" RENAME CONSTRAINT "ChecklistItemSource_sheetId_fkey" TO "ChecklistItemSource_listId_fkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_sheetId_fkey" TO "ListLink_listId_fkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_routineId_fkey" TO "ListLink_routineId_fkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_eventId_fkey" TO "ListLink_eventId_fkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_taskId_fkey" TO "ListLink_taskId_fkey";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_workspaceId_fkey" TO "ListLink_workspaceId_fkey";
ALTER TABLE "_ListItemMembers" RENAME CONSTRAINT "_SheetItemMembers_A_fkey" TO "_ListItemMembers_A_fkey";
ALTER TABLE "_ListItemMembers" RENAME CONSTRAINT "_SheetItemMembers_B_fkey" TO "_ListItemMembers_B_fkey";
ALTER TABLE "_ListCategories" RENAME CONSTRAINT "_SheetCategories_A_fkey" TO "_ListCategories_A_fkey";
ALTER TABLE "_ListCategories" RENAME CONSTRAINT "_SheetCategories_B_fkey" TO "_ListCategories_B_fkey";
ALTER TABLE "_ListItemRelations" RENAME CONSTRAINT "_SheetItemRelations_A_fkey" TO "_ListItemRelations_A_fkey";
ALTER TABLE "_ListItemRelations" RENAME CONSTRAINT "_SheetItemRelations_B_fkey" TO "_ListItemRelations_B_fkey";
ALTER TABLE "List" RENAME CONSTRAINT "Sheet_portions_check" TO "List_portions_check";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_one_target_check" TO "ListItem_one_target_check";
ALTER TABLE "ListItem" RENAME CONSTRAINT "SheetItem_not_itself_check" TO "ListItem_not_itself_check";
ALTER TABLE "ListLink" RENAME CONSTRAINT "SheetLink_one_target_check" TO "ListLink_one_target_check";

-- Indexes.
ALTER INDEX "Comment_sheetItemId_idx" RENAME TO "Comment_listItemId_idx";
ALTER INDEX "StockMovement_sheetId_idx" RENAME TO "StockMovement_listId_idx";
ALTER INDEX "SheetCategory_workspaceId_idx" RENAME TO "ListCategory_workspaceId_idx";
ALTER INDEX "SheetCategory_workspaceId_label_key" RENAME TO "ListCategory_workspaceId_label_key";
ALTER INDEX "Sheet_projectId_idx" RENAME TO "List_projectId_idx";
ALTER INDEX "Sheet_workspaceId_idx" RENAME TO "List_workspaceId_idx";
ALTER INDEX "SheetItem_sheetId_idx" RENAME TO "ListItem_listId_idx";
ALTER INDEX "SheetItem_childSheetId_idx" RENAME TO "ListItem_childListId_idx";
ALTER INDEX "SheetItem_productId_idx" RENAME TO "ListItem_productId_idx";
ALTER INDEX "SheetItem_categoryId_idx" RENAME TO "ListItem_categoryId_idx";
ALTER INDEX "SheetItem_unitId_idx" RENAME TO "ListItem_unitId_idx";
ALTER INDEX "SheetItem_workspaceId_idx" RENAME TO "ListItem_workspaceId_idx";
ALTER INDEX "ShoppingItemSource_sheetId_idx" RENAME TO "ShoppingItemSource_listId_idx";
ALTER INDEX "ShoppingItemSource_itemId_sheetId_key" RENAME TO "ShoppingItemSource_itemId_listId_key";
ALTER INDEX "ChecklistItemSource_sheetId_idx" RENAME TO "ChecklistItemSource_listId_idx";
ALTER INDEX "ChecklistItemSource_itemId_sheetId_key" RENAME TO "ChecklistItemSource_itemId_listId_key";
ALTER INDEX "SheetLink_sheetId_idx" RENAME TO "ListLink_listId_idx";
ALTER INDEX "SheetLink_routineId_idx" RENAME TO "ListLink_routineId_idx";
ALTER INDEX "SheetLink_eventId_idx" RENAME TO "ListLink_eventId_idx";
ALTER INDEX "SheetLink_taskId_idx" RENAME TO "ListLink_taskId_idx";
ALTER INDEX "SheetLink_workspaceId_idx" RENAME TO "ListLink_workspaceId_idx";
ALTER INDEX "_SheetItemMembers_B_index" RENAME TO "_ListItemMembers_B_index";
ALTER INDEX "_SheetCategories_B_index" RENAME TO "_ListCategories_B_index";
ALTER INDEX "_SheetItemRelations_B_index" RENAME TO "_ListItemRelations_B_index";

-- The join table of the saved timers of the lists, its columns in the order of the new names (`A`: the list).
CREATE TABLE "_ListSavedCountdowns" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ListSavedCountdowns_AB_pkey" PRIMARY KEY ("A","B")
);
INSERT INTO "_ListSavedCountdowns" ("A", "B") SELECT "B", "A" FROM "_SheetSavedCountdowns";
DROP TABLE "_SheetSavedCountdowns";
CREATE INDEX "_ListSavedCountdowns_B_index" ON "_ListSavedCountdowns"("B");
ALTER TABLE "_ListSavedCountdowns" ADD CONSTRAINT "_ListSavedCountdowns_A_fkey" FOREIGN KEY ("A") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ListSavedCountdowns" ADD CONSTRAINT "_ListSavedCountdowns_B_fkey" FOREIGN KEY ("B") REFERENCES "SavedCountdown"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The saved views and the column defaults of the tables of the lists take their new keys (a workspace already
-- holding column defaults under a new key keeps them, its old ones left as they are: counted by the check query).
UPDATE "TaskView" SET "tableKey" = 'lists' WHERE "kind" = 'TABLE' AND "tableKey" = 'sheets';
UPDATE "TaskView" SET "tableKey" = 'list-items' WHERE "kind" = 'TABLE' AND "tableKey" = 'sheet-items';
UPDATE "Workspace"
SET "tableColumns" = ("tableColumns" - 'sheets') || jsonb_build_object('lists', "tableColumns" -> 'sheets')
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'sheets' AND NOT "tableColumns" ? 'lists';
UPDATE "Workspace"
SET "tableColumns" = ("tableColumns" - 'sheet-items') || jsonb_build_object('list-items', "tableColumns" -> 'sheet-items')
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'sheet-items' AND NOT "tableColumns" ? 'list-items';

-- In the tables of the items of a shopping list or an order, the column of the lists is `lists` wherever a column
-- id is kept: their saved views (column order, hidden columns, widths, sorts, grouping, footer, filter conditions)
-- and their column defaults.

-- The id itself, the new one for the old one.
CREATE FUNCTION pg_temp.renamed_id(id jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN id = to_jsonb(old_id) THEN to_jsonb(new_id) ELSE id END
$$;

-- An array of ids, the old one renamed, in the same order (as it is when not an array).
CREATE FUNCTION pg_temp.renamed_ids(ids jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(ids) = 'array' THEN (SELECT COALESCE(jsonb_agg(pg_temp.renamed_id(element, old_id, new_id) ORDER BY position), '[]'::jsonb) FROM jsonb_array_elements(ids) WITH ORDINALITY AS t(element, position))
    ELSE ids
  END
$$;

-- An object keyed by column, the old key renamed (as it is without that key).
CREATE FUNCTION pg_temp.renamed_key(item jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(item) = 'object' AND item ? old_id THEN (item - old_id) || jsonb_build_object(new_id, item -> old_id) ELSE item END
$$;

-- An array of sorts ({ id, desc }), the old id renamed, in the same order.
CREATE FUNCTION pg_temp.renamed_sorts(sorts jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(sorts) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(element) = 'object' AND element ? 'id' THEN jsonb_set(element, '{id}', pg_temp.renamed_id(element -> 'id', old_id, new_id)) ELSE element END ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(sorts) WITH ORDINALITY AS t(element, position)
    )
    ELSE sorts
  END
$$;

-- A filter group or condition, the old id renamed in the field of every condition, at any depth.
CREATE FUNCTION pg_temp.renamed_filter(node jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) <> 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.renamed_filter(child, old_id, new_id) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node ? 'field' THEN
    RETURN jsonb_set(node, '{field}', pg_temp.renamed_id(node -> 'field', old_id, new_id));
  END IF;
  RETURN node;
END
$$;

-- A saved view (or a column layout) with a column id renamed wherever a column id is kept.
CREATE FUNCTION pg_temp.with_column(config jsonb, old_id text, new_id text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
BEGIN
  IF jsonb_typeof(config) <> 'object' THEN
    RETURN config;
  END IF;
  IF result ? 'columnOrder' THEN result := jsonb_set(result, '{columnOrder}', pg_temp.renamed_ids(result -> 'columnOrder', old_id, new_id)); END IF;
  IF result ? 'hiddenColumns' THEN result := jsonb_set(result, '{hiddenColumns}', pg_temp.renamed_ids(result -> 'hiddenColumns', old_id, new_id)); END IF;
  IF result ? 'columnSizing' THEN result := jsonb_set(result, '{columnSizing}', pg_temp.renamed_key(result -> 'columnSizing', old_id, new_id)); END IF;
  IF result ? 'footer' THEN result := jsonb_set(result, '{footer}', pg_temp.renamed_key(result -> 'footer', old_id, new_id)); END IF;
  IF result ? 'sorting' THEN result := jsonb_set(result, '{sorting}', pg_temp.renamed_sorts(result -> 'sorting', old_id, new_id)); END IF;
  IF result ? 'groupBy' THEN result := jsonb_set(result, '{groupBy}', pg_temp.renamed_id(result -> 'groupBy', old_id, new_id)); END IF;
  IF result ? 'filter' THEN result := jsonb_set(result, '{filter}', pg_temp.renamed_filter(result -> 'filter', old_id, new_id)); END IF;
  RETURN result;
END
$$;

UPDATE "TaskView" SET "config" = pg_temp.with_column("config", 'sheets', 'lists')
WHERE (("kind" = 'TABLE' AND "tableKey" IN ('shopping-list', 'shopping-order')) OR "kind" = 'SHOPPING_LISTS')
  AND "config" <> pg_temp.with_column("config", 'sheets', 'lists');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-list}', pg_temp.with_column("tableColumns" -> 'shopping-list', 'sheets', 'lists'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-list'
  AND "tableColumns" -> 'shopping-list' <> pg_temp.with_column("tableColumns" -> 'shopping-list', 'sheets', 'lists');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-order}', pg_temp.with_column("tableColumns" -> 'shopping-order', 'sheets', 'lists'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-order'
  AND "tableColumns" -> 'shopping-order' <> pg_temp.with_column("tableColumns" -> 'shopping-order', 'sheets', 'lists');

DROP FUNCTION pg_temp.with_column(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_filter(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_sorts(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_key(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_ids(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_id(jsonb, text, text);

-- The page of a list that timers and their rings link to.
UPDATE "Countdown" SET "path" = regexp_replace("path", '^/sheets(/|$)', '/lists\1') WHERE "path" ~ '^/sheets(/|$)';
UPDATE "AlarmRing" SET "path" = regexp_replace("path", '^/sheets(/|$)', '/lists\1') WHERE "path" ~ '^/sheets(/|$)';

COMMIT;
