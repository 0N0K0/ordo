-- A recurring invoice never validates its invoices on its own: its invoices are issued by hand, as drafts, and
-- validated like any invoice. Its "autoFinalize" column goes.
--
-- No other data changes: the recurring invoices, their next issue dates and the invoices they issued stay as they are.
-- Running this twice does nothing more the second time. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: how many recurring invoices there are, how many asked for their invoices to be
-- validated on their own (that choice is dropped), and whether the column still exists (1: it will be removed).
--
--   SELECT
--     (SELECT count(*) FROM "RecurringInvoice") AS recurring_invoices,
--     (SELECT count(*) FROM information_schema.columns WHERE table_name = 'RecurringInvoice' AND column_name = 'autoFinalize') AS auto_finalize_column;
--
--   -- Only while the column exists:
--   SELECT count(*) AS auto_finalized FROM "RecurringInvoice" WHERE "autoFinalize";

ALTER TABLE "RecurringInvoice" DROP COLUMN IF EXISTS "autoFinalize";
