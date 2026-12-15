-- One list of categories (« Catégories ») for the events, tasks, routines, projects, lists, treasury and shopping, in
-- one tree per workspace, each category usable for some of them. Every category of the seven lists of before is
-- copied with its id (the links to it stay right) and usable for its list; then the categories of the same label
-- (without case nor accents, spaces trimmed) under the same parent in the same workspace are merged into the first one
-- (the oldest): it is usable for every usage of the merged ones, keeps its color and image (else the first ones the
-- merged ones have, by age), gets their links and their
-- sub-categories (merged in turn), and the ids of the merged ones are replaced by its own wherever a value of the app
-- keeps them (rules of the tasks, views, charts…). The old tables go.
BEGIN;

-- The table of the categories.
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "iconId" TEXT,
    "color" TEXT,
    "parentId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "forEvents" BOOLEAN NOT NULL DEFAULT false,
    "forTasks" BOOLEAN NOT NULL DEFAULT false,
    "forRoutines" BOOLEAN NOT NULL DEFAULT false,
    "forProjects" BOOLEAN NOT NULL DEFAULT false,
    "forLists" BOOLEAN NOT NULL DEFAULT false,
    "forTreasury" BOOLEAN NOT NULL DEFAULT false,
    "forShopping" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- Every category of before, with its id, usable for its list.
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forEvents", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", "parentId", "position", true, "archivedAt", "createdAt", "workspaceId" FROM "CalendarCategory";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forTasks", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", NULL, "position", true, "archivedAt", "createdAt", "workspaceId" FROM "TaskTag";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forRoutines", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", "parentId", "position", true, "archivedAt", "createdAt", "workspaceId" FROM "RoutineCategory";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forProjects", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", NULL, "position", true, "archivedAt", "createdAt", "workspaceId" FROM "ProjectCategory";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forLists", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", NULL, "position", true, "archivedAt", "createdAt", "workspaceId" FROM "ListCategory";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forTreasury", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", "parentId", "position", true, "archivedAt", "createdAt", "workspaceId" FROM "TreasuryCategory";
INSERT INTO "Category" ("id", "label", "iconId", "color", "parentId", "position", "forShopping", "archivedAt", "createdAt", "workspaceId")
SELECT "id", "label", "iconId", "color", "parentId", "position", true, "archivedAt", "createdAt", "workspaceId" FROM "ShoppingCategory";

-- Categories merged: each one merged and the category it went into.
CREATE TEMPORARY TABLE "category_merged" ("old" TEXT PRIMARY KEY, "new" TEXT NOT NULL);

-- Merges the categories of the same label (without case nor accents, ligatures œ æ ß spelt out, spaces trimmed and
-- reduced to one) under the same
-- parent, level after level: a merged category's sub-categories go under the one it went into, where they may be
-- merged in turn.
DO $$
DECLARE
  merged INTEGER;
