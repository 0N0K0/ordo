-- What an item of a shopping list is to buy is read, never stored: what it wants in all (the quantity typed by hand,
-- `ShoppingItem.wanted`, wanted in all, the stock included; its sheets add their needs to it) less the stock of a
-- product followed in stock. The share of a sheet in an item keeps what the sheet asks for (`ShoppingItemSource.needed`)
-- and no longer a quantity (the column `quantity` goes). An item keeps a quantity only once bought: what was bought.
--
-- Every item not bought yet keeps exactly what it is to buy today (its quantity stored so far), read from then on:
-- - its sheets ask for what they added (their shares); an item lowered by hand under the shares of its sheets, or
--   emptied, has them cut to its quantity, the first sheets first (an empty one: none asked);
-- - its quantity wanted is what its sheets do not bring: its quantity less what they ask for; none without quantity,
--   and none when its quantity is just what its sheets ask for (it came from them only);
-- - for each list (open, closed or archived: each counts the whole stock) and product followed in stock, its items in
--   the unit of the product: the stock left (never under 0) once the items bought claim theirs (as it is read: what
--   each wants in all less what was bought and did not enter the stock, never more than it wants) is added to the
--   quantity wanted of the first item not bought yet that wants more than 0 (by hand, or by one of its sheets; in the
--   order of the items: their place, then their id), so that the stock is taken by it and every item is to buy what
--   it is today. That item keeps the stock in its quantity wanted: its only sheet taken out, it stays (at 0, « déjà en
--   stock »).
-- An item bought keeps its quantity (what was bought), its quantity wanted what its sheets do not bring. PostgreSQL 9.6
-- compatible.
--
-- Read-only check, to run first (shares to fill, those without quantity, which stay without need; items to fill,
-- those without quantity, which stay without quantity wanted, those under the shares of their sheets, whose sheets are
-- cut when they are not bought yet; those that came from their sheets only, without quantity wanted; items not bought
-- yet, whose stored quantity is emptied; items not bought yet of a product followed in stock, in its unit, whose
-- product has some in stock; the items that receive the stock left in their quantity wanted; those whose quantity
-- wanted could go beyond 999 999 then, at most, expected 0):
--   WITH "parts" AS (
--     SELECT i."id", i."listId", i."productId", i."position", i."quantity", i."purchasedAt",
--       (SELECT sum(s."quantity") FROM "ShoppingItemSource" s WHERE s."itemId" = i."id") AS "shares",
--       p."stockTracked" AND i."unitId" IS NOT DISTINCT FROM p."unitId" AS "counted"
--     FROM "ShoppingItem" i LEFT JOIN "ShoppingProduct" p ON p."id" = i."productId"
--   ), "receivers" AS (
--     SELECT DISTINCT ON (r."listId", r."productId") r."id", r."listId", r."productId", r."quantity"
--     FROM "parts" r WHERE r."counted" AND r."purchasedAt" IS NULL AND r."quantity" > 0
--     ORDER BY r."listId", r."productId", r."position", r."id"
--   ), "given" AS (
--     SELECT r."id", r."quantity", GREATEST(0, GREATEST(0, COALESCE((SELECT sum(l."quantity") FROM "StockLot" l WHERE l."productId" = r."productId"), 0)) - COALESCE((
--       SELECT sum(GREATEST(0, GREATEST(COALESCE(b."quantity", 0), COALESCE(b."shares", 0))
--         - GREATEST(0, COALESCE(b."quantity", 0) - COALESCE((SELECT sum(m."quantity") FROM "StockMovement" m WHERE m."shoppingItemId" = b."id" AND m."kind" = 'PURCHASE'), 0))))
--       FROM "parts" b WHERE b."listId" = r."listId" AND b."productId" = r."productId" AND b."counted" AND b."purchasedAt" IS NOT NULL), 0)) AS "stock"
--     FROM "receivers" r
--   )
--   SELECT
--     (SELECT count(*) FROM "ShoppingItemSource") AS shares,
--     (SELECT count(*) FROM "ShoppingItemSource" WHERE "quantity" IS NULL) AS shares_without_quantity,
--     (SELECT count(*) FROM "ShoppingItem") AS items,
--     (SELECT count(*) FROM "ShoppingItem" WHERE "quantity" IS NULL) AS items_without_quantity,
--     (SELECT count(*) FROM "parts" WHERE "quantity" < COALESCE("shares", 0)) AS items_under_their_shares,
--     (SELECT count(*) FROM "parts" WHERE "quantity" = "shares") AS items_of_sheets_only,
--     (SELECT count(*) FROM "parts" WHERE "purchasedAt" IS NULL AND "quantity" IS NOT NULL) AS items_not_bought_with_quantity,
--     (SELECT count(*) FROM "parts" x WHERE x."purchasedAt" IS NULL AND x."counted"
--        AND (SELECT COALESCE(sum(l."quantity"), 0) FROM "StockLot" l WHERE l."productId" = x."productId") > 0) AS items_not_bought_of_products_in_stock,
--     (SELECT count(*) FROM "given" WHERE "stock" > 0) AS items_receiving_stock,
--     (SELECT count(*) FROM "given" WHERE "quantity" + "stock" > 999999) AS items_wanting_beyond_the_largest_quantity;

