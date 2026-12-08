-- « L’un ou l’autre » of the treasury held by the database: an entry has a client or a counterparty, not both; a line
-- and a budget are for a member or a relation, not both; a settlement settles a document of Ordo or an imported one,
-- exactly one. The API already refuses the rest; these checks are its safety net. No data changes: a row breaking one
-- of them makes this migration fail, to be fixed by hand first. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (each count must be 0; otherwise fix those rows in the app first):
--   SELECT (SELECT count(*) FROM "TreasuryEntry" WHERE "clientId" IS NOT NULL AND "counterpartyId" IS NOT NULL) AS entries_client_and_counterparty,
--          (SELECT count(*) FROM "TreasuryEntryLine" WHERE "memberId" IS NOT NULL AND "relationId" IS NOT NULL) AS lines_member_and_relation,
--          (SELECT count(*) FROM "TreasuryBudget" WHERE "memberId" IS NOT NULL AND "relationId" IS NOT NULL) AS budgets_member_and_relation,
--          (SELECT count(*) FROM "TreasuryAllocation" WHERE num_nonnulls("documentId", "importedDocumentId") <> 1) AS settlements_not_one_document;

ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_client_or_counterparty_check" CHECK ("clientId" IS NULL OR "counterpartyId" IS NULL);
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_member_or_relation_check" CHECK ("memberId" IS NULL OR "relationId" IS NULL);
ALTER TABLE "TreasuryBudget" ADD CONSTRAINT "TreasuryBudget_member_or_relation_check" CHECK ("memberId" IS NULL OR "relationId" IS NULL);
ALTER TABLE "TreasuryAllocation" ADD CONSTRAINT "TreasuryAllocation_one_document_check" CHECK (num_nonnulls("documentId", "importedDocumentId") = 1);