BEGIN
  LOOP
    CREATE TEMPORARY TABLE "category_round" ON COMMIT DROP AS
    SELECT "id", "winner" FROM (
      SELECT "id", first_value("id") OVER (
        PARTITION BY "workspaceId", "parentId", lower(replace(replace(replace(replace(replace(translate(
          regexp_replace(regexp_replace(btrim("label"), '\s+', ' ', 'g'), '[\u0300-\u036f]', '', 'g'),
          'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
          'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuyy'),
          'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'), 'ß', 'ss'))
        ORDER BY "createdAt", "position", "id"
      ) AS "winner"
      FROM "Category"
    ) AS "grouped"
    WHERE "id" <> "winner";
    GET DIAGNOSTICS merged = ROW_COUNT;
    IF merged = 0 THEN
      DROP TABLE "category_round";
      EXIT;
    END IF;
    -- The category kept: usable for every usage of the merged ones, active when one of them is, its color and image
    -- the first ones given, by age (its own first).
    UPDATE "Category" AS "kept" SET
      "color" = COALESCE("kept"."color", "others"."color"),
      "iconId" = COALESCE("kept"."iconId", "others"."iconId"),
      "forEvents" = "kept"."forEvents" OR "others"."forEvents",
      "forTasks" = "kept"."forTasks" OR "others"."forTasks",
      "forRoutines" = "kept"."forRoutines" OR "others"."forRoutines",
      "forProjects" = "kept"."forProjects" OR "others"."forProjects",
      "forLists" = "kept"."forLists" OR "others"."forLists",
      "forTreasury" = "kept"."forTreasury" OR "others"."forTreasury",
      "forShopping" = "kept"."forShopping" OR "others"."forShopping",
      "archivedAt" = CASE WHEN "others"."active" THEN NULL ELSE "kept"."archivedAt" END
    FROM (
      SELECT r."winner", bool_or(c."forEvents") AS "forEvents", bool_or(c."forTasks") AS "forTasks",
        bool_or(c."forRoutines") AS "forRoutines", bool_or(c."forProjects") AS "forProjects",
        bool_or(c."forLists") AS "forLists", bool_or(c."forTreasury") AS "forTreasury",
        bool_or(c."forShopping") AS "forShopping", bool_or(c."archivedAt" IS NULL) AS "active",
        (array_agg(c."color" ORDER BY c."createdAt", c."position", c."id") FILTER (WHERE c."color" IS NOT NULL))[1] AS "color",
        (array_agg(c."iconId" ORDER BY c."createdAt", c."position", c."id") FILTER (WHERE c."iconId" IS NOT NULL))[1] AS "iconId"
      FROM "category_round" r JOIN "Category" c ON c."id" = r."id"
      GROUP BY r."winner"
    ) AS "others"
    WHERE "kept"."id" = "others"."winner";
    -- Their sub-categories under the category kept.
    UPDATE "Category" AS c SET "parentId" = r."winner" FROM "category_round" r WHERE c."parentId" = r."id";
    -- What pointed to a category merged earlier into one merged now points to the category kept.
    UPDATE "category_merged" AS m SET "new" = r."winner" FROM "category_round" r WHERE m."new" = r."id";
    INSERT INTO "category_merged" ("old", "new") SELECT "id", "winner" FROM "category_round";
    DELETE FROM "Category" WHERE "id" IN (SELECT "id" FROM "category_round");
    DROP TABLE "category_round";
  END LOOP;
END $$;

-- The foreign keys to the old tables go first (the links are written again below).
ALTER TABLE "ChecklistItem" DROP CONSTRAINT "ChecklistItem_categoryId_fkey";
ALTER TABLE "ListItem" DROP CONSTRAINT "ListItem_categoryId_fkey";
ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_categoryId_fkey";
ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_categoryId_fkey";
ALTER TABLE "_CreditNoteCategories" DROP CONSTRAINT "_CreditNoteCategories_A_fkey";
ALTER TABLE "_CreditNoteCategories" DROP CONSTRAINT "_CreditNoteCategories_B_fkey";
ALTER TABLE "_InvoiceCategories" DROP CONSTRAINT "_InvoiceCategories_A_fkey";
ALTER TABLE "_InvoiceCategories" DROP CONSTRAINT "_InvoiceCategories_B_fkey";
ALTER TABLE "_ListCategories" DROP CONSTRAINT "_ListCategories_A_fkey";
ALTER TABLE "_ListCategories" DROP CONSTRAINT "_ListCategories_B_fkey";
ALTER TABLE "_RoutineCategories" DROP CONSTRAINT "_RoutineCategories_A_fkey";
ALTER TABLE "_RoutineCategories" DROP CONSTRAINT "_RoutineCategories_B_fkey";
ALTER TABLE "_TreasuryBudgetCategories" DROP CONSTRAINT "_TreasuryBudgetCategories_A_fkey";
ALTER TABLE "_TreasuryBudgetCategories" DROP CONSTRAINT "_TreasuryBudgetCategories_B_fkey";
ALTER TABLE "_TreasuryEntryCategories" DROP CONSTRAINT "_TreasuryEntryCategories_A_fkey";
ALTER TABLE "_TreasuryLineCategories" DROP CONSTRAINT "_TreasuryLineCategories_A_fkey";

-- The links to a category merged go to the category kept: columns.
UPDATE "ShoppingProduct" AS t SET "categoryId" = m."new" FROM "category_merged" m WHERE t."categoryId" = m."old";
UPDATE "ShoppingItem" AS t SET "categoryId" = m."new" FROM "category_merged" m WHERE t."categoryId" = m."old";
UPDATE "ListItem" AS t SET "categoryId" = m."new" FROM "category_merged" m WHERE t."categoryId" = m."old";
UPDATE "ChecklistItem" AS t SET "categoryId" = m."new" FROM "category_merged" m WHERE t."categoryId" = m."old";

-- A value of the app with an id of a category kept twice (two merged categories in one list): kept once, where it
-- first was; the other values of the lists stay as they are.
CREATE FUNCTION pg_temp.category_ids_once(value jsonb, ids text[]) RETURNS jsonb AS $$
DECLARE
  result jsonb;
  seen text[] := '{}';
  element jsonb;
  entry RECORD;
BEGIN
  IF jsonb_typeof(value) = 'array' THEN
    result := '[]'::jsonb;
    FOR element IN SELECT t."e" FROM jsonb_array_elements(value) WITH ORDINALITY AS t("e", "n") ORDER BY t."n" LOOP
      IF jsonb_typeof(element) = 'string' AND (element #>> '{}') = ANY(ids) THEN
        IF (element #>> '{}') = ANY(seen) THEN
          CONTINUE;
        END IF;
        seen := seen || (element #>> '{}');
      END IF;
      result := result || jsonb_build_array(pg_temp.category_ids_once(element, ids));
    END LOOP;
    RETURN result;
  ELSIF jsonb_typeof(value) = 'object' THEN
    result := '{}'::jsonb;
    FOR entry IN SELECT t."key", t."value" FROM jsonb_each(value) AS t LOOP
      result := result || jsonb_build_object(entry."key", pg_temp.category_ids_once(entry."value", ids));
    END LOOP;
    RETURN result;
  END IF;
  RETURN value;
END;
$$ LANGUAGE plpgsql;

-- Ids of categories merged kept in values of the app (rules of the tasks, views, charts, settings…): replaced by the
-- id of the category kept (ids are unique random strings: found only where they are that id), each once in a list.
DO $$
DECLARE
  col RECORD;
  merge RECORD;
BEGIN
  FOR col IN
    SELECT "table_name", "column_name", "data_type" FROM information_schema.columns
    WHERE "table_schema" = current_schema() AND "data_type" IN ('jsonb', 'json')
  LOOP
    FOR merge IN SELECT "old", "new" FROM "category_merged" LOOP
      EXECUTE format('UPDATE %I SET %I = replace(%I::text, %L, %L)::%s WHERE strpos(%I::text, %L) > 0',
        col."table_name", col."column_name", col."column_name", merge."old", merge."new", col."data_type", col."column_name", merge."old");
    END LOOP;
    IF col."data_type" = 'jsonb' THEN
      EXECUTE format('UPDATE %I SET %I = pg_temp.category_ids_once(%I, %L) WHERE %I::text ~ %L',
        col."table_name", col."column_name", col."column_name",
        (SELECT array_agg(DISTINCT "new") FROM "category_merged"), col."column_name",
        (SELECT coalesce(string_agg(DISTINCT "new", '|'), '$^') FROM "category_merged"));
    END IF;
  END LOOP;
END $$;

DROP FUNCTION pg_temp.category_ids_once(jsonb, text[]);

-- The links to a category: join tables, the category merged replaced by the category kept, each link once, the
-- category in "A" and the item in "B" (Prisma orders them by the names of the models: "CalendarEvent" before
-- "Category").

CREATE TABLE "_TaskCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TaskCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE TABLE "_ProjectCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProjectCategories_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE TABLE "_CalendarEventCategories" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_CalendarEventCategories_AB_pkey" PRIMARY KEY ("A","B")
);

INSERT INTO "_TaskCategories" ("A", "B")
SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_TaskTags" t LEFT JOIN "category_merged" m ON m."old" = t."B";
INSERT INTO "_ProjectCategories" ("A", "B")
SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_ProjectToProjectCategory" t LEFT JOIN "category_merged" m ON m."old" = t."B";
INSERT INTO "_CalendarEventCategories" ("A", "B")
SELECT DISTINCT t."B", COALESCE(m."new", t."A") FROM "_CalendarCategoryToCalendarEvent" t LEFT JOIN "category_merged" m ON m."old" = t."A";

-- Kept tables whose category was in "B": swapped.
CREATE TEMPORARY TABLE "category_links" ("A" TEXT NOT NULL, "B" TEXT NOT NULL);

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_RoutineCategories" t LEFT JOIN "category_merged" m ON m."old" = t."B";
DELETE FROM "_RoutineCategories";
INSERT INTO "_RoutineCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_ListCategories" t LEFT JOIN "category_merged" m ON m."old" = t."B";
DELETE FROM "_ListCategories";
INSERT INTO "_ListCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_TreasuryBudgetCategories" t LEFT JOIN "category_merged" m ON m."old" = t."B";
DELETE FROM "_TreasuryBudgetCategories";
INSERT INTO "_TreasuryBudgetCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_InvoiceCategories" t LEFT JOIN "category_merged" m ON m."old" = t."B";
DELETE FROM "_InvoiceCategories";
INSERT INTO "_InvoiceCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."B"), t."A" FROM "_CreditNoteCategories" t LEFT JOIN "category_merged" m ON m."old" = t."B";
DELETE FROM "_CreditNoteCategories";
INSERT INTO "_CreditNoteCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

-- Kept tables whose category was already in "A".
INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."A"), t."B" FROM "_TreasuryEntryCategories" t LEFT JOIN "category_merged" m ON m."old" = t."A";
DELETE FROM "_TreasuryEntryCategories";
INSERT INTO "_TreasuryEntryCategories" ("A", "B") SELECT "A", "B" FROM "category_links";
DELETE FROM "category_links";

INSERT INTO "category_links" SELECT DISTINCT COALESCE(m."new", t."A"), t."B" FROM "_TreasuryLineCategories" t LEFT JOIN "category_merged" m ON m."old" = t."A";
DELETE FROM "_TreasuryLineCategories";
INSERT INTO "_TreasuryLineCategories" ("A", "B") SELECT "A", "B" FROM "category_links";

DROP TABLE "category_links";
DROP TABLE "category_merged";

-- The old tables.
DROP TABLE "_CalendarCategoryToCalendarEvent";
DROP TABLE "_ProjectToProjectCategory";
DROP TABLE "_TaskTags";
DROP TABLE "CalendarCategory";
DROP TABLE "ListCategory";
DROP TABLE "ProjectCategory";
DROP TABLE "RoutineCategory";
DROP TABLE "ShoppingCategory";
DROP TABLE "TaskTag";
DROP TABLE "TreasuryCategory";

-- Indexes and foreign keys.
CREATE INDEX "Category_parentId_idx" ON "Category"("parentId");
CREATE UNIQUE INDEX "Category_workspaceId_parentId_label_key" ON "Category"("workspaceId", "parentId", "label");
-- A label is unique among the categories of the top level too (a null parent is never equal in the index above).
CREATE UNIQUE INDEX "Category_top_label_key" ON "Category"("workspaceId", "label") WHERE "parentId" IS NULL;
CREATE INDEX "_TaskCategories_B_index" ON "_TaskCategories"("B");
CREATE INDEX "_ProjectCategories_B_index" ON "_ProjectCategories"("B");
CREATE INDEX "_CalendarEventCategories_B_index" ON "_CalendarEventCategories"("B");

ALTER TABLE "Category" ADD CONSTRAINT "Category_iconId_fkey" FOREIGN KEY ("iconId") REFERENCES "Icon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Category" ADD CONSTRAINT "Category_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "_TaskCategories" ADD CONSTRAINT "_TaskCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TaskCategories" ADD CONSTRAINT "_TaskCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_RoutineCategories" ADD CONSTRAINT "_RoutineCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_RoutineCategories" ADD CONSTRAINT "_RoutineCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Routine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ProjectCategories" ADD CONSTRAINT "_ProjectCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ProjectCategories" ADD CONSTRAINT "_ProjectCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ListCategories" ADD CONSTRAINT "_ListCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ListCategories" ADD CONSTRAINT "_ListCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryEntryCategories" ADD CONSTRAINT "_TreasuryEntryCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryLineCategories" ADD CONSTRAINT "_TreasuryLineCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryBudgetCategories" ADD CONSTRAINT "_TreasuryBudgetCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_TreasuryBudgetCategories" ADD CONSTRAINT "_TreasuryBudgetCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "TreasuryBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_InvoiceCategories" ADD CONSTRAINT "_InvoiceCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_InvoiceCategories" ADD CONSTRAINT "_InvoiceCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CreditNoteCategories" ADD CONSTRAINT "_CreditNoteCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CreditNoteCategories" ADD CONSTRAINT "_CreditNoteCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CalendarEventCategories" ADD CONSTRAINT "_CalendarEventCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CalendarEventCategories" ADD CONSTRAINT "_CalendarEventCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A sub-category is usable only for what its parent is usable for.
CREATE FUNCTION "check_category_usages"() RETURNS trigger AS $$
DECLARE
  parent RECORD;
BEGIN
  IF NEW."parentId" IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO parent FROM "Category" WHERE "id" = NEW."parentId";
  -- A missing parent is refused by its foreign key.
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF (NEW."forEvents" AND NOT parent."forEvents") OR (NEW."forTasks" AND NOT parent."forTasks")
    OR (NEW."forRoutines" AND NOT parent."forRoutines") OR (NEW."forProjects" AND NOT parent."forProjects")
    OR (NEW."forLists" AND NOT parent."forLists") OR (NEW."forTreasury" AND NOT parent."forTreasury")
    OR (NEW."forShopping" AND NOT parent."forShopping") THEN
    RAISE EXCEPTION 'A sub-category is usable only for what its parent is usable for (category %).', NEW."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Category_usages_check"
BEFORE INSERT OR UPDATE OF "parentId", "forEvents", "forTasks", "forRoutines", "forProjects", "forLists", "forTreasury", "forShopping" ON "Category"
FOR EACH ROW EXECUTE PROCEDURE "check_category_usages"();

-- A usage unchecked on a category is unchecked on its sub-categories (and theirs, the trigger firing again).
CREATE FUNCTION "cascade_category_usages"() RETURNS trigger AS $$
BEGIN
  UPDATE "Category" SET
    "forEvents" = "forEvents" AND NEW."forEvents",
    "forTasks" = "forTasks" AND NEW."forTasks",
    "forRoutines" = "forRoutines" AND NEW."forRoutines",
    "forProjects" = "forProjects" AND NEW."forProjects",
    "forLists" = "forLists" AND NEW."forLists",
    "forTreasury" = "forTreasury" AND NEW."forTreasury",
    "forShopping" = "forShopping" AND NEW."forShopping"
  WHERE "parentId" = NEW."id"
    AND (("forEvents" AND NOT NEW."forEvents") OR ("forTasks" AND NOT NEW."forTasks")
      OR ("forRoutines" AND NOT NEW."forRoutines") OR ("forProjects" AND NOT NEW."forProjects")
      OR ("forLists" AND NOT NEW."forLists") OR ("forTreasury" AND NOT NEW."forTreasury")
      OR ("forShopping" AND NOT NEW."forShopping"));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Category_usages_cascade"
AFTER UPDATE OF "forEvents", "forTasks", "forRoutines", "forProjects", "forLists", "forTreasury", "forShopping" ON "Category"
FOR EACH ROW EXECUTE PROCEDURE "cascade_category_usages"();

COMMIT;
