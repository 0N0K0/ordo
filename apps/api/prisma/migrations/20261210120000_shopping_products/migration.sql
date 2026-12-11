-- The products of the shopping are those of the workspace, filed by the shopping categories: a product no longer
-- belongs to a base list (« référence »). Each base list becomes a sheet (« fiche ») of the workspace with the same id,
-- label, color, image, archive state and creation date, in the order of the base lists after the sheets already there,
-- with one item per product it holds, in their order, made as a product added to a sheet (label, category, quantity,
-- unit, store, link, conservation, consumable, people of the product). Every product stays with all its fields
-- (missing, prices, last purchase, stock settings, comments, history); a product of an archived base list (read only
-- with it until now) is archived along, at the date of its base list. The categories lose the base lists they were
-- offered in. Products get how often they are renewed (all « À renouveler régulièrement », REGULAR) and a stock
-- threshold (none). The saved views and the column defaults of the table of the products take its key
-- `shopping-products` (was `shopping-base-list`); in those of the stock table, the column of the product takes its id
-- `product` (was `reference`). The migration stops (nothing written) when a count after the copy differs from the one
-- before. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (base lists, their products, archived ones, categories offered in some, base lists
-- with a color or an image, sheets already there, saved views and column defaults converted; no shopping list keeps
-- the base lists it was made from):
--   SELECT
--     (SELECT count(*) FROM "ShoppingBaseList") AS base_lists,
--     (SELECT count(*) FROM "ShoppingBaseList" WHERE "archivedAt" IS NOT NULL) AS archived_base_lists,
--     (SELECT count(*) FROM "ShoppingProduct") AS products,
--     (SELECT count(*) FROM "ShoppingProduct" p JOIN "ShoppingBaseList" b ON b."id" = p."baseListId"
--        WHERE b."archivedAt" IS NOT NULL AND p."archivedAt" IS NULL) AS products_archived_along,
--     (SELECT count(DISTINCT "B") FROM "_ShoppingCategoryBaseLists") AS categories_with_base_lists,
--     (SELECT count(*) FROM "ShoppingBaseList" WHERE "color" IS NOT NULL) AS base_lists_with_color,
--     (SELECT count(*) FROM "ShoppingBaseList" WHERE "iconId" IS NOT NULL) AS base_lists_with_image,
--     (SELECT count(*) FROM "Sheet") AS sheets,
--     (SELECT count(*) FROM "Sheet" s JOIN "ShoppingBaseList" b ON b."id" = s."id") AS sheet_ids_taken,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-base-list') AS product_views,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-products') AS product_views_taken,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-base-list') AS product_column_defaults,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-base-list'
--        AND "tableColumns" ? 'shopping-products') AS product_column_defaults_both_keys,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" = 'stock' AND "config"::text LIKE '%"reference"%') AS stock_views_with_product_column,
--     (SELECT count(*) FROM "Workspace" WHERE ("tableColumns" -> 'stock')::text LIKE '%"reference"%') AS stock_column_defaults_with_product_column;
--   SELECT b."workspaceId", b."label", b."archivedAt" IS NOT NULL AS archived, count(p."id") AS products
--   FROM "ShoppingBaseList" b LEFT JOIN "ShoppingProduct" p ON p."baseListId" = b."id"
--   GROUP BY b."id", b."workspaceId", b."label", b."archivedAt" ORDER BY b."workspaceId", b."position";
--   -- Products of the same label (case aside) in one workspace, from different base lists: one line each among the
--   -- products afterwards, to merge by hand if they are the same product.
--   SELECT p."workspaceId", lower(p."label") AS label, count(*) AS products,
--          string_agg(b."label", ', ' ORDER BY b."position") AS base_lists
--   FROM "ShoppingProduct" p JOIN "ShoppingBaseList" b ON b."id" = p."baseListId"
--   GROUP BY p."workspaceId", lower(p."label") HAVING count(DISTINCT p."baseListId") > 1
--   ORDER BY p."workspaceId", lower(p."label");

BEGIN;

-- Counts before the copy, checked once it is done.
CREATE TEMPORARY TABLE "product_counts" ON COMMIT DROP AS
SELECT (SELECT count(*) FROM "ShoppingBaseList") AS base_lists,
       (SELECT count(*) FROM "ShoppingProduct") AS products,
       (SELECT count(*) FROM "Sheet") AS sheets,
       (SELECT count(*) FROM "SheetItem") AS sheet_items,
       (SELECT count(*) FROM "_ShoppingProductMembers") AS product_members,
       (SELECT count(*) FROM "_ShoppingProductRelations") AS product_relations,
       (SELECT count(*) FROM "_SheetItemMembers") AS sheet_item_members,
       (SELECT count(*) FROM "_SheetItemRelations") AS sheet_item_relations;

-- A sheet has a color and an image, as the base lists had.
ALTER TABLE "Sheet" ADD COLUMN "iconId" TEXT, ADD COLUMN "color" TEXT;
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_iconId_fkey" FOREIGN KEY ("iconId") REFERENCES "Icon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Each base list becomes a sheet of the workspace (same id, color and image), after the sheets already there.
INSERT INTO "Sheet" ("id", "label", "color", "iconId", "note", "projectId", "position", "archivedAt", "createdAt", "updatedAt", "workspaceId")
SELECT b."id", b."label", b."color", b."iconId", NULL, NULL,
       coalesce((SELECT max(s."position") FROM "Sheet" s WHERE s."workspaceId" = b."workspaceId"), -1)
         + row_number() OVER (PARTITION BY b."workspaceId" ORDER BY b."position", b."createdAt", b."id"),
       b."archivedAt", b."createdAt", now(), b."workspaceId"
FROM "ShoppingBaseList" b;

