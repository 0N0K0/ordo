-- Deferred debit cards: a card is on an account, with a payment method and a day of debit (1 to 31); a movement (an
-- actual entry or a forecast) may be on a card, with the month the card debits it (its first day): both or neither.
-- Its account and its payment method are then the card's, held by two keys pointing at the card with them (a card
-- changing account or payment method changes those of its movements). A month of a card debited (« prélèvement
-- effectué ») is a row with its day. No data changes: no card, no movement on a card. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (none of the new table and columns yet):
--   SELECT to_regclass('"TreasuryCard"') AS cards, to_regclass('"TreasuryCardDebitDone"') AS debits_done;
--   SELECT count(*) AS card_columns FROM information_schema.columns WHERE table_name = 'TreasuryEntry' AND column_name IN ('cardId', 'debitMonth');
BEGIN;

-- AlterTable
ALTER TABLE "TreasuryEntry" ADD COLUMN "cardId" TEXT;
ALTER TABLE "TreasuryEntry" ADD COLUMN "debitMonth" DATE;

-- CreateTable
CREATE TABLE "TreasuryCard" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "iconId" TEXT,
    "color" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "accountId" TEXT NOT NULL,
    "methodId" TEXT NOT NULL,
    "debitDay" INTEGER NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryCard_pkey" PRIMARY KEY ("id"),
    -- A day of the month (one the month has not: its last day).
    CONSTRAINT "TreasuryCard_debit_day_check" CHECK ("debitDay" BETWEEN 1 AND 31)
);

-- CreateTable
CREATE TABLE "TreasuryCardDebitDone" (
    "cardId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "doneOn" DATE NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryCardDebitDone_pkey" PRIMARY KEY ("cardId","month"),
    -- A month, by its first day.
    CONSTRAINT "TreasuryCardDebitDone_month_check" CHECK (EXTRACT(DAY FROM "month") = 1)
);

-- On a card: its month of debit (a first day), both or neither; its payment method never none (the key holding it
-- checks nothing when a column of it is empty).
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_card_debit_month_check" CHECK (("cardId" IS NULL) = ("debitMonth" IS NULL) AND ("debitMonth" IS NULL OR EXTRACT(DAY FROM "debitMonth") = 1));
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_card_method_check" CHECK ("cardId" IS NULL OR "methodId" IS NOT NULL);
-- A repeated forecast on a card: debited the month of its first day or the next one (each occurrence the same).
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_card_repeated_month_check" CHECK ("cardId" IS NULL OR "status" <> 'FORECAST' OR "recurrence" IS NULL OR jsonb_typeof("recurrence") = 'null' OR "debitMonth" = date_trunc('month', "date")::date OR "debitMonth" = (date_trunc('month', "date") + interval '1 month')::date);

-- CreateIndex
CREATE INDEX "TreasuryCard_accountId_idx" ON "TreasuryCard"("accountId");
CREATE INDEX "TreasuryCard_methodId_idx" ON "TreasuryCard"("methodId");
CREATE INDEX "TreasuryCard_workspaceId_idx" ON "TreasuryCard"("workspaceId");
CREATE UNIQUE INDEX "TreasuryCard_workspaceId_label_key" ON "TreasuryCard"("workspaceId", "label");
CREATE UNIQUE INDEX "TreasuryCard_id_workspaceId_key" ON "TreasuryCard"("id", "workspaceId");
CREATE UNIQUE INDEX "TreasuryCard_id_accountId_workspaceId_key" ON "TreasuryCard"("id", "accountId", "workspaceId");
CREATE UNIQUE INDEX "TreasuryCard_id_methodId_workspaceId_key" ON "TreasuryCard"("id", "methodId", "workspaceId");
CREATE INDEX "TreasuryCardDebitDone_workspaceId_idx" ON "TreasuryCardDebitDone"("workspaceId");
CREATE INDEX "TreasuryEntry_cardId_debitMonth_idx" ON "TreasuryEntry"("cardId", "debitMonth");

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_cardId_accountId_workspaceId_fkey" FOREIGN KEY ("cardId", "accountId", "workspaceId") REFERENCES "TreasuryCard"("id", "accountId", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_cardId_methodId_workspaceId_fkey" FOREIGN KEY ("cardId", "methodId", "workspaceId") REFERENCES "TreasuryCard"("id", "methodId", "workspaceId") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "TreasuryCard" ADD CONSTRAINT "TreasuryCard_iconId_fkey" FOREIGN KEY ("iconId") REFERENCES "Icon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TreasuryCard" ADD CONSTRAINT "TreasuryCard_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "TreasuryCard" ADD CONSTRAINT "TreasuryCard_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "TreasuryAccount"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryCard" ADD CONSTRAINT "TreasuryCard_methodId_workspaceId_fkey" FOREIGN KEY ("methodId", "workspaceId") REFERENCES "TreasuryPaymentMethod"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryCard" ADD CONSTRAINT "TreasuryCard_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryCardDebitDone" ADD CONSTRAINT "TreasuryCardDebitDone_cardId_workspaceId_fkey" FOREIGN KEY ("cardId", "workspaceId") REFERENCES "TreasuryCard"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreasuryCardDebitDone" ADD CONSTRAINT "TreasuryCardDebitDone_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
