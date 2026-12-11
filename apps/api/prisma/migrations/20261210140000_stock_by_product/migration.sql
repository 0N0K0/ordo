-- The stock is that of the products: a lot belongs to a product and a place, not to an item of the stock (« article »).
-- Every item goes to a product: the one it was linked to, else a product made of the items without product of the same
-- name and unit (case and spaces aside) in its workspace (occasional, as those items never went on the lists of the
-- missing products; followed in stock, used up, not added by itself; the label, category, unit and place of the first
-- of them by their order, perishable when one of them was, their people, their descriptions one after the other,
-- archived when all of them were, at the latest date). Its lots, its movements and its comments go to that product, the
-- lots and the movements at the place of the item (several items of a product at different places: each lot keeps its
-- place). A product that had items is followed in stock (its place by default, when it was not followed and had none,
-- that of its first item); a product followed in stock is no longer marked missing by hand: its stock tells it. An item
-- linked to a product gives it its description and its people only when the product has none (the others are listed by
-- the check query below); its label, category, unit, archive date and order are those of its product. An item without
-- product whose name and unit are those of a product already there still makes a product of its own (counted below: to
-- merge by hand). A product renewed regularly followed in stock from now on is missing once its stock is under its
-- threshold (listed below). The saved views of the stock keep their column ids (the column of the product is gone: a
-- view naming it reads as without it). The migration stops (nothing written) when a count after the copy differs from
-- the one before. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (items, those without product and the occasional products they make, those named as
-- a product already there, archived items whose archive is not kept, descriptions and people not kept, units and
-- categories of items different from those of their product, products followed in stock from now on, those whose mark
-- « Manque » by hand gives way to their stock and those missing by their stock from now on, items of one product at
-- one place, comments moved):
--   SELECT
--     (SELECT count(*) FROM "StockItem") AS items,
--     (SELECT count(*) FROM "StockItem" WHERE "productId" IS NULL) AS items_without_product,
--     (SELECT count(DISTINCT ("workspaceId", lower(regexp_replace(btrim("label"), '\s+', ' ', 'g')), coalesce("unitId", '')))
--        FROM "StockItem" WHERE "productId" IS NULL) AS occasional_products_made,
--     (SELECT count(*) FROM "StockItem" i WHERE i."productId" IS NULL AND EXISTS (
--        SELECT 1 FROM "ShoppingProduct" p WHERE p."workspaceId" = i."workspaceId" AND p."unitId" IS NOT DISTINCT FROM i."unitId"
--          AND lower(regexp_replace(btrim(p."label"), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(i."label"), '\s+', ' ', 'g')))) AS items_named_as_a_product,
--     (SELECT count(*) FROM "ShoppingProduct" p WHERE p."renewal" = 'REGULAR' AND NOT p."missing"
--        AND (p."stockTracked" OR EXISTS (SELECT 1 FROM "StockItem" i WHERE i."productId" = p."id"))
--        AND (SELECT CASE WHEN coalesce(p."stockThreshold", 0) > 0 THEN coalesce(sum(l."quantity"), 0) < p."stockThreshold" ELSE coalesce(sum(l."quantity"), 0) <= 0 END
--             FROM "StockLot" l JOIN "StockItem" i ON i."id" = l."itemId" WHERE i."productId" = p."id")) AS missing_by_stock_from_now_on,
--     (SELECT count(*) FROM "StockItem" WHERE "productId" IS NOT NULL AND "archivedAt" IS NOT NULL) AS archived_items_of_a_product,
--     (SELECT count(*) FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--        WHERE btrim(coalesce(i."note", '')) <> '' AND btrim(coalesce(p."note", '')) <> '') AS descriptions_not_kept,
--     (SELECT count(*) FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--        WHERE i."unitId" IS DISTINCT FROM p."unitId") AS units_different,
--     (SELECT count(*) FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--        WHERE i."categoryId" IS DISTINCT FROM p."categoryId") AS categories_different,
--     (SELECT count(*) FROM "ShoppingProduct" p WHERE NOT p."stockTracked"
--        AND EXISTS (SELECT 1 FROM "StockItem" i WHERE i."productId" = p."id")) AS products_followed_from_now_on,
--     (SELECT count(*) FROM "ShoppingProduct" p WHERE p."missing"
--        AND (p."stockTracked" OR EXISTS (SELECT 1 FROM "StockItem" i WHERE i."productId" = p."id"))) AS missing_by_hand_given_up,
--     (SELECT count(*) FROM (SELECT 1 FROM "StockItem" WHERE "productId" IS NOT NULL
--        GROUP BY "productId", "locationId" HAVING count(*) > 1) t) AS products_with_several_items_at_one_place,
--     (SELECT count(*) FROM "Comment" WHERE "stockItemId" IS NOT NULL) AS comments_moved,
--     (SELECT count(*) FROM "StockLot") AS lots,
--     (SELECT count(*) FROM "StockMovement") AS movements;
--   -- Descriptions of items not kept (their product has its own), people of items not kept (their product has its
--   -- own, other ones), archived items of an active product (their lots become those of an active product):
--   SELECT i."workspaceId", p."label" AS product, i."label" AS item, i."note"
--   FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--   WHERE btrim(coalesce(i."note", '')) <> '' AND btrim(coalesce(p."note", '')) <> '' ORDER BY i."workspaceId", p."label";
--   SELECT i."workspaceId", p."label" AS product, i."label" AS item
--   FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--   WHERE (EXISTS (SELECT 1 FROM "_ShoppingProductMembers" pm WHERE pm."B" = p."id") OR EXISTS (SELECT 1 FROM "_ShoppingProductRelations" pr WHERE pr."A" = p."id"))
--     AND (EXISTS (SELECT 1 FROM "_StockItemMembers" m WHERE m."B" = i."id" AND NOT EXISTS (SELECT 1 FROM "_ShoppingProductMembers" pm WHERE pm."B" = p."id" AND pm."A" = m."A"))
--       OR EXISTS (SELECT 1 FROM "_StockItemRelations" r WHERE r."A" = i."id" AND NOT EXISTS (SELECT 1 FROM "_ShoppingProductRelations" pr WHERE pr."A" = p."id" AND pr."B" = r."B")))
--   ORDER BY i."workspaceId", p."label";
--   SELECT i."workspaceId", p."label" AS product, i."label" AS item, i."archivedAt"
--   FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--   WHERE i."archivedAt" IS NOT NULL AND p."archivedAt" IS NULL ORDER BY i."workspaceId", p."label";
--   -- Active items linked to an archived product (their lots become those of an archived product, read only):
--   SELECT i."workspaceId", p."label" AS product, i."label" AS item, p."archivedAt"
--   FROM "StockItem" i JOIN "ShoppingProduct" p ON p."id" = i."productId"
--   WHERE i."archivedAt" IS NULL AND p."archivedAt" IS NOT NULL ORDER BY i."workspaceId", p."label";
--   -- Products made of items without product some of which only are archived (the product made stays active):
--   SELECT "workspaceId", lower(regexp_replace(btrim("label"), '\s+', ' ', 'g')) AS name, "unitId", count(*) AS items,
--          count("archivedAt") AS archived_items
--   FROM "StockItem" WHERE "productId" IS NULL
--   GROUP BY "workspaceId", lower(regexp_replace(btrim("label"), '\s+', ' ', 'g')), "unitId"
--   HAVING count("archivedAt") > 0 AND count("archivedAt") < count(*) ORDER BY "workspaceId", name;
--   -- Products missing by their stock once the migration has run (renewed regularly, not marked missing before, their
--   -- stock all places together under their threshold, or none left without threshold):
--   SELECT p."workspaceId", p."label", p."stockThreshold", s.quantity
--   FROM "ShoppingProduct" p
--   CROSS JOIN LATERAL (SELECT coalesce(sum(l."quantity"), 0) AS quantity FROM "StockLot" l JOIN "StockItem" i ON i."id" = l."itemId" WHERE i."productId" = p."id") s
--   WHERE p."renewal" = 'REGULAR' AND NOT p."missing"
--     AND (p."stockTracked" OR EXISTS (SELECT 1 FROM "StockItem" i WHERE i."productId" = p."id"))
--     AND CASE WHEN coalesce(p."stockThreshold", 0) > 0 THEN s.quantity < p."stockThreshold" ELSE s.quantity <= 0 END
--   ORDER BY p."workspaceId", p."label";