-- One item per product, in the order of the products of its base list, with its usual quantity.
INSERT INTO "SheetItem" ("id", "sheetId", "productId", "label", "categoryId", "quantity", "unitId", "storeId", "url",
                         "perishable", "storageId", "optional", "note", "consumable", "position", "workspaceId")
SELECT 'si' || md5(p."id"), p."baseListId", p."id", p."label", p."categoryId", p."quantity", p."unitId", p."storeId", p."url",
       p."perishable", p."storageId", false, NULL, p."consumable",
       row_number() OVER (PARTITION BY p."baseListId" ORDER BY p."position", p."label", p."id") - 1,
       p."workspaceId"
FROM "ShoppingProduct" p;

-- The people of each product on its item.
INSERT INTO "_SheetItemMembers" ("A", "B")
SELECT m."A", 'si' || md5(m."B") FROM "_ShoppingProductMembers" m;

INSERT INTO "_SheetItemRelations" ("A", "B")
SELECT 'si' || md5(r."A"), r."B" FROM "_ShoppingProductRelations" r;

-- A product of an archived base list was read only with it: archived along, at the date of its base list.
UPDATE "ShoppingProduct" p
SET "archivedAt" = b."archivedAt"
FROM "ShoppingBaseList" b
WHERE b."id" = p."baseListId" AND b."archivedAt" IS NOT NULL AND p."archivedAt" IS NULL;

-- Nothing lost: every base list a sheet with its color and image, every product an item with its people, the
-- products all kept.
DO $$
DECLARE
  before "product_counts"%ROWTYPE;
BEGIN
  SELECT * INTO before FROM "product_counts";
  IF (SELECT count(*) FROM "Sheet") <> before.sheets + before.base_lists THEN
    RAISE EXCEPTION 'Copie des références : % fiches attendues, % trouvées.', before.sheets + before.base_lists, (SELECT count(*) FROM "Sheet");
  END IF;
  IF EXISTS (SELECT 1 FROM "ShoppingBaseList" b JOIN "Sheet" s ON s."id" = b."id"
             WHERE s."color" IS DISTINCT FROM b."color" OR s."iconId" IS DISTINCT FROM b."iconId") THEN
    RAISE EXCEPTION 'Copie des références : couleur ou image d’une fiche différente de sa référence.';
  END IF;
  IF (SELECT count(*) FROM "SheetItem") <> before.sheet_items + before.products THEN
    RAISE EXCEPTION 'Copie des produits : % éléments de fiche attendus, % trouvés.', before.sheet_items + before.products, (SELECT count(*) FROM "SheetItem");
  END IF;
  IF (SELECT count(*) FROM "_SheetItemMembers") <> before.sheet_item_members + before.product_members
     OR (SELECT count(*) FROM "_SheetItemRelations") <> before.sheet_item_relations + before.product_relations THEN
    RAISE EXCEPTION 'Copie des bénéficiaires des produits : compte différent.';
  END IF;
  IF (SELECT count(*) FROM "ShoppingProduct") <> before.products THEN
    RAISE EXCEPTION 'Produits : % attendus, % trouvés.', before.products, (SELECT count(*) FROM "ShoppingProduct");
  END IF;
END $$;

-- The products leave their base list.
ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_baseListId_fkey";
DROP INDEX "ShoppingProduct_baseListId_idx";
ALTER TABLE "ShoppingProduct" DROP COLUMN "baseListId";

-- The base lists and the categories offered in them go.
DROP TABLE "_ShoppingCategoryBaseLists";
DROP TABLE "ShoppingBaseList";

-- How often a product is renewed, and its stock threshold.
CREATE TYPE "ShoppingRenewal" AS ENUM ('REGULAR', 'OCCASIONAL');

ALTER TABLE "ShoppingProduct" ADD COLUMN "renewal" "ShoppingRenewal" NOT NULL DEFAULT 'REGULAR',
                              ADD COLUMN "stockThreshold" DECIMAL(12,3);

-- An occasional product is never missing by itself; a threshold is not negative.
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_occasional_not_missing_check" CHECK ("renewal" = 'REGULAR' OR NOT "missing");
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_stockThreshold_check" CHECK ("stockThreshold" IS NULL OR "stockThreshold" >= 0);

-- The saved views and the column defaults of the table of the products take its key (a workspace already holding
-- column defaults under the new key keeps them, its old ones left as they are: counted by the check query).
UPDATE "TaskView" SET "tableKey" = 'shopping-products' WHERE "kind" = 'TABLE' AND "tableKey" = 'shopping-base-list';
UPDATE "Workspace"
SET "tableColumns" = ("tableColumns" - 'shopping-base-list') || jsonb_build_object('shopping-products', "tableColumns" -> 'shopping-base-list')
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-base-list' AND NOT "tableColumns" ? 'shopping-products';

-- In the stock table, the column of the product is `product` wherever a column id is kept: its saved views (column
-- order, hidden columns, widths, sorts, grouping, footer, filter conditions) and its column defaults.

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

UPDATE "TaskView" SET "config" = pg_temp.with_column("config", 'reference', 'product')
WHERE "kind" = 'TABLE' AND "tableKey" = 'stock' AND "config" <> pg_temp.with_column("config", 'reference', 'product');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{stock}', pg_temp.with_column("tableColumns" -> 'stock', 'reference', 'product'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'stock'
  AND "tableColumns" -> 'stock' <> pg_temp.with_column("tableColumns" -> 'stock', 'reference', 'product');

DROP FUNCTION pg_temp.with_column(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_filter(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_sorts(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_key(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_ids(jsonb, text, text);
DROP FUNCTION pg_temp.renamed_id(jsonb, text, text);

COMMIT;
