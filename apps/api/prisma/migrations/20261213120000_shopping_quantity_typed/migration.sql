-- An item of a shopping list has one quantity: the quantity computed (what its lists ask for less the stock of a
-- product followed in stock), or the quantity typed by hand in its place (`ShoppingItem.wanted`, none: the computed
-- one). The quantity typed by hand was so far wanted in all, the stock included, its lists adding their needs to it.
--
-- Every item not bought yet keeps exactly what it is to buy today, as it was read: for each list (or order without
-- list) and product followed in stock, its items in the unit of the product, the stock less what the items bought
-- claim of it (what each wants in all less what was sent back and what was bought without entering the stock, never
-- more than it wants) covering what the items not bought yet want in all, in their order (their place, then their id);
-- otherwise what it wants in all. An item with a quantity typed by hand gets that quantity typed; an item without
-- one whose computed quantity would change (from now on the stock covers what the lists ask for) gets it typed too;
-- the others keep the computed one. An item typed whose stock covered it all is typed 0: nothing to buy, never ticked
-- bought. The items bought keep what was bought and their quantity typed by hand, and what they claim of the stock:
-- a purchase with a quantity typed by hand now claims what it took of the stock when bought (`stockTaken`, new) plus
-- what it typed; an item bought with a quantity typed gets what its lists ask for as stock taken (so far it claimed
-- its quantity typed plus what its lists ask for).
--
-- The saved views and the column defaults of the items of a list (`shopping-list`) and of an order (`shopping-order`)
-- lose « Quantité voulue » (`wanted`), merged into « Quantité » (`quantity`): in its place where « Quantité » is not
-- kept (the order, the widths, the footer, the sorts), else left out; the grouping and the filter conditions on it are
-- on « Quantité »; « Quantité » stays hidden only when both were.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (items not bought yet with a quantity typed by hand, which get what they are to buy
-- typed; saved views and workspaces whose columns change):
--   SELECT
--     (SELECT count(*) FROM "ShoppingItem" WHERE "purchasedAt" IS NULL AND "wanted" IS NOT NULL) AS items_typed,
--     (SELECT count(*) FROM "TaskView" WHERE "kind" = 'TABLE' AND "tableKey" IN ('shopping-list', 'shopping-order')
--        AND "config"::text LIKE '%"wanted"%') AS views_to_change,
--     (SELECT count(*) FROM "Workspace" WHERE jsonb_typeof("tableColumns") = 'object'
--        AND (("tableColumns" -> 'shopping-list')::text LIKE '%"wanted"%' OR ("tableColumns" -> 'shopping-order')::text LIKE '%"wanted"%')) AS workspaces_to_change;

BEGIN;

-- What a purchase took of the stock when it was bought; a purchase with a quantity typed by hand claims it plus what it
-- typed. An item bought with a quantity typed by hand took what its lists ask for: its claim stays what it was (its
-- quantity typed plus what its lists ask for).
ALTER TABLE "ShoppingItem" ADD COLUMN "stockTaken" DECIMAL(12,3);
UPDATE "ShoppingItem" i
SET "stockTaken" = COALESCE((SELECT sum(s."needed") FROM "ShoppingItemSource" s WHERE s."itemId" = i."id"), 0)
WHERE i."purchasedAt" IS NOT NULL AND i."wanted" IS NOT NULL;