BEGIN;

-- Counts before the copy, checked once it is done.
CREATE TEMPORARY TABLE "stock_counts" ON COMMIT DROP AS
SELECT (SELECT count(*) FROM "StockLot") AS lots,
       (SELECT coalesce(sum("quantity"), 0) FROM "StockLot") AS lot_quantity,
       (SELECT count(*) FROM "StockMovement") AS movements,
       (SELECT coalesce(sum("quantity"), 0) FROM "StockMovement") AS movement_quantity,
       (SELECT count(*) FROM "StockCount") AS counts,
       (SELECT count(*) FROM "Comment") AS comments,
       (SELECT count(*) FROM "Comment" WHERE "stockItemId" IS NOT NULL) AS item_comments,
       (SELECT count(*) FROM "Comment" WHERE "shoppingProductId" IS NOT NULL) AS product_comments,
       (SELECT count(*) FROM "ShoppingProduct") AS products;

-- The product of each item: its own; without one, the first (by their order) of the items without product of the same
-- name and unit in its workspace gives its id to the product made of them.
CREATE TEMPORARY TABLE "item_product" ON COMMIT DROP AS
SELECT i."id" AS item_id,
       i."productId" IS NULL AS made,
       CASE WHEN i."productId" IS NOT NULL THEN i."productId"
            ELSE first_value(i."id") OVER (
              PARTITION BY i."productId" IS NULL, i."workspaceId", lower(regexp_replace(btrim(i."label"), '\s+', ' ', 'g')), i."unitId"
              ORDER BY i."position", i."createdAt", i."id")
       END AS product_id
