-- A movement of stock keeps the date of its lot when it was made: an item unticked gives back what it took to a lot of
-- that date once its own lot is gone (emptied, removed). The movements whose lot is still there get its date; those
-- whose lot is gone already stay without (their date is unknown).
--
-- Read-only check, to run first (movements that get a date, and those that stay without one):
--   SELECT count(*) FILTER (WHERE l."expiresAt" IS NOT NULL) AS dated, count(*) FILTER (WHERE m."lotId" IS NULL) AS without_lot
--   FROM "StockMovement" m LEFT JOIN "StockLot" l ON l.id = m."lotId";

ALTER TABLE "StockMovement" ADD COLUMN "lotExpiresAt" DATE;

UPDATE "StockMovement" m SET "lotExpiresAt" = l."expiresAt" FROM "StockLot" l WHERE l.id = m."lotId" AND l."expiresAt" IS NOT NULL;
