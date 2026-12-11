-- Orders: an order (`ShoppingOrder`) is placed with a store, on a day, with its number and the page of the order on
-- the site of the store; it orders some items of a shopping list (or items of its own, without list), is paid by a
-- treasury entry and is brought by its deliveries (parcels or pickups, each expected between two instants).
--
-- What was on the lists moves to an order, nothing lost:
-- - each list ordered remotely (« commande à distance ») or with deliveries becomes an order of that list (its id:
--   « o » and the id of the list), placed on the day of its entry (when linked), else on the day it was made (in
--   Paris), without store, number nor page; every item of the list is in it (the whole list was ordered);
-- - a list linked to a treasury entry keeps its link (a purchase in a store, paid on the spot), unless it becomes an
--   order: the order then takes the link and the list leaves it. Every item of such a list is in its order, so that
--   the list pays nothing of its own (only its items in no order count for it): kept on both, the entry would pay
--   the same items twice;
-- - its deliveries are those of the order; one without place gets the delivery place of the list; a list ordered
--   remotely with a delivery place and no delivery gets one delivery at that place (its id: « d » and the id of the
--   list), with no item;
-- - the days of a delivery become instants: from the start of its first day, until the end of its last day (23:59),
--   in Paris;
-- - the remote order and its delivery place leave the list.
-- The database holds what goes together: the holder of an item (`holderId`) is its list, else its order, the holder of
-- an order its list, else itself; an item points to its order with its holder (an item of a list is only in an order
-- of its list, an item of its own only in its order), to its delivery with its order (checked at the end of the
-- transaction: an item changes order and leaves its delivery in one write); a delivery only for an item in an order;
-- only an order without list is archived. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (lists becoming orders: ordered remotely, with deliveries; lists linked to an entry,
-- those keeping their link and those whose order takes it; their items moved into the orders; deliveries, those
-- taking the place of their list; deliveries made from the place of a list; deliveries with days; items in a delivery
-- of another list, expected 0, else the new keys refuse them):
--   SELECT
--     (SELECT count(*) FROM "ShoppingList" l WHERE l."remote"
--        OR EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id")) AS orders,
--     (SELECT count(*) FROM "ShoppingList" WHERE "remote") AS lists_remote,
--     (SELECT count(DISTINCT "listId") FROM "ShoppingDelivery") AS lists_with_deliveries,
--     (SELECT count(*) FROM "ShoppingList" l WHERE l."entryId" IS NOT NULL AND NOT l."remote"
--        AND NOT EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id")) AS lists_keeping_their_entry,
--     (SELECT count(*) FROM "ShoppingList" l WHERE l."entryId" IS NOT NULL AND (l."remote"
--        OR EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id"))) AS orders_taking_the_entry,
--     (SELECT count(*) FROM "ShoppingItem" i JOIN "ShoppingList" l ON l."id" = i."listId" WHERE l."remote"
--        OR EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id")) AS items_ordered,
--     (SELECT count(*) FROM "ShoppingDelivery") AS deliveries,
--     (SELECT count(*) FROM "ShoppingDelivery" d JOIN "ShoppingList" l ON l."id" = d."listId" WHERE d."address" IS NULL AND l."deliveryAddress" IS NOT NULL) AS deliveries_taking_the_list_place,
--     (SELECT count(*) FROM "ShoppingList" l WHERE l."remote" AND l."deliveryAddress" IS NOT NULL
--        AND NOT EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id")) AS deliveries_made_from_a_list_place,
--     (SELECT count(*) FROM "ShoppingDelivery" WHERE "windowFrom" IS NOT NULL OR "windowTo" IS NOT NULL) AS deliveries_with_days,
--     (SELECT count(*) FROM "ShoppingItem" i JOIN "ShoppingDelivery" d ON d."id" = i."deliveryId"
--        WHERE d."listId" IS DISTINCT FROM i."listId") AS items_in_a_delivery_of_another_list_expected_0;

BEGIN;

CREATE TABLE "ShoppingOrder" (
    "id" TEXT NOT NULL,
    "listId" TEXT,
    "storeId" TEXT,
    "date" DATE NOT NULL,
    "number" TEXT,
    "url" TEXT,
    "entryId" TEXT,
    "holderId" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingOrder_pkey" PRIMARY KEY ("id")
);

-- One order for each list ordered remotely or with deliveries, paid by the entry of the list.
INSERT INTO "ShoppingOrder" ("id", "listId", "holderId", "date", "entryId", "createdAt", "updatedAt", "workspaceId")
SELECT 'o' || l."id", l."id", l."id",
       COALESCE(e."date", ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Paris')::date),
       l."entryId", l."createdAt", now(), l."workspaceId"
FROM "ShoppingList" l
LEFT JOIN "TreasuryEntry" e ON e."id" = l."entryId"
WHERE l."remote" OR EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id");

-- The order holds the link of its list: the list leaves it.
UPDATE "ShoppingList" l SET "entryId" = NULL FROM "ShoppingOrder" o WHERE o."listId" = l."id" AND o."entryId" IS NOT NULL;

-- Its items: every item of the list; the holder of every item, its list.
ALTER TABLE "ShoppingItem" ADD COLUMN "orderId" TEXT,
ADD COLUMN "holderId" TEXT,
ALTER COLUMN "listId" DROP NOT NULL;
UPDATE "ShoppingItem" SET "holderId" = "listId";
UPDATE "ShoppingItem" i SET "orderId" = o."id" FROM "ShoppingOrder" o WHERE o."listId" = i."listId";
ALTER TABLE "ShoppingItem" ALTER COLUMN "holderId" SET NOT NULL;

-- Its deliveries: those of the list, at the place of the list when they had none.
ALTER TABLE "ShoppingDelivery" ADD COLUMN "orderId" TEXT;
UPDATE "ShoppingDelivery" d SET "orderId" = 'o' || d."listId";
UPDATE "ShoppingDelivery" d SET "address" = l."deliveryAddress", "lat" = l."deliveryLat", "lon" = l."deliveryLon"
FROM "ShoppingList" l WHERE l."id" = d."listId" AND d."address" IS NULL AND l."deliveryAddress" IS NOT NULL;
INSERT INTO "ShoppingDelivery" ("id", "orderId", "pickup", "address", "lat", "lon", "position", "workspaceId")
SELECT 'd' || l."id", 'o' || l."id", false, l."deliveryAddress", l."deliveryLat", l."deliveryLon", 0, l."workspaceId"
FROM "ShoppingList" l
WHERE l."remote" AND l."deliveryAddress" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ShoppingDelivery" d WHERE d."listId" = l."id");

-- Its days become instants: from the start of the first day, until the end of the last one, in Paris.
ALTER TABLE "ShoppingDelivery" ALTER COLUMN "windowFrom" SET DATA TYPE TIMESTAMP(3)
  USING (("windowFrom"::timestamp AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC'),
ALTER COLUMN "windowTo" SET DATA TYPE TIMESTAMP(3)
  USING (((("windowTo"::timestamp + interval '23 hours 59 minutes') AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC'));

ALTER TABLE "ShoppingDelivery" DROP CONSTRAINT "ShoppingDelivery_listId_fkey";
DROP INDEX "ShoppingDelivery_listId_idx";
ALTER TABLE "ShoppingDelivery" DROP COLUMN "listId",
ALTER COLUMN "orderId" SET NOT NULL;

-- The remote order and its place leave the list (its link to an entry stays).
ALTER TABLE "ShoppingList" DROP COLUMN "deliveryAddress",
DROP COLUMN "deliveryLat",
DROP COLUMN "deliveryLon",
DROP COLUMN "remote";

ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_holder_check" CHECK ("holderId" = COALESCE("listId", "id"));
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_archived_without_list_check" CHECK ("archivedAt" IS NULL OR "listId" IS NULL);
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_holder_check" CHECK ("holderId" = COALESCE("listId", "orderId"));
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_delivery_order_check" CHECK ("deliveryId" IS NULL OR "orderId" IS NOT NULL);

CREATE INDEX "ShoppingOrder_listId_idx" ON "ShoppingOrder"("listId");
CREATE INDEX "ShoppingOrder_storeId_idx" ON "ShoppingOrder"("storeId");
CREATE INDEX "ShoppingOrder_entryId_idx" ON "ShoppingOrder"("entryId");
CREATE INDEX "ShoppingOrder_workspaceId_idx" ON "ShoppingOrder"("workspaceId");
CREATE UNIQUE INDEX "ShoppingOrder_id_holderId_key" ON "ShoppingOrder"("id", "holderId");
CREATE INDEX "ShoppingItem_orderId_idx" ON "ShoppingItem"("orderId");
CREATE INDEX "ShoppingItem_holderId_idx" ON "ShoppingItem"("holderId");
CREATE INDEX "ShoppingDelivery_orderId_idx" ON "ShoppingDelivery"("orderId");
CREATE UNIQUE INDEX "ShoppingDelivery_id_orderId_key" ON "ShoppingDelivery"("id", "orderId");
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ShoppingList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "ShoppingStore"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "TreasuryEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_orderId_holderId_fkey" FOREIGN KEY ("orderId", "holderId") REFERENCES "ShoppingOrder"("id", "holderId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_deliveryId_orderId_fkey" FOREIGN KEY ("deliveryId", "orderId") REFERENCES "ShoppingDelivery"("id", "orderId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "ShoppingDelivery" ADD CONSTRAINT "ShoppingDelivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShoppingOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