FROM "StockItem" i;

-- The products already there that have neither members nor relations (they take those of their items).
CREATE TEMPORARY TABLE "product_without_people" ON COMMIT DROP AS
SELECT DISTINCT ip.product_id
FROM "item_product" ip
WHERE NOT ip.made
  AND NOT EXISTS (SELECT 1 FROM "_ShoppingProductMembers" pm WHERE pm."B" = ip.product_id)
  AND NOT EXISTS (SELECT 1 FROM "_ShoppingProductRelations" pr WHERE pr."A" = ip.product_id);

-- The products made of the items without product (occasional: never on the lists of the missing products), after the
-- products of their workspace.
INSERT INTO "ShoppingProduct" ("id", "label", "categoryId", "unitId", "note", "perishable", "renewal", "missing", "stockTracked",
                               "consumable", "autoStock", "stockLocationId", "position", "archivedAt", "createdAt", "updatedAt", "workspaceId")
SELECT g.product_id, l."label", l."categoryId", l."unitId", g.note, g.perishable, 'OCCASIONAL', false, true,
       true, false, l."locationId",
       coalesce((SELECT max(p."position") FROM "ShoppingProduct" p WHERE p."workspaceId" = l."workspaceId"), -1)
         + row_number() OVER (PARTITION BY l."workspaceId" ORDER BY l."position", l."createdAt", l."id"),
       g.archived_at, g.created_at, now(), l."workspaceId"
FROM (
  SELECT ip.product_id,
         bool_or(i."perishable") AS perishable,
         string_agg(i."note", E'\n\n' ORDER BY i."position", i."createdAt", i."id") FILTER (WHERE btrim(coalesce(i."note", '')) <> '') AS note,
         CASE WHEN bool_and(i."archivedAt" IS NOT NULL) THEN max(i."archivedAt") END AS archived_at,
         min(i."createdAt") AS created_at
  FROM "item_product" ip JOIN "StockItem" i ON i."id" = ip.item_id
  WHERE ip.made
  GROUP BY ip.product_id
) g
JOIN "StockItem" l ON l."id" = g.product_id;

