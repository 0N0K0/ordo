-- A line of a split entry has a payer or payee of its own (a counterparty), a link (url), and may realize an
-- occurrence of a repeated forecast (the forecast and the day of its rule), as an actual entry does: a purchase paid by
-- a deferred debit card, moved into the split of the monthly withdrawal, keeps them. A counterparty deleted leaves its
-- lines without one; a forecast deleted leaves the lines that realized it without link. No data changes: every line
-- starts without them. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (lines, entries realizing an occurrence: they all realize the whole occurrence, as
-- before; none is changed; no type of that name yet):
--   SELECT (SELECT count(*) FROM "TreasuryEntryLine") AS lines,
--          (SELECT count(*) FROM "TreasuryEntry" WHERE "realizedForecastId" IS NOT NULL) AS realizing_entries,
--          (SELECT count(*) FROM pg_type WHERE typname = 'TreasuryRealizedPart') AS existing_type;

ALTER TABLE "TreasuryEntryLine" ADD COLUMN "counterpartyId" TEXT;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "url" TEXT;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedForecastId" TEXT;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedDate" DATE;

CREATE INDEX "TreasuryEntryLine_counterpartyId_idx" ON "TreasuryEntryLine"("counterpartyId");
CREATE INDEX "TreasuryEntryLine_realizedForecastId_idx" ON "TreasuryEntryLine"("realizedForecastId");

ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "TreasuryCounterparty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_realizedForecastId_fkey" FOREIGN KEY ("realizedForecastId") REFERENCES "TreasuryEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- An actual entry, or a line of one, may realize a part of an occurrence of a split forecast only: one of its lines
-- (`LINE`, the line kept by a foreign key and the amount it expected: deleted, the part stays realized and its amount is
-- not expected again) or what
-- its lines leave (`REST`); `WHOLE` (every row today) realizes all of it, as before.
CREATE TYPE "TreasuryRealizedPart" AS ENUM ('WHOLE', 'LINE', 'REST');

ALTER TABLE "TreasuryEntry" ADD COLUMN "realizedPart" "TreasuryRealizedPart" NOT NULL DEFAULT 'WHOLE';
ALTER TABLE "TreasuryEntry" ADD COLUMN "realizedLineId" TEXT;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedPart" "TreasuryRealizedPart" NOT NULL DEFAULT 'WHOLE';
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedLineId" TEXT;
-- Part `LINE`: the amount that line expected, kept once the line is deleted (what its lines leave does not take it back).
ALTER TABLE "TreasuryEntry" ADD COLUMN "realizedExpected" DECIMAL(14,4);
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedExpected" DECIMAL(14,4);
-- It also realizes what the lines of the forecast leave (`REST`), paid with nothing left for it: the occurrence settled.
ALTER TABLE "TreasuryEntry" ADD COLUMN "realizedWithRest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "realizedWithRest" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "TreasuryEntry_realizedLineId_idx" ON "TreasuryEntry"("realizedLineId");
CREATE INDEX "TreasuryEntryLine_realizedLineId_idx" ON "TreasuryEntryLine"("realizedLineId");

ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_realizedLineId_fkey" FOREIGN KEY ("realizedLineId") REFERENCES "TreasuryEntryLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_realizedLineId_fkey" FOREIGN KEY ("realizedLineId") REFERENCES "TreasuryEntryLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
