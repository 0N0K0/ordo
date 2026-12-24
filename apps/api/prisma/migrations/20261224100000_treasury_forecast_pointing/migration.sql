-- A forecast is pointed too (ticked off against the statement of its account), staying a forecast: a simple forecast as
-- a whole (its column "pointed", and those of its lines), a repeated one occurrence by occurrence, each occurrence (the
-- forecast and the day of its rule) and the part of each of its lines in it a row of its own. A repeated forecast
-- itself is never pointed (a database check). No data changes: nothing is pointed. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (pointed entries by status, none of the new tables yet):
--   SELECT "status", count(*) FROM "TreasuryEntry" WHERE "pointed" GROUP BY "status";
--   SELECT count(*) AS pointed_repeated FROM "TreasuryEntry" WHERE "pointed" AND "recurrence" IS NOT NULL AND jsonb_typeof("recurrence") <> 'null';
--   SELECT to_regclass('"TreasuryPointedOccurrence"') AS occurrences, to_regclass('"TreasuryPointedLineOccurrence"') AS line_occurrences;
BEGIN;

ALTER TABLE "TreasuryEntry" DROP CONSTRAINT "TreasuryEntry_pointed_actual_check";
-- A repeated forecast is pointed occurrence by occurrence, never as a whole.
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_pointed_not_repeated_check" CHECK (NOT "pointed" OR "recurrence" IS NULL OR jsonb_typeof("recurrence") = 'null');

-- CreateTable
CREATE TABLE "TreasuryPointedOccurrence" (
    "entryId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryPointedOccurrence_pkey" PRIMARY KEY ("entryId","day")
);

-- CreateTable
CREATE TABLE "TreasuryPointedLineOccurrence" (
    "lineId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryPointedLineOccurrence_pkey" PRIMARY KEY ("lineId","day")
);

-- CreateIndex
CREATE INDEX "TreasuryPointedOccurrence_workspaceId_idx" ON "TreasuryPointedOccurrence"("workspaceId");

-- CreateIndex
CREATE INDEX "TreasuryPointedLineOccurrence_workspaceId_idx" ON "TreasuryPointedLineOccurrence"("workspaceId");

-- AddForeignKey
ALTER TABLE "TreasuryPointedOccurrence" ADD CONSTRAINT "TreasuryPointedOccurrence_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryPointedOccurrence" ADD CONSTRAINT "TreasuryPointedOccurrence_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryPointedLineOccurrence" ADD CONSTRAINT "TreasuryPointedLineOccurrence_lineId_workspaceId_fkey" FOREIGN KEY ("lineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryPointedLineOccurrence" ADD CONSTRAINT "TreasuryPointedLineOccurrence_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
