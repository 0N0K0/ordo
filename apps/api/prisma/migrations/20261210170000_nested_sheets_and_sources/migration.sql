-- A sheet may contain other sheets: a line of a sheet is a product, a label of its own, or another sheet times a
-- multiplier (`SheetItem.childSheetId`, `multiplier`; such a line has no label, product, quantity nor unit of its own:
-- `SheetItem_one_target_check`; never the sheet itself: `SheetItem_not_itself_check`, a loop through other sheets is
-- refused by the service). A sheet has an optional number of portions it is made for (`Sheet.portions`, 1 to 999).
-- The sheets an item of a shopping list or of a checklist comes from (`ShoppingItem.sheetSources`,
-- `ChecklistItem.sources`, JSON lists `[{ sheetId, label, quantity }]` without foreign key) move to join tables,
-- `ShoppingItemSource` and `ChecklistItemSource`, with a foreign key to their sheet (`SetNull`: a sheet deleted leaves
-- the share with its label). Every share is converted, in its order; an id pointing to no sheet of the workspace of
-- the item (a sheet deleted) is kept as none, with its label; a second share of the same sheet in one item (never
-- written by the app) is added to the first. The migration stops before writing anything when a list is not a JSON
-- list, or a share is not valid (its sheet id and its label texts, its quantity a number or none): they are listed by
-- the check query below and fixed by hand first. It stops too (nothing written) when the shares converted differ from
-- those counted before. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (shares to convert, those pointing to no sheet of the workspace, those of the same
-- sheet twice in one item; lists that are not a JSON list and shares not valid, which stop the migration):
--   SELECT
--     (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array') AS shopping_shares,
--     (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array'
--          AND NOT EXISTS (SELECT 1 FROM "Sheet" s WHERE s."id" = e ->> 'sheetId' AND s."workspaceId" = i."workspaceId")) AS shopping_shares_of_no_sheet,
--     (SELECT count(*) FROM (SELECT 1 FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array' GROUP BY i."id", e ->> 'sheetId' HAVING count(*) > 1) t) AS shopping_sheets_twice,
--     (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array') AS checklist_shares,
--     (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array'
--          AND NOT EXISTS (SELECT 1 FROM "Sheet" s WHERE s."id" = e ->> 'sheetId' AND s."workspaceId" = i."workspaceId")) AS checklist_shares_of_no_sheet,
--     (SELECT count(*) FROM (SELECT 1 FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array' GROUP BY i."id", e ->> 'sheetId' HAVING count(*) > 1) t) AS checklist_sheets_twice,
--     (SELECT count(*) FROM "ShoppingItem" WHERE jsonb_typeof("sheetSources") <> 'array')
--       + (SELECT count(*) FROM "ChecklistItem" WHERE jsonb_typeof("sources") <> 'array') AS lists_not_valid,
--     (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array' AND jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string')
--       + (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array' AND jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string') AS shares_without_label,
--     (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array' AND jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string')
--       + (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array' AND jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string') AS shares_without_sheet_id,
--     (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sheetSources") = 'array' AND coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null'))
--       + (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--        WHERE jsonb_typeof(i."sources") = 'array' AND coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null')) AS quantities_not_valid;
--   -- The items concerned:
--   SELECT 'shopping' AS kind, i."id", i."sheetSources" AS sources FROM "ShoppingItem" i
--   WHERE jsonb_typeof(i."sheetSources") <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
--     WHERE jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string' OR jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string'
--       OR coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null'))
--   UNION ALL
--   SELECT 'checklist', i."id", i."sources" FROM "ChecklistItem" i
--   WHERE jsonb_typeof(i."sources") <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
--     WHERE jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string' OR jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string'
--       OR coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null'));

BEGIN;

-- Lists that are not JSON lists and shares not valid: stopped before anything is written (to fix by hand first).
DO $$
DECLARE
  lists_not_valid integer := (SELECT count(*) FROM "ShoppingItem" WHERE jsonb_typeof("sheetSources") <> 'array')
    + (SELECT count(*) FROM "ChecklistItem" WHERE jsonb_typeof("sources") <> 'array');
  shares_not_valid integer := (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
      WHERE jsonb_typeof(i."sheetSources") = 'array' AND (jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string' OR jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string'))
    + (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
      WHERE jsonb_typeof(i."sources") = 'array' AND (jsonb_typeof(e -> 'label') IS DISTINCT FROM 'string' OR jsonb_typeof(e -> 'sheetId') IS DISTINCT FROM 'string'));
  quantities_not_valid integer := (SELECT count(*) FROM "ShoppingItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sheetSources") = 'array' THEN i."sheetSources" ELSE '[]'::jsonb END) e
      WHERE jsonb_typeof(i."sheetSources") = 'array' AND coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null'))
    + (SELECT count(*) FROM "ChecklistItem" i, jsonb_array_elements(CASE WHEN jsonb_typeof(i."sources") = 'array' THEN i."sources" ELSE '[]'::jsonb END) e
      WHERE jsonb_typeof(i."sources") = 'array' AND coalesce(jsonb_typeof(e -> 'quantity'), '') NOT IN ('number', 'null'));
BEGIN
  IF lists_not_valid > 0 THEN
    RAISE EXCEPTION 'Sources des fiches : % listes ne sont pas des listes JSON (voir la requête de contrôle).', lists_not_valid;
  END IF;
  IF shares_not_valid > 0 THEN
    RAISE EXCEPTION 'Sources des fiches : % parts sans libellé ou sans fiche (voir la requête de contrôle).', shares_not_valid;
  END IF;
  IF quantities_not_valid > 0 THEN
    RAISE EXCEPTION 'Sources des fiches : % parts dont la quantité n’est pas un nombre (voir la requête de contrôle).', quantities_not_valid;
  END IF;
END
$$;

-- Portions of a sheet.
ALTER TABLE "Sheet" ADD COLUMN "portions" INTEGER;
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_portions_check" CHECK ("portions" IS NULL OR ("portions" >= 1 AND "portions" <= 999));

-- A sheet inside a sheet.
ALTER TABLE "SheetItem" ADD COLUMN "childSheetId" TEXT, ADD COLUMN "multiplier" DECIMAL(8,2), ALTER COLUMN "label" DROP NOT NULL;
CREATE INDEX "SheetItem_childSheetId_idx" ON "SheetItem"("childSheetId");
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_childSheetId_fkey" FOREIGN KEY ("childSheetId") REFERENCES "Sheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_one_target_check" CHECK (
  ("childSheetId" IS NULL AND "label" IS NOT NULL AND "multiplier" IS NULL)
  OR ("childSheetId" IS NOT NULL AND "label" IS NULL AND "productId" IS NULL AND "quantity" IS NULL AND "unitId" IS NULL AND "multiplier" > 0)
);
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_not_itself_check" CHECK ("childSheetId" IS NULL OR "childSheetId" <> "sheetId");

-- The shares of the sheets, as rows.
CREATE TABLE "ShoppingItemSource" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "sheetId" TEXT,
    "label" TEXT NOT NULL,
    "quantity" DECIMAL(12,3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ShoppingItemSource_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ChecklistItemSource" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "sheetId" TEXT,
    "label" TEXT NOT NULL,
    "quantity" DECIMAL(12,3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "ChecklistItemSource_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShoppingItemSource_sheetId_idx" ON "ShoppingItemSource"("sheetId");
CREATE INDEX "ShoppingItemSource_workspaceId_idx" ON "ShoppingItemSource"("workspaceId");
CREATE UNIQUE INDEX "ShoppingItemSource_itemId_sheetId_key" ON "ShoppingItemSource"("itemId", "sheetId");
CREATE INDEX "ChecklistItemSource_sheetId_idx" ON "ChecklistItemSource"("sheetId");
CREATE INDEX "ChecklistItemSource_workspaceId_idx" ON "ChecklistItemSource"("workspaceId");
CREATE UNIQUE INDEX "ChecklistItemSource_itemId_sheetId_key" ON "ChecklistItemSource"("itemId", "sheetId");
ALTER TABLE "ShoppingItemSource" ADD CONSTRAINT "ShoppingItemSource_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShoppingItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemSource" ADD CONSTRAINT "ShoppingItemSource_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "Sheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingItemSource" ADD CONSTRAINT "ShoppingItemSource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChecklistItemSource" ADD CONSTRAINT "ChecklistItemSource_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ChecklistItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChecklistItemSource" ADD CONSTRAINT "ChecklistItemSource_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "Sheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChecklistItemSource" ADD CONSTRAINT "ChecklistItemSource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every share (all valid, checked above), its sheet when it is one of the workspace.
CREATE TEMPORARY TABLE "source_shares" ON COMMIT DROP AS
  SELECT 'shopping'::text AS kind, i."id" AS item_id, i."workspaceId" AS workspace_id, s."id" AS sheet_id,
         e.share ->> 'label' AS label,
         CASE WHEN jsonb_typeof(e.share -> 'quantity') = 'number' THEN (e.share ->> 'quantity')::numeric END AS quantity,
         e.rank
  FROM "ShoppingItem" i
  CROSS JOIN LATERAL jsonb_array_elements(i."sheetSources") WITH ORDINALITY AS e(share, rank)
  LEFT JOIN "Sheet" s ON s."id" = e.share ->> 'sheetId' AND s."workspaceId" = i."workspaceId"
  UNION ALL
  SELECT 'checklist'::text, i."id", i."workspaceId", s."id",
         e.share ->> 'label',
         CASE WHEN jsonb_typeof(e.share -> 'quantity') = 'number' THEN (e.share ->> 'quantity')::numeric END,
         e.rank
  FROM "ChecklistItem" i
  CROSS JOIN LATERAL jsonb_array_elements(i."sources") WITH ORDINALITY AS e(share, rank)
  LEFT JOIN "Sheet" s ON s."id" = e.share ->> 'sheetId' AND s."workspaceId" = i."workspaceId";

-- One row per item and sheet (a sheet twice in one item: its shares added, at its first place, under its first label);
-- the shares of no sheet each on their own.
CREATE TEMPORARY TABLE "source_rows" ON COMMIT DROP AS
  SELECT kind, item_id, workspace_id, sheet_id,
         (array_agg(label ORDER BY rank))[1] AS label,
         CASE WHEN bool_and(quantity IS NULL) THEN NULL ELSE round(coalesce(sum(quantity), 0), 3) END AS quantity,
         min(rank) AS rank
  FROM "source_shares" WHERE sheet_id IS NOT NULL
  GROUP BY kind, item_id, workspace_id, sheet_id
  UNION ALL
  SELECT kind, item_id, workspace_id, NULL, label, round(quantity, 3), rank FROM "source_shares" WHERE sheet_id IS NULL;

INSERT INTO "ShoppingItemSource" ("id", "itemId", "sheetId", "label", "quantity", "position", "workspaceId")
  SELECT 's' || md5(random()::text || item_id || rank::text), item_id, sheet_id, label, quantity,
         (row_number() OVER (PARTITION BY item_id ORDER BY rank))::int - 1, workspace_id
  FROM "source_rows" WHERE kind = 'shopping';
INSERT INTO "ChecklistItemSource" ("id", "itemId", "sheetId", "label", "quantity", "position", "workspaceId")
  SELECT 'c' || md5(random()::text || item_id || rank::text), item_id, sheet_id, label, quantity,
         (row_number() OVER (PARTITION BY item_id ORDER BY rank))::int - 1, workspace_id
  FROM "source_rows" WHERE kind = 'checklist';

-- Every share converted, or nothing written.
DO $$
DECLARE
  expected_shopping integer := (SELECT count(*) FROM "source_rows" WHERE kind = 'shopping');
  expected_checklist integer := (SELECT count(*) FROM "source_rows" WHERE kind = 'checklist');
BEGIN
  IF (SELECT count(*) FROM "ShoppingItemSource") <> expected_shopping THEN
    RAISE EXCEPTION 'Sources des éléments des listes d’achats : % attendues, % trouvées.', expected_shopping, (SELECT count(*) FROM "ShoppingItemSource");
  END IF;
  IF (SELECT count(*) FROM "ChecklistItemSource") <> expected_checklist THEN
    RAISE EXCEPTION 'Sources des éléments des listes à cocher : % attendues, % trouvées.', expected_checklist, (SELECT count(*) FROM "ChecklistItemSource");
  END IF;
END
$$;

ALTER TABLE "ShoppingItem" DROP COLUMN "sheetSources";
ALTER TABLE "ChecklistItem" DROP COLUMN "sources";

COMMIT;
