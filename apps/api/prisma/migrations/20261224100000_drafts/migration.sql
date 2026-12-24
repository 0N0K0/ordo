-- A draft state on the tasks, routines, forecasts and budgets of the treasury, recurring invoices, shopping lists and
-- lists: a draft is prepared and counts nowhere yet. Every existing row stays active (not a draft). The database holds
-- what a draft is: never archived; on an entry of the treasury, a forecast only; on a task or a routine, a draft along
-- with its parent (`draftByCascade`) is a draft.
BEGIN;

ALTER TABLE "Task" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "draftByCascade" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Routine" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "draftByCascade" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TreasuryEntry" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TreasuryBudget" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RecurringInvoice" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ShoppingList" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "List" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Task" ADD CONSTRAINT "Task_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "Task" ADD CONSTRAINT "Task_draft_by_cascade_check" CHECK (NOT "draftByCascade" OR "draft");
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_draft_by_cascade_check" CHECK (NOT "draftByCascade" OR "draft");
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_draft_forecast_check" CHECK (NOT "draft" OR "status" = 'FORECAST');
ALTER TABLE "TreasuryBudget" ADD CONSTRAINT "TreasuryBudget_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "RecurringInvoice" ADD CONSTRAINT "RecurringInvoice_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "ShoppingList" ADD CONSTRAINT "ShoppingList_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);
ALTER TABLE "List" ADD CONSTRAINT "List_draft_not_archived_check" CHECK (NOT "draft" OR "archivedAt" IS NULL);

COMMIT;