BEGIN;

ALTER TABLE "ShoppingItemSource" ADD COLUMN "needed" DECIMAL(12,3);

-- What each sheet asks for: its share; an item not bought yet, its shares cut to its quantity (the first ones first).
UPDATE "ShoppingItemSource" s
SET "needed" = CASE
  WHEN i."purchasedAt" IS NOT NULL OR s."quantity" IS NULL THEN s."quantity"
  WHEN i."quantity" IS NULL THEN NULL
  ELSE GREATEST(0, LEAST(s."quantity", i."quantity" - COALESCE((
    SELECT sum(o."quantity") FROM "ShoppingItemSource" o
    WHERE o."itemId" = s."itemId" AND (o."position" < s."position" OR (o."position" = s."position" AND o."id" < s."id"))
  ), 0)))
END
FROM "ShoppingItem" i
WHERE i."id" = s."itemId";

ALTER TABLE "ShoppingItem" ADD COLUMN "wanted" DECIMAL(12,3);

-- What its sheets do not bring; none for an item that came from its sheets only.
UPDATE "ShoppingItem" i
SET "wanted" = GREATEST(0, i."quantity" - COALESCE((SELECT sum(s."needed") FROM "ShoppingItemSource" s WHERE s."itemId" = i."id"), 0))
WHERE i."quantity" IS NOT NULL
  AND NOT (EXISTS (SELECT 1 FROM "ShoppingItemSource" s WHERE s."itemId" = i."id" AND s."needed" IS NOT NULL)
           AND i."quantity" = (SELECT sum(s."needed") FROM "ShoppingItemSource" s WHERE s."itemId" = i."id"));

-- The stock left once the items bought claim theirs, to the first item not bought yet of each list and product that
-- wants more than 0.
WITH "first" AS (
  SELECT DISTINCT ON (i."listId", i."productId") i."id", i."listId", i."productId"
  FROM "ShoppingItem" i
  JOIN "ShoppingProduct" p ON p."id" = i."productId"
  WHERE i."purchasedAt" IS NULL AND p."stockTracked" AND i."unitId" IS NOT DISTINCT FROM p."unitId"
    AND (COALESCE(i."wanted", 0) > 0 OR EXISTS (SELECT 1 FROM "ShoppingItemSource" s WHERE s."itemId" = i."id" AND s."needed" > 0))
  ORDER BY i."listId", i."productId", i."position", i."id"
), "left" AS (
  SELECT f."id", GREATEST(0, GREATEST(0, COALESCE((SELECT sum(l."quantity") FROM "StockLot" l WHERE l."productId" = f."productId"), 0)) - COALESCE((
    SELECT sum(GREATEST(0,
      COALESCE(b."wanted", 0) + COALESCE((SELECT sum(s."needed") FROM "ShoppingItemSource" s WHERE s."itemId" = b."id"), 0)
      - GREATEST(0, COALESCE(b."quantity", 0) - COALESCE((SELECT sum(m."quantity") FROM "StockMovement" m WHERE m."shoppingItemId" = b."id" AND m."kind" = 'PURCHASE'), 0))))
    FROM "ShoppingItem" b
    JOIN "ShoppingProduct" bp ON bp."id" = b."productId"
    WHERE b."listId" = f."listId" AND b."productId" = f."productId" AND b."purchasedAt" IS NOT NULL AND b."unitId" IS NOT DISTINCT FROM bp."unitId"
  ), 0)) AS "stock"
  FROM "first" f
)
UPDATE "ShoppingItem" i
SET "wanted" = COALESCE(i."wanted", 0) + l."stock"
FROM "left" l
WHERE l."id" = i."id" AND l."stock" > 0;

UPDATE "ShoppingItem" SET "quantity" = NULL WHERE "purchasedAt" IS NULL;

ALTER TABLE "ShoppingItemSource" DROP COLUMN "quantity";

COMMIT;
