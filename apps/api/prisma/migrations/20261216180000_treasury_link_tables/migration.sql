-- The links of the treasury between entries, between lines and from a line to an entry become tables of their own
-- with the workspace of the row, each side pointing at its row with that workspace ((key, workspaceId) -> (id,
-- workspaceId)): the database refuses a link between two workspaces. Every link is kept, in the way it was stored
-- (`links` of a row -> `fromId`, the row linked -> `toId`).
-- A row is never linked to itself (`TreasuryEntryLink_not_self_check`, `TreasuryLineLink_not_self_check`).
-- Read-only check first: no link may join two workspaces, nor a row to itself; the migration fails, naming each table
-- and its count, while one does (nothing is changed or removed).
BEGIN;

DO $$
DECLARE
  found bigint;
  wrong text := '';
BEGIN
  SELECT count(*) INTO found FROM "_TreasuryEntryLinks" l
  JOIN "TreasuryEntry" a ON a."id" = l."A" JOIN "TreasuryEntry" b ON b."id" = l."B"
  WHERE a."workspaceId" <> b."workspaceId";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryEntryLinks : %s', found);
  END IF;
  SELECT count(*) INTO found FROM "_TreasuryLineLinks" l
  JOIN "TreasuryEntryLine" a ON a."id" = l."A" JOIN "TreasuryEntryLine" b ON b."id" = l."B"
  WHERE a."workspaceId" <> b."workspaceId";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryLineLinks : %s', found);
  END IF;
  SELECT count(*) INTO found FROM "_TreasuryLineEntryLinks" l
  JOIN "TreasuryEntry" e ON e."id" = l."A" JOIN "TreasuryEntryLine" n ON n."id" = l."B"
  WHERE e."workspaceId" <> n."workspaceId";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryLineEntryLinks : %s', found);
  END IF;
  SELECT count(*) INTO found FROM "_TreasuryEntryLinks" WHERE "A" = "B";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryEntryLinks (à lui-même) : %s', found);
  END IF;
  SELECT count(*) INTO found FROM "_TreasuryLineLinks" WHERE "A" = "B";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryLineLinks (à elle-même) : %s', found);
  END IF;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Liens de la trésorerie entre deux espaces, ou d’un élément à lui-même (table : nombre) :%', wrong;
  END IF;
END $$;

-- CreateTable
CREATE TABLE "TreasuryEntryLink" (
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryEntryLink_pkey" PRIMARY KEY ("fromId","toId")
);

-- CreateTable
CREATE TABLE "TreasuryLineLink" (
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryLineLink_pkey" PRIMARY KEY ("fromId","toId")
);

-- CreateTable
CREATE TABLE "TreasuryLineEntryLink" (
    "lineId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryLineEntryLink_pkey" PRIMARY KEY ("lineId","entryId")
);

-- The links kept: in the implicit tables of a row linked to itself, "B" is the row holding `links`, "A" the row it
-- links; a line linked to an entry: "A" the entry, "B" the line.
INSERT INTO "TreasuryEntryLink" ("fromId", "toId", "workspaceId")
SELECT l."B", l."A", e."workspaceId" FROM "_TreasuryEntryLinks" l JOIN "TreasuryEntry" e ON e."id" = l."B";

INSERT INTO "TreasuryLineLink" ("fromId", "toId", "workspaceId")
SELECT l."B", l."A", n."workspaceId" FROM "_TreasuryLineLinks" l JOIN "TreasuryEntryLine" n ON n."id" = l."B";

INSERT INTO "TreasuryLineEntryLink" ("lineId", "entryId", "workspaceId")
SELECT l."B", l."A", n."workspaceId" FROM "_TreasuryLineEntryLinks" l JOIN "TreasuryEntryLine" n ON n."id" = l."B";

-- DropTable
DROP TABLE "_TreasuryEntryLinks";

-- DropTable
DROP TABLE "_TreasuryLineLinks";

-- DropTable
DROP TABLE "_TreasuryLineEntryLinks";

-- CreateIndex
CREATE INDEX "TreasuryEntryLink_toId_idx" ON "TreasuryEntryLink"("toId");

-- CreateIndex
CREATE INDEX "TreasuryEntryLink_workspaceId_idx" ON "TreasuryEntryLink"("workspaceId");

-- CreateIndex
CREATE INDEX "TreasuryLineLink_toId_idx" ON "TreasuryLineLink"("toId");

-- CreateIndex
CREATE INDEX "TreasuryLineLink_workspaceId_idx" ON "TreasuryLineLink"("workspaceId");

-- CreateIndex
CREATE INDEX "TreasuryLineEntryLink_entryId_idx" ON "TreasuryLineEntryLink"("entryId");

-- CreateIndex
CREATE INDEX "TreasuryLineEntryLink_workspaceId_idx" ON "TreasuryLineEntryLink"("workspaceId");

-- AddForeignKey
ALTER TABLE "TreasuryEntryLink" ADD CONSTRAINT "TreasuryEntryLink_fromId_workspaceId_fkey" FOREIGN KEY ("fromId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLink" ADD CONSTRAINT "TreasuryEntryLink_toId_workspaceId_fkey" FOREIGN KEY ("toId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLink" ADD CONSTRAINT "TreasuryEntryLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineLink" ADD CONSTRAINT "TreasuryLineLink_fromId_workspaceId_fkey" FOREIGN KEY ("fromId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineLink" ADD CONSTRAINT "TreasuryLineLink_toId_workspaceId_fkey" FOREIGN KEY ("toId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineLink" ADD CONSTRAINT "TreasuryLineLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineEntryLink" ADD CONSTRAINT "TreasuryLineEntryLink_lineId_workspaceId_fkey" FOREIGN KEY ("lineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineEntryLink" ADD CONSTRAINT "TreasuryLineEntryLink_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineEntryLink" ADD CONSTRAINT "TreasuryLineEntryLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "TreasuryEntryLink" ADD CONSTRAINT "TreasuryEntryLink_not_self_check" CHECK ("fromId" <> "toId");

-- AddCheckConstraint
ALTER TABLE "TreasuryLineLink" ADD CONSTRAINT "TreasuryLineLink_not_self_check" CHECK ("fromId" <> "toId");

COMMIT;
