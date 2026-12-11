-- A new kind of movement of the stock: « Retour » (`RETURN`), what an item of a shopping list sent back to the store
-- takes out of the stock. Alone in its migration, outside a transaction block: PostgreSQL 9.6 refuses to add a value
-- to an enum inside one. No row changes.
--
-- Read-only check, to run first (the kinds of movements there are now, `RETURN` not among them):
--   SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'StockMovementKind' ORDER BY e.enumsortorder;

ALTER TYPE "StockMovementKind" ADD VALUE 'RETURN';
