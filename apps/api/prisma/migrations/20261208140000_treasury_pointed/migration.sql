-- Treasury entries and the lines of their split get their pointing (« Pointé »): ticked off against a statement (the
-- statement of the bank, or that of a deferred debit card for the purchases on the lines), each on its own. Only an
-- actual entry is pointed (a database check); the lines of a forecast are never pointed (checked by the API). No data
-- changes: nothing is pointed. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (entries by status, lines; none of the new columns yet):
--   SELECT (SELECT count(*) FROM "TreasuryEntry" WHERE "status" = 'ACTUAL') AS actual_entries,
--          (SELECT count(*) FROM "TreasuryEntry" WHERE "status" = 'FORECAST') AS forecasts,
--          (SELECT count(*) FROM "TreasuryEntryLine") AS lines,
--          (SELECT count(*) FROM information_schema.columns
--            WHERE table_name IN ('TreasuryEntry', 'TreasuryEntryLine') AND column_name = 'pointed') AS existing_columns;

ALTER TABLE "TreasuryEntry" ADD COLUMN "pointed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TreasuryEntryLine" ADD COLUMN "pointed" BOOLEAN NOT NULL DEFAULT false;

-- A forecast is never pointed.
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_pointed_actual_check" CHECK (NOT "pointed" OR "status" = 'ACTUAL');
