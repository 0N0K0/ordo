-- Reception item by item and returns of the items of the shopping lists and orders:
-- - « Manquant » (`missingFromDelivery`): an item its delivery did not bring, not bought, to buy again; never bought
--   (`ShoppingItem_missing_check`); read only with a delivery, cleared by the services when the item leaves it (not by
--   the database: a cascade deleting a delivery and its items in any order never fails on it);
-- - « Remplacé par… » (`replacementId`, a product): the product received instead of its own, whose stock receives the
--   purchase; only once bought, never its own product (`ShoppingItem_replacement_check`); a product deleted leaves it
--   without replacement;
-- - a return (`returnedAt`, `returnedQuantity`: none for all of it, `refundEntryId`: the treasury entry of its refund):
--   only once bought, its quantity positive, a quantity or a refund only with a return (`ShoppingItem_return_check`);
--   an entry deleted leaves it without refund.
-- Nothing is rewritten: every item keeps what it has. The items of a delivery received were ticked as bought by its
-- reception: they are read as received as planned, none missing, none replaced, none returned. PostgreSQL 9.6
-- compatible.
--
-- Read-only check, to run first (items in a delivery received, those of them bought, and the items bought; none of
-- them changes):
--   SELECT
--     (SELECT count(*) FROM "ShoppingItem" i JOIN "ShoppingDelivery" d ON d."id" = i."deliveryId" WHERE d."receivedAt" IS NOT NULL) AS items_of_received_deliveries,
--     (SELECT count(*) FROM "ShoppingItem" i JOIN "ShoppingDelivery" d ON d."id" = i."deliveryId" WHERE d."receivedAt" IS NOT NULL AND i."purchasedAt" IS NOT NULL) AS of_them_bought,
--     (SELECT count(*) FROM "ShoppingItem" WHERE "purchasedAt" IS NOT NULL) AS items_bought;

BEGIN;

ALTER TABLE "ShoppingItem" ADD COLUMN "missingFromDelivery" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "replacementId" TEXT,
ADD COLUMN "returnedAt" TIMESTAMP(3),
ADD COLUMN "returnedQuantity" DECIMAL(12,3),
ADD COLUMN "refundEntryId" TEXT;

ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_missing_check" CHECK (NOT "missingFromDelivery" OR "purchasedAt" IS NULL);
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_replacement_check" CHECK ("replacementId" IS NULL OR ("purchasedAt" IS NOT NULL AND "replacementId" IS DISTINCT FROM "productId"));
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_return_check" CHECK (
  ("returnedAt" IS NULL OR "purchasedAt" IS NOT NULL)
  AND ("returnedAt" IS NOT NULL OR ("returnedQuantity" IS NULL AND "refundEntryId" IS NULL))
  AND ("returnedQuantity" IS NULL OR "returnedQuantity" > 0)
);

CREATE INDEX "ShoppingItem_replacementId_idx" ON "ShoppingItem"("replacementId");
CREATE INDEX "ShoppingItem_refundEntryId_idx" ON "ShoppingItem"("refundEntryId");
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_replacementId_fkey" FOREIGN KEY ("replacementId") REFERENCES "ShoppingProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_refundEntryId_fkey" FOREIGN KEY ("refundEntryId") REFERENCES "TreasuryEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
