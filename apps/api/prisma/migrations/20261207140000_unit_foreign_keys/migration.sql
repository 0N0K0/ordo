-- Each line with a unit (products, items of shopping lists, of the stock, of sheets, of checklists) points to it by
-- its id instead of keeping its label as text: a unit renamed changes nowhere else, deleted it leaves the lines without
-- unit (their quantity kept). A unit typed matches the unit of its workspace of the same name, case aside; one that
-- matches none is created, after the others. Two units of a workspace whose names differ only by case: the lines go to
-- the first (not archived first, then in their order), as a line matching only an archived unit goes to it.
--
-- Read-only check, to run first (the units that will be created):
--   SELECT u."workspaceId", u.unit FROM (SELECT "workspaceId", "unit" FROM "ShoppingProduct" WHERE "unit" IS NOT NULL AND btrim("unit") <> '' UNION SELECT "workspaceId", "unit" FROM "ShoppingItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> '' UNION SELECT "workspaceId", "unit" FROM "StockItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> '' UNION SELECT "workspaceId", "unit" FROM "SheetItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> '' UNION SELECT "workspaceId", "unit" FROM "ChecklistItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> '') u
--   WHERE NOT EXISTS (SELECT 1 FROM "ShoppingUnit" s WHERE s."workspaceId" = u."workspaceId" AND lower(s.label) = lower(btrim(u.unit)))
--   GROUP BY 1, 2;
-- and the units whose names differ only by case (their lines would go to one of them):
--   SELECT "workspaceId", lower(label), count(*) FROM "ShoppingUnit" GROUP BY 1, 2 HAVING count(*) > 1;

-- The units typed that match none, created (one per name, case aside), after the others of their workspace.
INSERT INTO "ShoppingUnit" ("id", "label", "color", "position", "createdAt", "workspaceId")
SELECT 'u' || md5(random()::text || n."workspaceId" || n.label), n.label, 'gray',
       COALESCE((SELECT max(s.position) FROM "ShoppingUnit" s WHERE s."workspaceId" = n."workspaceId"), -1)
         + row_number() OVER (PARTITION BY n."workspaceId" ORDER BY n.label),
       now(), n."workspaceId"
FROM (
  SELECT u."workspaceId", min(btrim(u.unit)) AS label
  FROM (
    SELECT "workspaceId", "unit" FROM "ShoppingProduct" WHERE "unit" IS NOT NULL AND btrim("unit") <> ''
    UNION SELECT "workspaceId", "unit" FROM "ShoppingItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> ''
    UNION SELECT "workspaceId", "unit" FROM "StockItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> ''
    UNION SELECT "workspaceId", "unit" FROM "SheetItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> ''
    UNION SELECT "workspaceId", "unit" FROM "ChecklistItem" WHERE "unit" IS NOT NULL AND btrim("unit") <> ''
  ) u
  WHERE NOT EXISTS (SELECT 1 FROM "ShoppingUnit" s WHERE s."workspaceId" = u."workspaceId" AND lower(s.label) = lower(btrim(u.unit)))
  GROUP BY u."workspaceId", lower(btrim(u.unit))
) n;

ALTER TABLE "ShoppingProduct" ADD COLUMN "unitId" TEXT;
UPDATE "ShoppingProduct" t SET "unitId" = (
  SELECT s.id FROM "ShoppingUnit" s
  WHERE s."workspaceId" = t."workspaceId" AND lower(s.label) = lower(btrim(t.unit))
  ORDER BY (s."archivedAt" IS NOT NULL), s.position, s.id LIMIT 1
) WHERE t.unit IS NOT NULL AND btrim(t.unit) <> '';
ALTER TABLE "ShoppingProduct" DROP COLUMN "unit";
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ShoppingUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ShoppingProduct_unitId_idx" ON "ShoppingProduct"("unitId");

ALTER TABLE "ShoppingItem" ADD COLUMN "unitId" TEXT;
UPDATE "ShoppingItem" t SET "unitId" = (
  SELECT s.id FROM "ShoppingUnit" s
  WHERE s."workspaceId" = t."workspaceId" AND lower(s.label) = lower(btrim(t.unit))
  ORDER BY (s."archivedAt" IS NOT NULL), s.position, s.id LIMIT 1
) WHERE t.unit IS NOT NULL AND btrim(t.unit) <> '';
ALTER TABLE "ShoppingItem" DROP COLUMN "unit";
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ShoppingUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ShoppingItem_unitId_idx" ON "ShoppingItem"("unitId");

ALTER TABLE "StockItem" ADD COLUMN "unitId" TEXT;
UPDATE "StockItem" t SET "unitId" = (
  SELECT s.id FROM "ShoppingUnit" s
  WHERE s."workspaceId" = t."workspaceId" AND lower(s.label) = lower(btrim(t.unit))
  ORDER BY (s."archivedAt" IS NOT NULL), s.position, s.id LIMIT 1
) WHERE t.unit IS NOT NULL AND btrim(t.unit) <> '';
ALTER TABLE "StockItem" DROP COLUMN "unit";
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ShoppingUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "StockItem_unitId_idx" ON "StockItem"("unitId");

ALTER TABLE "SheetItem" ADD COLUMN "unitId" TEXT;
UPDATE "SheetItem" t SET "unitId" = (
  SELECT s.id FROM "ShoppingUnit" s
  WHERE s."workspaceId" = t."workspaceId" AND lower(s.label) = lower(btrim(t.unit))
  ORDER BY (s."archivedAt" IS NOT NULL), s.position, s.id LIMIT 1
) WHERE t.unit IS NOT NULL AND btrim(t.unit) <> '';
ALTER TABLE "SheetItem" DROP COLUMN "unit";
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ShoppingUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SheetItem_unitId_idx" ON "SheetItem"("unitId");

ALTER TABLE "ChecklistItem" ADD COLUMN "unitId" TEXT;
UPDATE "ChecklistItem" t SET "unitId" = (
  SELECT s.id FROM "ShoppingUnit" s
  WHERE s."workspaceId" = t."workspaceId" AND lower(s.label) = lower(btrim(t.unit))
  ORDER BY (s."archivedAt" IS NOT NULL), s.position, s.id LIMIT 1
) WHERE t.unit IS NOT NULL AND btrim(t.unit) <> '';
ALTER TABLE "ChecklistItem" DROP COLUMN "unit";
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ShoppingUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ChecklistItem_unitId_idx" ON "ChecklistItem"("unitId");
