-- Treasury accounts get two roles, each held by one account at most in a workspace: the account of the badge of the
-- menu (its balance of the day instead of all open accounts) and the account invoices and credit notes are collected
-- on by default. Invoices, deposit invoices, credit notes (the models of recurring invoices included) and imported
-- documents get their account of collection (« Compte d'encaissement »); an account documents are collected on cannot
-- be deleted (archived instead). No data changes: no account has a role, no document an account (as before: all
-- accounts, no account). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (accounts, documents and imported documents; none of the new columns yet):
--   SELECT (SELECT count(*) FROM "TreasuryAccount") AS accounts,
--          (SELECT count(*) FROM "AccountingDocument") AS documents,
--          (SELECT count(*) FROM "ImportedDocument") AS imported_documents,
--          (SELECT count(*) FROM information_schema.columns
--            WHERE (table_name = 'TreasuryAccount' AND column_name IN ('navBadge', 'defaultCollection'))
--               OR (table_name IN ('AccountingDocument', 'ImportedDocument') AND column_name = 'collectionAccountId')) AS existing_columns;

ALTER TABLE "TreasuryAccount" ADD COLUMN "navBadge" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TreasuryAccount" ADD COLUMN "defaultCollection" BOOLEAN NOT NULL DEFAULT false;

-- One account of the badge, one account of collection by default, at most, in each workspace.
CREATE UNIQUE INDEX "TreasuryAccount_navBadge_key" ON "TreasuryAccount" ("workspaceId") WHERE "navBadge";
CREATE UNIQUE INDEX "TreasuryAccount_defaultCollection_key" ON "TreasuryAccount" ("workspaceId") WHERE "defaultCollection";

ALTER TABLE "AccountingDocument" ADD COLUMN "collectionAccountId" TEXT;
ALTER TABLE "ImportedDocument" ADD COLUMN "collectionAccountId" TEXT;

CREATE INDEX "AccountingDocument_collectionAccountId_idx" ON "AccountingDocument"("collectionAccountId");
CREATE INDEX "ImportedDocument_collectionAccountId_idx" ON "ImportedDocument"("collectionAccountId");

ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_collectionAccountId_fkey" FOREIGN KEY ("collectionAccountId") REFERENCES "TreasuryAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_collectionAccountId_fkey" FOREIGN KEY ("collectionAccountId") REFERENCES "TreasuryAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
