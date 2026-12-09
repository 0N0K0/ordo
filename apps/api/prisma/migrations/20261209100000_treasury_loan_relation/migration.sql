-- A line of a treasury entry is a loan only with a relation: deleting a relation takes « Prêt » off its lines first
-- (`deleteRelation`), « Transformer en membre » too. No data changes: a row breaking it makes this migration fail, to be
-- fixed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the count must be 0; otherwise fix those lines in the app first):
--   SELECT count(*) AS loans_without_relation FROM "TreasuryEntryLine" WHERE "loan" AND "relationId" IS NULL;

ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_loan_relation_check" CHECK (NOT "loan" OR "relationId" IS NOT NULL);