-- What each item not bought yet is to buy today (`old`), and what its computed quantity would be from now on (`new`).
WITH "items" AS (
  SELECT i."id", i."holderId", i."position", i."purchasedAt", i."wanted", i."quantity", i."returnedAt", i."returnedQuantity",
    CASE WHEN i."purchasedAt" IS NOT NULL THEN COALESCE(i."replacementId", i."productId") ELSE i."productId" END AS "countedId",
    i."unitId",
    (SELECT sum(s."needed") FROM "ShoppingItemSource" s WHERE s."itemId" = i."id") AS "needs"
  FROM "ShoppingItem" i
), "wants" AS (
  -- What each wants in all: its quantity typed by hand plus what its lists ask for (a purchase claims the same from
  -- now on: what it took of the stock, set above, plus what it typed).
  SELECT x.*, COALESCE(x."wanted", 0) + COALESCE(x."needs", 0) AS "inAll"
  FROM "items" x
), "counted" AS (
  SELECT w.* FROM "wants" w JOIN "ShoppingProduct" p ON p."id" = w."countedId"
  WHERE p."stockTracked" AND w."unitId" IS NOT DISTINCT FROM p."unitId"
), "bought" AS (
  SELECT c."holderId", c."countedId", c."inAll", COALESCE(c."quantity", 1) AS "bought",
    CASE WHEN c."returnedAt" IS NULL THEN 0 WHEN c."returnedQuantity" IS NULL THEN COALESCE(c."quantity", 1) ELSE c."returnedQuantity" END AS "sentBack",
    COALESCE((SELECT sum(m."quantity") FROM "StockMovement" m WHERE m."shoppingItemId" = c."id" AND m."productId" = c."countedId" AND m."kind" IN ('PURCHASE', 'RETURN')), 0) AS "entered"
  FROM "counted" c WHERE c."purchasedAt" IS NOT NULL
), "claims" AS (
  -- What a purchase claims of the stock: what it wants in all less what was sent back and what was kept without
  -- entering the stock.
  SELECT b."holderId", b."countedId",
    GREATEST(0, GREATEST(0, b."inAll" - b."sentBack") - GREATEST(0, GREATEST(0, b."bought" - b."sentBack") - b."entered")) AS "claim"
  FROM "bought" b
), "open" AS (
  -- The stock left once the purchases claim theirs, shared in the order of the items: so far what they want in all,
  -- from now on what their lists ask for.
  SELECT o."id", o."wanted", o."needs", o."inAll",
    GREATEST(0, GREATEST(0, COALESCE((SELECT sum(l."quantity") FROM "StockLot" l WHERE l."productId" = o."countedId"), 0))
      - COALESCE((SELECT sum(k."claim") FROM "claims" k WHERE k."holderId" = o."holderId" AND k."countedId" = o."countedId"), 0)) AS "free",
    sum(o."inAll") OVER (PARTITION BY o."holderId", o."countedId" ORDER BY o."position", o."id" ROWS UNBOUNDED PRECEDING) - o."inAll" AS "oldBefore",
    sum(COALESCE(o."needs", 0)) OVER (PARTITION BY o."holderId", o."countedId" ORDER BY o."position", o."id" ROWS UNBOUNDED PRECEDING) - COALESCE(o."needs", 0) AS "newBefore"
  FROM "counted" o WHERE o."purchasedAt" IS NULL
), "toBuy" AS (
  SELECT o."id", o."wanted", o."needs",
    GREATEST(0, o."oldBefore" + o."inAll" - o."free") - GREATEST(0, o."oldBefore" - o."free") AS "old",
    GREATEST(0, o."newBefore" + COALESCE(o."needs", 0) - o."free") - GREATEST(0, o."newBefore" - o."free") AS "new"
  FROM "open" o
  UNION ALL
  -- Not counted against a stock: what it wants in all, so far; what its lists ask for, from now on.
  SELECT x."id", x."wanted", x."needs", x."inAll", x."needs" FROM "wants" x
  WHERE x."purchasedAt" IS NULL AND NOT EXISTS (SELECT 1 FROM "counted" c WHERE c."id" = x."id")
)
UPDATE "ShoppingItem" i
SET "wanted" = LEAST(999999, t."old")
FROM "toBuy" t
WHERE t."id" = i."id"
  AND (t."wanted" IS NOT NULL OR (t."needs" IS NOT NULL AND t."new" IS DISTINCT FROM t."old"));

-- Saved views and column defaults ------------------------------------------------------------------------------------

