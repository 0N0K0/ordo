-- A line of a list that holds another list has its multiplier: `ListItem_one_target_check` refuses a contained list
-- without one (a missing multiplier made the check unknown, so passed). No row to convert: the service always writes
-- the multiplier of a contained list; a row without one stops the migration.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (0 expected):
--   SELECT count(*) FROM "ListItem" WHERE "childListId" IS NOT NULL AND "multiplier" IS NULL;

BEGIN;

ALTER TABLE "ListItem" DROP CONSTRAINT "ListItem_one_target_check";
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_one_target_check" CHECK (
  ("childListId" IS NULL AND "label" IS NOT NULL AND "multiplier" IS NULL)
  OR ("childListId" IS NOT NULL AND "label" IS NULL AND "productId" IS NULL AND "quantity" IS NULL AND "unitId" IS NULL
      AND "multiplier" IS NOT NULL AND "multiplier" > 0)
);

COMMIT;