-- The people of the items on their product: every product made, and those already there without people.
INSERT INTO "_ShoppingProductMembers" ("A", "B")
SELECT DISTINCT m."A", ip.product_id
FROM "_StockItemMembers" m JOIN "item_product" ip ON ip.item_id = m."B"
WHERE ip.made OR ip.product_id IN (SELECT product_id FROM "product_without_people");

INSERT INTO "_ShoppingProductRelations" ("A", "B")
SELECT DISTINCT ip.product_id, r."B"
FROM "_StockItemRelations" r JOIN "item_product" ip ON ip.item_id = r."A"
WHERE ip.made OR ip.product_id IN (SELECT product_id FROM "product_without_people");

-- The descriptions of the items on their product already there, when it has none.
UPDATE "ShoppingProduct" p
SET "note" = n.note
FROM (
  SELECT ip.product_id, string_agg(i."note", E'\n\n' ORDER BY i."position", i."createdAt", i."id") AS note
  FROM "item_product" ip JOIN "StockItem" i ON i."id" = ip.item_id
  WHERE NOT ip.made AND btrim(coalesce(i."note", '')) <> ''
  GROUP BY ip.product_id
) n
WHERE p."id" = n.product_id AND btrim(coalesce(p."note", '')) = '';

-- A product that had items is followed in stock; not followed until now and without place, it takes the one of its
-- first item.
UPDATE "ShoppingProduct" p
SET "stockTracked" = true,
    "stockLocationId" = CASE WHEN p."stockTracked" THEN p."stockLocationId" ELSE coalesce(p."stockLocationId", f."locationId") END
FROM (
  SELECT DISTINCT ON (ip.product_id) ip.product_id, i."locationId"
  FROM "item_product" ip JOIN "StockItem" i ON i."id" = ip.item_id
  WHERE NOT ip.made
  ORDER BY ip.product_id, i."position", i."createdAt", i."id"
) f
WHERE p."id" = f.product_id;

-- A product followed in stock is missing by its stock, never marked by hand.
UPDATE "ShoppingProduct" SET "missing" = false WHERE "stockTracked" AND "missing";

-- The lots and the movements of each item go to its product, at the place of the item.
ALTER TABLE "StockLot" ADD COLUMN "productId" TEXT, ADD COLUMN "locationId" TEXT;
UPDATE "StockLot" l
SET "productId" = ip.product_id, "locationId" = i."locationId"
FROM "item_product" ip JOIN "StockItem" i ON i."id" = ip.item_id
WHERE ip.item_id = l."itemId";

ALTER TABLE "StockMovement" ADD COLUMN "productId" TEXT, ADD COLUMN "locationId" TEXT;
UPDATE "StockMovement" m
SET "productId" = ip.product_id, "locationId" = i."locationId"
FROM "item_product" ip JOIN "StockItem" i ON i."id" = ip.item_id
WHERE ip.item_id = m."itemId";

-- The comments of each item go to its product.
UPDATE "Comment" c
SET "shoppingProductId" = ip.product_id, "stockItemId" = NULL
FROM "item_product" ip
WHERE ip.item_id = c."stockItemId";

-- Nothing lost: every lot and movement on a product with the same quantities, every comment moved, every inventory
-- kept, a product made for each name and unit of the items without product.
DO $$
DECLARE
  before "stock_counts"%ROWTYPE;
