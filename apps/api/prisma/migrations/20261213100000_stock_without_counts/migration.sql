-- The stock is entered lot by lot, without inventories: the movements of the inventories (kind `COUNT`, « Comptage »)
-- become corrections (`CORRECTION`), their quantity, lot, place and date unchanged; one without note takes the
-- inventory it was in as note (« Comptage », followed by the description of that inventory when it had one). The
-- inventories (`StockCount`) and the link of a movement to one (`countId`) are dropped; the kind `COUNT` leaves the type
-- of the kinds (PostgreSQL 9.6 cannot remove a value from an enum: a new type without it replaces the old one). No lot
-- changes: the quantities in stock stay as they are.
-- A product no longer has a quantity nor a date of its own (those of its lots and of the items made from it): its
-- columns `quantity` and `expiresAt` are dropped. Any product may be marked missing by hand, renewed regularly or
-- occasional, followed in stock or not: the check `ShoppingProduct_manual_missing_check` is dropped (no row changes).
-- The saved views and the column defaults of the tables follow their columns: the stock (a row per lot) names
-- « Date de péremption » `expiresAt` (`expiry` before) and has no « Lots » (`lots`) nor « Unité » (`unit`) column any
-- more; the products have no « Quantité » (`quantity`) nor « Date de péremption » (`expiresAt`) column; a column gone
-- leaves the order, the hidden columns, the widths, the footer, the sorts, the grouping and the filter conditions
-- where it was. The saved views of the tables gone (the lots of a product `stock-lots`, the inventories `stock-counts`,
-- an inventory being made `stock-count`) are deleted, with their column defaults.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (inventories, movements of inventories, those of them without note, products with a
-- quantity or a date of their own, which are lost):
--   SELECT
--     (SELECT count(*) FROM "StockCount") AS inventories,
--     (SELECT count(*) FROM "StockMovement" WHERE "kind" = 'COUNT') AS count_movements,
--     (SELECT count(*) FROM "StockMovement" WHERE "kind" = 'COUNT' AND "note" IS NULL) AS count_movements_without_note,
--     (SELECT count(*) FROM "ShoppingProduct" WHERE "quantity" IS NOT NULL) AS products_with_quantity,
--     (SELECT count(*) FROM "ShoppingProduct" WHERE "expiresAt" IS NOT NULL) AS products_with_date,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('stock-lots', 'stock-counts', 'stock-count')) AS views_of_tables_gone,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'stock'
--        AND ("config"::text LIKE '%"expiry"%' OR "config"::text LIKE '%"lots"%' OR "config"::text LIKE '%"unit"%')) AS stock_views_to_change,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-products'
--        AND ("config"::text LIKE '%"quantity"%' OR "config"::text LIKE '%"expiresAt"%')) AS product_views_to_change,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object'
--        AND ("tableColumns" ? 'stock' OR "tableColumns" ? 'shopping-products' OR "tableColumns" ? 'stock-lots'
--             OR "tableColumns" ? 'stock-counts' OR "tableColumns" ? 'stock-count')) AS workspaces_with_column_defaults;

BEGIN;

-- The movements of the inventories become corrections, the inventory they were in kept in their note.
UPDATE "StockMovement" m
SET "note" = CASE WHEN btrim(coalesce(c."note", '')) = '' THEN 'Comptage' ELSE 'Comptage : ' || c."note" END
FROM "StockCount" c
WHERE m."countId" = c."id" AND m."note" IS NULL;
UPDATE "StockMovement" SET "note" = 'Comptage' WHERE "kind" = 'COUNT' AND "note" IS NULL;

-- The origin of a movement: an item of a shopping list, a list or an item of a checklist, one at most.
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_one_origin_check";
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_countId_fkey";
DROP INDEX "StockMovement_countId_idx";
ALTER TABLE "StockMovement" DROP COLUMN "countId";
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_one_origin_check" CHECK (num_nonnulls("shoppingItemId", "listId", "checklistItemId") <= 1);
DROP TABLE "StockCount";

-- The kinds of movements without `COUNT`.
CREATE TYPE "StockMovementKind_new" AS ENUM ('PURCHASE', 'CONSUMPTION', 'LOSS', 'CORRECTION', 'RETURN');
ALTER TABLE "StockMovement" ALTER COLUMN "kind" TYPE "StockMovementKind_new"
  USING (CASE WHEN "kind"::text = 'COUNT' THEN 'CORRECTION' ELSE "kind"::text END)::"StockMovementKind_new";
DROP TYPE "StockMovementKind";
ALTER TYPE "StockMovementKind_new" RENAME TO "StockMovementKind";

-- A product: no quantity nor date of its own; « Manque » by hand on any product.
ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_manual_missing_check";
ALTER TABLE "ShoppingProduct" DROP COLUMN "quantity", DROP COLUMN "expiresAt";

-- Saved views and column defaults ------------------------------------------------------------------------------------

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

