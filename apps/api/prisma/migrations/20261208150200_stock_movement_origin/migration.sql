-- The origin of a stock movement held by the database: one at most of an item of a shopping list, a sheet, an item of
-- a checklist and an inventory (none: a movement made by hand). No data changes: a row breaking it makes this
-- migration fail, to be fixed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (must be 0):
--   SELECT count(*) FROM "StockMovement" WHERE num_nonnulls("shoppingItemId", "sheetId", "checklistItemId", "countId") > 1;

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_one_origin_check" CHECK (num_nonnulls("shoppingItemId", "sheetId", "checklistItemId", "countId") <= 1);
