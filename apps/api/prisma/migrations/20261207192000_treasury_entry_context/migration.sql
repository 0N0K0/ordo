-- A treasury entry has a context of its own (none: everyday spending, « Quotidien »), as a line has: the entry that is
-- not split carries it, a split one has its contexts on its lines. A context deleted leaves its entries without
-- context. No data changes: every entry starts without context. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (entries, those not split, which may now be given a context):
--   SELECT count(*) AS entries, count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM "TreasuryEntryLine" l WHERE l."entryId" = e.id)) AS not_split
--   FROM "TreasuryEntry" e;

ALTER TABLE "TreasuryEntry" ADD COLUMN "contextId" TEXT;

CREATE INDEX "TreasuryEntry_contextId_idx" ON "TreasuryEntry"("contextId");

ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_contextId_fkey" FOREIGN KEY ("contextId") REFERENCES "TreasuryContext"("id") ON DELETE SET NULL ON UPDATE CASCADE;