-- An array of ids without one, in the same order (as it is when not an array).
CREATE FUNCTION pg_temp.without_id(ids jsonb, gone text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(ids) = 'array' THEN (SELECT COALESCE(jsonb_agg(element ORDER BY position), '[]'::jsonb) FROM jsonb_array_elements(ids) WITH ORDINALITY AS t(element, position) WHERE element <> to_jsonb(gone))
    ELSE ids
  END
$$;

-- An array of sorts ({ id, desc }) without those of a column, in the same order.
CREATE FUNCTION pg_temp.without_sort(sorts jsonb, gone text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(sorts) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(element ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(sorts) WITH ORDINALITY AS t(element, position)
      WHERE NOT (jsonb_typeof(element) = 'object' AND element -> 'id' = to_jsonb(gone))
    )
    ELSE sorts
  END
$$;

-- A filter group without the conditions on a column, at any depth (a condition on it alone: null).
CREATE FUNCTION pg_temp.without_filter(node jsonb, gone text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) <> 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(kept ORDER BY position), '[]'::jsonb)
      FROM (SELECT pg_temp.without_filter(child, gone) AS kept, position FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)) AS children
      WHERE kept IS NOT NULL
    ));
  END IF;
  IF node -> 'field' = to_jsonb(gone) THEN
    RETURN NULL;
  END IF;
  RETURN node;
END
$$;

-- A saved view (or a column layout) without a column, wherever a column id is kept.
CREATE FUNCTION pg_temp.without_column(config jsonb, gone text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
  kept_filter jsonb;
BEGIN
  IF jsonb_typeof(config) <> 'object' THEN
    RETURN config;
  END IF;
  IF result ? 'columnOrder' THEN result := jsonb_set(result, '{columnOrder}', pg_temp.without_id(result -> 'columnOrder', gone)); END IF;
  IF result ? 'hiddenColumns' THEN result := jsonb_set(result, '{hiddenColumns}', pg_temp.without_id(result -> 'hiddenColumns', gone)); END IF;
  IF jsonb_typeof(result -> 'columnSizing') = 'object' THEN result := jsonb_set(result, '{columnSizing}', (result -> 'columnSizing') - gone); END IF;
  IF jsonb_typeof(result -> 'footer') = 'object' THEN result := jsonb_set(result, '{footer}', (result -> 'footer') - gone); END IF;
  IF result ? 'sorting' THEN result := jsonb_set(result, '{sorting}', pg_temp.without_sort(result -> 'sorting', gone)); END IF;
  IF result -> 'groupBy' = to_jsonb(gone) THEN result := jsonb_set(result, '{groupBy}', 'null'::jsonb); END IF;
  IF result ? 'filter' THEN
    kept_filter := pg_temp.without_filter(result -> 'filter', gone);
    result := CASE WHEN kept_filter IS NULL THEN result - 'filter' ELSE jsonb_set(result, '{filter}', kept_filter) END;
  END IF;
  RETURN result;
END
$$;

-- The stock: « Date de péremption » renamed, « Lots » and « Unité » gone.
CREATE FUNCTION pg_temp.stock_columns(config jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.without_column(pg_temp.without_column(pg_temp.with_column(config, 'expiry', 'expiresAt'), 'lots'), 'unit')
$$;

-- The products: « Quantité » and « Date de péremption » gone.
CREATE FUNCTION pg_temp.product_columns(config jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.without_column(pg_temp.without_column(config, 'quantity'), 'expiresAt')
$$;

UPDATE "TaskView" SET "config" = pg_temp.stock_columns("config")
WHERE "kind" = 'TABLE' AND "tableKey" = 'stock' AND "config" <> pg_temp.stock_columns("config");

UPDATE "TaskView" SET "config" = pg_temp.product_columns("config")
WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-products' AND "config" <> pg_temp.product_columns("config");

DELETE FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('stock-lots', 'stock-counts', 'stock-count');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{stock}', pg_temp.stock_columns("tableColumns" -> 'stock'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'stock'
  AND "tableColumns" -> 'stock' <> pg_temp.stock_columns("tableColumns" -> 'stock');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-products}', pg_temp.product_columns("tableColumns" -> 'shopping-products'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-products'
  AND "tableColumns" -> 'shopping-products' <> pg_temp.product_columns("tableColumns" -> 'shopping-products');

UPDATE "Workspace" SET "tableColumns" = "tableColumns" - 'stock-lots' - 'stock-counts' - 'stock-count'
WHERE jsonb_typeof("tableColumns") = 'object' AND ("tableColumns" ? 'stock-lots' OR "tableColumns" ? 'stock-counts' OR "tableColumns" ? 'stock-count');

DROP FUNCTION pg_temp.product_columns(jsonb);
DROP FUNCTION pg_temp.stock_columns(jsonb);
DROP FUNCTION pg_temp.without_column(jsonb, text);
DROP FUNCTION pg_temp.without_filter(jsonb, text);
DROP FUNCTION pg_temp.without_sort(jsonb, text);
DROP FUNCTION pg_temp.without_id(jsonb, text);
DROP FUNCTION pg_temp.with_column(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_filter(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_sorts(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_key(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_ids(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_id(jsonb, text, text);

COMMIT;
