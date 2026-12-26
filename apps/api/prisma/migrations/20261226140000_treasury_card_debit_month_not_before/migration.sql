-- A deferred debit card never debits a movement before the month of its day: the month of debit of a movement on a
-- card is the month of its day or later, as is that of an occurrence « modifiée » (an exception of a repeated forecast
-- debited another month) for the day it takes place on. Those debited an earlier month (possible before this rule)
-- are moved to the month of their day (data changed: their debit moves to that month). PostgreSQL 9.6 compatible
-- (jsonb_set, WITH ORDINALITY).
--
-- Read-only check, to run first (the movements and exceptions moved to the month of their day):
--   SELECT "id", "label", "date", "debitMonth" FROM "TreasuryEntry" WHERE "debitMonth" < date_trunc('month', "date"::timestamp)::date;
--   SELECT "id", "label", e FROM "TreasuryEntry", jsonb_array_elements("exceptions") AS e
--     WHERE "cardId" IS NOT NULL AND jsonb_typeof("exceptions") = 'array' AND jsonb_typeof(e->'debitMonth') = 'string'
--     AND e->>'debitMonth' < left(COALESCE(e->>'startDate', e->>'date'), 7);
BEGIN;

UPDATE "TreasuryEntry" SET "debitMonth" = date_trunc('month', "date"::timestamp)::date WHERE "debitMonth" < date_trunc('month', "date"::timestamp)::date;

-- An occurrence « modifiée » debited before the month of the day it takes place on: debited that month.
UPDATE "TreasuryEntry" SET "exceptions" = (
  SELECT jsonb_agg(
    CASE
      WHEN jsonb_typeof(e->'debitMonth') = 'string' AND e->>'debitMonth' < left(COALESCE(e->>'startDate', e->>'date'), 7)
        THEN jsonb_set(e, '{debitMonth}', to_jsonb(left(COALESCE(e->>'startDate', e->>'date'), 7)))
      ELSE e
    END
    ORDER BY ord
  )
  FROM jsonb_array_elements("exceptions") WITH ORDINALITY AS item(e, ord)
)
WHERE "cardId" IS NOT NULL AND jsonb_typeof("exceptions") = 'array' AND EXISTS (
  SELECT 1 FROM jsonb_array_elements("exceptions") AS e
  WHERE jsonb_typeof(e->'debitMonth') = 'string' AND e->>'debitMonth' < left(COALESCE(e->>'startDate', e->>'date'), 7)
);

ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_card_month_not_before_check" CHECK ("debitMonth" IS NULL OR "debitMonth" >= date_trunc('month', "date"::timestamp)::date);

COMMIT;
