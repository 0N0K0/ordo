-- Treasury categories become sets and lose their direction:
-- * an entry, a split line and a budget have several categories (a set; a budget at least one), and so have the
--   invoicing settings (categories of the payments of invoices, of the refunds of credit notes): each category it had
--   becomes a one-element set (none: an empty set), then the single category columns are dropped;
-- * the two trees of categories (money in, money out) become one: parents are kept; two categories of the same
--   workspace and parent sharing a label, one of money in and one of money out, are renamed « X (entrée) » and
--   « X (sortie) »; siblings are numbered again, those of money in first, each tree in its order; the direction
--   column and its type are dropped;
-- * a budget's amount is signed by the direction its category had: negative for money out (spending allowed),
--   positive for money in (income expected).
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (what is converted, and the categories renamed):
--   SELECT 'entries with a category' AS what, count(*) FROM "TreasuryEntry" WHERE "categoryId" IS NOT NULL
--   UNION ALL SELECT 'lines with a category', count(*) FROM "TreasuryEntryLine" WHERE "categoryId" IS NOT NULL
--   UNION ALL SELECT 'budgets', count(*) FROM "TreasuryBudget"
--   UNION ALL SELECT 'budgets of money out (amount negated)', count(*) FROM "TreasuryBudget" b JOIN "TreasuryCategory" c ON c.id = b."categoryId" WHERE c.direction = 'OUT'
--   UNION ALL SELECT 'invoicing settings with a category', count(*) FROM "CompanyProfile" WHERE "invoiceCategoryId" IS NOT NULL OR "creditNoteCategoryId" IS NOT NULL
--   UNION ALL SELECT 'categories renamed', count(*) FROM "TreasuryCategory" c WHERE EXISTS (
--     SELECT 1 FROM "TreasuryCategory" o WHERE o."workspaceId" = c."workspaceId" AND o.id <> c.id AND o.direction <> c.direction
--       AND o.label = c.label AND (o."parentId" = c."parentId" OR (o."parentId" IS NULL AND c."parentId" IS NULL)));
--   UNION ALL SELECT 'renamed onto a sibling label (collision)', count(*) FROM "TreasuryCategory" c WHERE EXISTS (
--     SELECT 1 FROM "TreasuryCategory" o WHERE o."workspaceId" = c."workspaceId" AND o.id <> c.id AND o.direction <> c.direction
--       AND o.label = c.label AND (o."parentId" = c."parentId" OR (o."parentId" IS NULL AND c."parentId" IS NULL)))
--     AND EXISTS (SELECT 1 FROM "TreasuryCategory" s WHERE s."workspaceId" = c."workspaceId" AND s.id <> c.id
--       AND s.label = left(c.label, 240) || CASE WHEN c.direction = 'IN' THEN ' (entrée)' ELSE ' (sortie)' END
--       AND (s."parentId" = c."parentId" OR (s."parentId" IS NULL AND c."parentId" IS NULL)));

-- Sets of categories.
CREATE TABLE "_TreasuryEntryCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TreasuryEntryCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_TreasuryEntryCategories_B_index" ON "_TreasuryEntryCategories"("B");
ALTER TABLE "_TreasuryEntryCategories" ADD CONSTRAINT "_TreasuryEntryCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "TreasuryCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryEntryCategories" ADD CONSTRAINT "_TreasuryEntryCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_TreasuryLineCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TreasuryLineCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_TreasuryLineCategories_B_index" ON "_TreasuryLineCategories"("B");
ALTER TABLE "_TreasuryLineCategories" ADD CONSTRAINT "_TreasuryLineCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "TreasuryCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryLineCategories" ADD CONSTRAINT "_TreasuryLineCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryEntryLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_TreasuryBudgetCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TreasuryBudgetCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_TreasuryBudgetCategories_B_index" ON "_TreasuryBudgetCategories"("B");
ALTER TABLE "_TreasuryBudgetCategories" ADD CONSTRAINT "_TreasuryBudgetCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "TreasuryBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryBudgetCategories" ADD CONSTRAINT "_TreasuryBudgetCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_InvoiceCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_InvoiceCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_InvoiceCategories_B_index" ON "_InvoiceCategories"("B");
ALTER TABLE "_InvoiceCategories" ADD CONSTRAINT "_InvoiceCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_InvoiceCategories" ADD CONSTRAINT "_InvoiceCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_CreditNoteCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_CreditNoteCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_CreditNoteCategories_B_index" ON "_CreditNoteCategories"("B");
ALTER TABLE "_CreditNoteCategories" ADD CONSTRAINT "_CreditNoteCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CreditNoteCategories" ADD CONSTRAINT "_CreditNoteCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Each category held becomes a one-element set.
INSERT INTO "_TreasuryEntryCategories" ("A", "B") SELECT "categoryId", id FROM "TreasuryEntry" WHERE "categoryId" IS NOT NULL;
INSERT INTO "_TreasuryLineCategories" ("A", "B") SELECT "categoryId", id FROM "TreasuryEntryLine" WHERE "categoryId" IS NOT NULL;
INSERT INTO "_TreasuryBudgetCategories" ("A", "B") SELECT id, "categoryId" FROM "TreasuryBudget";
INSERT INTO "_InvoiceCategories" ("A", "B") SELECT id, "invoiceCategoryId" FROM "CompanyProfile" WHERE "invoiceCategoryId" IS NOT NULL;
INSERT INTO "_CreditNoteCategories" ("A", "B") SELECT id, "creditNoteCategoryId" FROM "CompanyProfile" WHERE "creditNoteCategoryId" IS NOT NULL;

-- A budget of money out: its amount negative.
UPDATE "TreasuryBudget" b SET amount = -b.amount FROM "TreasuryCategory" c WHERE c.id = b."categoryId" AND c.direction = 'OUT';

-- One tree: a label shared by a category of money in and one of money out under the same parent tells their direction.
UPDATE "TreasuryCategory" c
SET label = left(c.label, 240) || CASE WHEN c.direction = 'IN' THEN ' (entrée)' ELSE ' (sortie)' END
WHERE EXISTS (
  SELECT 1 FROM "TreasuryCategory" o
  WHERE o."workspaceId" = c."workspaceId" AND o.id <> c.id AND o.direction <> c.direction AND o.label = c.label
    AND (o."parentId" = c."parentId" OR (o."parentId" IS NULL AND c."parentId" IS NULL))
);

-- Siblings numbered again: money in first, each tree in its order.
UPDATE "TreasuryCategory" c
SET position = ranked.rank - 1
FROM (
  SELECT id, row_number() OVER (PARTITION BY "workspaceId", "parentId" ORDER BY direction, position, label, id) AS rank
  FROM "TreasuryCategory"
) ranked
WHERE ranked.id = c.id;

-- The single category columns, and the direction of the categories.
ALTER TABLE "TreasuryEntry" DROP COLUMN "categoryId";
ALTER TABLE "TreasuryEntryLine" DROP COLUMN "categoryId";
ALTER TABLE "TreasuryBudget" DROP COLUMN "categoryId";
ALTER TABLE "CompanyProfile" DROP COLUMN "invoiceCategoryId", DROP COLUMN "creditNoteCategoryId";
ALTER TABLE "TreasuryCategory" DROP COLUMN "direction";
DROP TYPE "TreasuryDirection";