-- An array of ids, `wanted` in place of `quantity` when it is not there, else left out (as it is when not an array).
CREATE FUNCTION pg_temp.merged_ids(ids jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(ids) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(CASE WHEN element = '"wanted"'::jsonb THEN '"quantity"'::jsonb ELSE element END ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(ids) WITH ORDINALITY AS t(element, position)
      WHERE NOT (element = '"wanted"'::jsonb AND ids @> '["quantity"]'::jsonb)
    )
    ELSE ids
  END
$$;

-- The hidden columns: `quantity` stays hidden only when `wanted` was too; `wanted` left out.
CREATE FUNCTION pg_temp.merged_hidden(ids jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(ids) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(element ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(ids) WITH ORDINALITY AS t(element, position)
      WHERE element <> '"wanted"'::jsonb AND NOT (element = '"quantity"'::jsonb AND NOT ids @> '["wanted"]'::jsonb)
    )
    ELSE ids
  END
$$;

-- An object keyed by column, the key `wanted` as `quantity` when that one is not there, else left out.
CREATE FUNCTION pg_temp.merged_key(item jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(item) <> 'object' OR NOT item ? 'wanted' THEN item
    WHEN item ? 'quantity' THEN item - 'wanted'
    ELSE (item - 'wanted') || jsonb_build_object('quantity', item -> 'wanted')
  END
$$;

-- An array of sorts ({ id, desc }), the one on `wanted` on `quantity` when there is none on it, else left out.
CREATE FUNCTION pg_temp.merged_sorts(sorts jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(sorts) = 'array' THEN (
      SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(element) = 'object' AND element -> 'id' = '"wanted"'::jsonb THEN jsonb_set(element, '{id}', '"quantity"'::jsonb) ELSE element END ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(sorts) WITH ORDINALITY AS t(element, position)
      WHERE NOT (jsonb_typeof(element) = 'object' AND element -> 'id' = '"wanted"'::jsonb AND sorts @> '[{"id": "quantity"}]'::jsonb)
    )
    ELSE sorts
  END
$$;

-- A filter group or condition, the conditions on `wanted` on `quantity`, at any depth.
CREATE FUNCTION pg_temp.merged_filter(node jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(node) <> 'object' THEN
    RETURN node;
  END IF;
  IF jsonb_typeof(node -> 'children') = 'array' THEN
    RETURN jsonb_set(node, '{children}', (
      SELECT COALESCE(jsonb_agg(pg_temp.merged_filter(child) ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(node -> 'children') WITH ORDINALITY AS t(child, position)
    ));
  END IF;
  IF node -> 'field' = '"wanted"'::jsonb THEN
    RETURN jsonb_set(node, '{field}', '"quantity"'::jsonb);
  END IF;
  RETURN node;
END
$$;

-- A saved view (or a column layout) with `wanted` merged into `quantity` wherever a column id is kept.
CREATE FUNCTION pg_temp.item_columns(config jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  result jsonb := config;
BEGIN
  IF jsonb_typeof(config) <> 'object' THEN
    RETURN config;
  END IF;
  IF result ? 'columnOrder' THEN result := jsonb_set(result, '{columnOrder}', pg_temp.merged_ids(result -> 'columnOrder')); END IF;
  IF result ? 'hiddenColumns' THEN result := jsonb_set(result, '{hiddenColumns}', pg_temp.merged_hidden(result -> 'hiddenColumns')); END IF;
  IF result ? 'columnSizing' THEN result := jsonb_set(result, '{columnSizing}', pg_temp.merged_key(result -> 'columnSizing')); END IF;
  IF result ? 'footer' THEN result := jsonb_set(result, '{footer}', pg_temp.merged_key(result -> 'footer')); END IF;
  IF result ? 'sorting' THEN result := jsonb_set(result, '{sorting}', pg_temp.merged_sorts(result -> 'sorting')); END IF;
  IF result -> 'groupBy' = '"wanted"'::jsonb THEN result := jsonb_set(result, '{groupBy}', '"quantity"'::jsonb); END IF;
  IF result ? 'filter' THEN result := jsonb_set(result, '{filter}', pg_temp.merged_filter(result -> 'filter')); END IF;
  RETURN result;
END
$$;

UPDATE "TaskView" SET "config" = pg_temp.item_columns("config")
WHERE "kind" = 'TABLE' AND "tableKey" IN ('shopping-list', 'shopping-order') AND "config" <> pg_temp.item_columns("config");

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-list}', pg_temp.item_columns("tableColumns" -> 'shopping-list'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-list'
  AND "tableColumns" -> 'shopping-list' <> pg_temp.item_columns("tableColumns" -> 'shopping-list');

UPDATE "Workspace" SET "tableColumns" = jsonb_set("tableColumns", '{shopping-order}', pg_temp.item_columns("tableColumns" -> 'shopping-order'))
WHERE jsonb_typeof("tableColumns") = 'object' AND "tableColumns" ? 'shopping-order'
  AND "tableColumns" -> 'shopping-order' <> pg_temp.item_columns("tableColumns" -> 'shopping-order');

DROP FUNCTION pg_temp.item_columns(jsonb);
DROP FUNCTION pg_temp.merged_filter(jsonb);
DROP FUNCTION pg_temp.merged_sorts(jsonb);
DROP FUNCTION pg_temp.merged_key(jsonb);
DROP FUNCTION pg_temp.merged_hidden(jsonb);
DROP FUNCTION pg_temp.merged_ids(jsonb);

COMMIT;