BEGIN
  SELECT * INTO before FROM "stock_counts";
  IF (SELECT count(*) FROM "StockLot") <> before.lots OR EXISTS (SELECT 1 FROM "StockLot" WHERE "productId" IS NULL)
     OR (SELECT coalesce(sum("quantity"), 0) FROM "StockLot") <> before.lot_quantity THEN
    RAISE EXCEPTION 'Lots du stock : % attendus, tous sur un produit, quantité totale %.', before.lots, before.lot_quantity;
  END IF;
  IF (SELECT count(*) FROM "StockMovement") <> before.movements OR EXISTS (SELECT 1 FROM "StockMovement" WHERE "productId" IS NULL)
     OR (SELECT coalesce(sum("quantity"), 0) FROM "StockMovement") <> before.movement_quantity THEN
    RAISE EXCEPTION 'Mouvements du stock : % attendus, tous sur un produit.', before.movements;
  END IF;
  IF (SELECT count(*) FROM "StockCount") <> before.counts THEN
    RAISE EXCEPTION 'Comptages : % attendus, % trouvés.', before.counts, (SELECT count(*) FROM "StockCount");
  END IF;
  IF (SELECT count(*) FROM "Comment") <> before.comments OR EXISTS (SELECT 1 FROM "Comment" WHERE "stockItemId" IS NOT NULL)
     OR (SELECT count(*) FROM "Comment" WHERE "shoppingProductId" IS NOT NULL) <> before.product_comments + before.item_comments THEN
    RAISE EXCEPTION 'Commentaires des articles : % à déplacer sur leur produit.', before.item_comments;
  END IF;
  IF (SELECT count(*) FROM "ShoppingProduct") <> before.products + (SELECT count(DISTINCT product_id) FROM "item_product" WHERE made) THEN
    RAISE EXCEPTION 'Produits : % attendus, % trouvés.', before.products + (SELECT count(DISTINCT product_id) FROM "item_product" WHERE made), (SELECT count(*) FROM "ShoppingProduct");
  END IF;
END $$;

ALTER TABLE "StockLot" ALTER COLUMN "productId" SET NOT NULL;
ALTER TABLE "StockMovement" ALTER COLUMN "productId" SET NOT NULL;

-- The items go, with what pointed at them.
ALTER TABLE "StockLot" DROP CONSTRAINT "StockLot_itemId_fkey";
DROP INDEX "StockLot_itemId_idx";
ALTER TABLE "StockLot" DROP COLUMN "itemId";

ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_itemId_fkey";
DROP INDEX "StockMovement_itemId_idx";
ALTER TABLE "StockMovement" DROP COLUMN "itemId";

ALTER TABLE "Comment" DROP CONSTRAINT "Comment_one_target_check";
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_stockItemId_fkey";
DROP INDEX "Comment_stockItemId_idx";
ALTER TABLE "Comment" DROP COLUMN "stockItemId";
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_one_target_check" CHECK (num_nonnulls("routineId", "eventId", "scheduleId", "timeEntryId", "shoppingListId", "shoppingProductId", "shoppingItemId", "sheetItemId", "documentId", "importedDocumentId", "catalogItemId", "treasuryEntryId", "budgetId", "relationId", "libraryDocumentId", "mailHeaderId", "taskId") = 1);

DROP TABLE "_StockItemMembers";
DROP TABLE "_StockItemRelations";
DROP TABLE "StockItem";

-- A lot and a movement belong to a product (deleted with it) and to a place (a deleted place leaves them without one).
CREATE INDEX "StockLot_productId_idx" ON "StockLot"("productId");
CREATE INDEX "StockLot_locationId_idx" ON "StockLot"("locationId");
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ShoppingProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "StockLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "StockMovement_productId_idx" ON "StockMovement"("productId");
CREATE INDEX "StockMovement_locationId_idx" ON "StockMovement"("locationId");
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ShoppingProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "StockLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- « Manque » by hand only on a product renewed regularly and not followed in stock (an occasional one is never
-- missing, one followed in stock is missing by its stock).
ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_occasional_not_missing_check";
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_manual_missing_check" CHECK (NOT "missing" OR ("renewal" = 'REGULAR' AND NOT "stockTracked"));

COMMIT;
