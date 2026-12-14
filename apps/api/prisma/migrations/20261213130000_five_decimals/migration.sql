-- Every number that is not whole is kept with 5 decimals: the unit prices, quantities, rates and discounts of the
-- accounting lines and of the catalog, the deposit and the global discount of a document, the lines of a split in
-- percent, the budgets, the prices, quantities and stock thresholds of the shopping, the stock, the lists, their
-- multipliers and the checklists. Each column keeps as many digits before the decimal mark as before: no value stored
-- changes, none can overflow.
--
-- Stay to the cent, unchanged: the amounts of the treasury movements (`TreasuryEntry`), of their allocations and of the
-- opening balance of an account, and the totals of the accounting documents (`AccountingDocument.total*`,
-- `ImportedDocument.total*`).
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the largest value of each column, which must stay below 10 ^ its digits before the
-- decimal mark: 10 for 15,5, 11 for 16,5, 9 for 14,5, 6 for 11,5, 3 for 8,5):
--   SELECT
--     (SELECT max(greatest(abs("depositValue"), abs("globalDiscountValue"))) FROM "AccountingDocument") AS document_values,
--     (SELECT max(greatest(abs("quantity"), abs("unitPrice"), abs("vatRate"), abs(coalesce("discountValue", 0)))) FROM "AccountingLine") AS lines,
--     (SELECT max(greatest(abs("unitPrice"), abs("vatRate"))) FROM "CatalogItem") AS catalog,
--     (SELECT max(abs("value")) FROM "TreasuryEntryLine") AS split_lines,
--     (SELECT max(abs("amount")) FROM "TreasuryBudget") AS budgets,
--     (SELECT max(greatest("unitPrice", "stockThreshold", "lastPrice")) FROM "ShoppingProduct") AS products,
--     (SELECT max(greatest("quantity", "wanted", "stockTaken", "unitPrice", "returnedQuantity")) FROM "ShoppingItem") AS items,
--     (SELECT max(abs("quantity")) FROM "StockLot") AS lots,
--     (SELECT max(abs("quantity")) FROM "StockMovement") AS movements,
--     (SELECT max(greatest("multiplier", "quantity")) FROM "ListItem") AS list_items,
--     (SELECT max("needed") FROM "ShoppingItemSource") AS item_sources,
--     (SELECT max("quantity") FROM "ChecklistItemSource") AS checklist_sources,
--     (SELECT max("multiplier") FROM "ListLink") AS list_links,
--     (SELECT max("quantity") FROM "ChecklistItem") AS checklist_items;

BEGIN;

ALTER TABLE "AccountingDocument"
  ALTER COLUMN "depositValue" TYPE DECIMAL(15,5),
  ALTER COLUMN "globalDiscountValue" TYPE DECIMAL(15,5);

ALTER TABLE "AccountingLine"
  ALTER COLUMN "quantity" TYPE DECIMAL(16,5),
  ALTER COLUMN "unitPrice" TYPE DECIMAL(15,5),
  ALTER COLUMN "vatRate" TYPE DECIMAL(8,5),
  ALTER COLUMN "discountValue" TYPE DECIMAL(15,5);

ALTER TABLE "CatalogItem"
  ALTER COLUMN "unitPrice" TYPE DECIMAL(15,5),
  ALTER COLUMN "vatRate" TYPE DECIMAL(8,5);

ALTER TABLE "TreasuryEntryLine" ALTER COLUMN "value" TYPE DECIMAL(15,5);

ALTER TABLE "TreasuryBudget" ALTER COLUMN "amount" TYPE DECIMAL(15,5);

ALTER TABLE "ShoppingProduct"
  ALTER COLUMN "unitPrice" TYPE DECIMAL(15,5),
  ALTER COLUMN "stockThreshold" TYPE DECIMAL(14,5),
  ALTER COLUMN "lastPrice" TYPE DECIMAL(15,5);

ALTER TABLE "ShoppingItem"
  ALTER COLUMN "quantity" TYPE DECIMAL(14,5),
  ALTER COLUMN "wanted" TYPE DECIMAL(14,5),
  ALTER COLUMN "stockTaken" TYPE DECIMAL(14,5),
  ALTER COLUMN "unitPrice" TYPE DECIMAL(15,5),
  ALTER COLUMN "returnedQuantity" TYPE DECIMAL(14,5);

ALTER TABLE "StockLot" ALTER COLUMN "quantity" TYPE DECIMAL(14,5);

ALTER TABLE "StockMovement" ALTER COLUMN "quantity" TYPE DECIMAL(14,5);

ALTER TABLE "ListItem"
  ALTER COLUMN "multiplier" TYPE DECIMAL(11,5),
  ALTER COLUMN "quantity" TYPE DECIMAL(14,5);

ALTER TABLE "ShoppingItemSource" ALTER COLUMN "needed" TYPE DECIMAL(14,5);

ALTER TABLE "ChecklistItemSource" ALTER COLUMN "quantity" TYPE DECIMAL(14,5);

ALTER TABLE "ListLink" ALTER COLUMN "multiplier" TYPE DECIMAL(11,5);

ALTER TABLE "ChecklistItem" ALTER COLUMN "quantity" TYPE DECIMAL(14,5);

COMMIT;
