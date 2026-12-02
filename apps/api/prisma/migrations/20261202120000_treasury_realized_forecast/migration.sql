-- An actual treasury entry may realize an occurrence of a repeated forecast: it keeps the forecast
-- ("realizedForecastId") and the day of the rule of that occurrence ("realizedDate"). The occurrence takes place (it
-- counts in « N fois ») and is no longer expected; deleting the actual entry makes it expected again; deleting the
-- forecast leaves the actual entry without a link (ON DELETE SET NULL).
--
-- No existing data changes here: both columns start empty (NULL) on every entry. Occurrences realized before keep
-- their « supprimée » exception, without a link. Every step is skipped when already done: running this twice does
-- nothing more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many entries and forecasts there are (none changes), and whether the columns,
-- the foreign key and the index already exist (0: they will be added).
--
--   SELECT
--     (SELECT count(*) FROM "TreasuryEntry") AS entries,
--     (SELECT count(*) FROM "TreasuryEntry" WHERE status = 'FORECAST') AS forecasts,
--     (SELECT count(*) FROM "TreasuryEntry" WHERE status = 'FORECAST' AND recurrence IS NOT NULL) AS repeated_forecasts,
--     (SELECT count(*) FROM information_schema.columns WHERE table_name = 'TreasuryEntry' AND column_name IN ('realizedForecastId', 'realizedDate')) AS realized_columns,
--     (SELECT count(*) FROM pg_constraint WHERE conname = 'TreasuryEntry_realizedForecastId_fkey') AS realized_fkey,
--     (SELECT count(*) FROM pg_indexes WHERE indexname = 'TreasuryEntry_realizedForecastId_idx') AS realized_index;

ALTER TABLE "TreasuryEntry" ADD COLUMN IF NOT EXISTS "realizedForecastId" TEXT;
ALTER TABLE "TreasuryEntry" ADD COLUMN IF NOT EXISTS "realizedDate" DATE;

CREATE INDEX IF NOT EXISTS "TreasuryEntry_realizedForecastId_idx" ON "TreasuryEntry"("realizedForecastId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TreasuryEntry_realizedForecastId_fkey') THEN
    ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_realizedForecastId_fkey" FOREIGN KEY ("realizedForecastId") REFERENCES "TreasuryEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
