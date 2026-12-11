-- `listId` names only the reusable list (« Liste ») in the database: the columns naming another kind of list take its
-- name, every row kept as it is.
-- - `ChecklistItem.listId` (its checklist, « Liste à cocher ») → `checklistId`;
-- - `ShoppingItem.listId` and `ShoppingOrder.listId` (their shopping list, « Liste d’achats ») → `shoppingListId`;
-- their foreign keys and indexes take the names of the new columns; the checks that read them
-- (`ShoppingItem_holder_check`, `ShoppingOrder_holder_check`, `ShoppingOrder_archived_without_list_check`) follow the
-- rename by themselves and keep their names. The column of the shopping list in the table of all the orders
-- (`list` → `shoppingList`) takes its new id wherever a column id is kept: its saved views (column order, hidden
-- columns, widths, sorts, grouping, footer, filter conditions) and its column defaults.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (rows pointing to each kind of list, and values to convert; the first three counts
-- are the same afterwards under the new names, the last two then 0 unless a filter of those views looks for the word
-- « list »):
--   SELECT
--     (SELECT count(*) FROM "ChecklistItem") AS checklist_items,
--     (SELECT count(*) FROM "ShoppingItem" WHERE "listId" IS NOT NULL) AS shopping_list_items,
--     (SELECT count(*) FROM "ShoppingOrder" WHERE "listId" IS NOT NULL) AS shopping_list_orders,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-orders'
--        AND "config"::text LIKE '%"list"%') AS order_views_with_list_column,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object'
--        AND ("tableColumns" -> 'shopping-orders')::text LIKE '%"list"%') AS order_column_defaults_with_list_column;

BEGIN;

-- Columns.
ALTER TABLE "ChecklistItem" RENAME COLUMN "listId" TO "checklistId";
ALTER TABLE "ShoppingItem" RENAME COLUMN "listId" TO "shoppingListId";
ALTER TABLE "ShoppingOrder" RENAME COLUMN "listId" TO "shoppingListId";

-- Foreign keys.
ALTER TABLE "ChecklistItem" RENAME CONSTRAINT "ChecklistItem_listId_fkey" TO "ChecklistItem_checklistId_fkey";
ALTER TABLE "ShoppingItem" RENAME CONSTRAINT "ShoppingItem_listId_fkey" TO "ShoppingItem_shoppingListId_fkey";
ALTER TABLE "ShoppingOrder" RENAME CONSTRAINT "ShoppingOrder_listId_fkey" TO "ShoppingOrder_shoppingListId_fkey";

-- Indexes.
ALTER INDEX "ChecklistItem_listId_idx" RENAME TO "ChecklistItem_checklistId_idx";
ALTER INDEX "ShoppingItem_listId_idx" RENAME TO "ShoppingItem_shoppingListId_idx";
ALTER INDEX "ShoppingOrder_listId_idx" RENAME TO "ShoppingOrder_shoppingListId_idx";

-- In the table of all the orders, the column of the shopping list is `shoppingList` wherever a column id is kept: its
-- saved views and its column defaults.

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

UPDATE "TaskView" SET "config" = pg_temp.with_column("config", 'list', 'shoppingList')
WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-orders'
  AND "config" <> pg_temp.with_column("config", 'list', 'shoppingList');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-orders}', pg_temp.with_column("tableColumns" -> 'shopping-orders', 'list', 'shoppingList'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-orders'
  AND "tableColumns" -> 'shopping-orders' <> pg_temp.with_column("tableColumns" -> 'shopping-orders', 'list', 'shoppingList');

DROP FUNCTION pg_temp.with_column(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_filter(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_sorts(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_key(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_ids(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_id(jsonb, text, text);

COMMIT;
