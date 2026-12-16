-- The documents of projects supporting an entry or a line of an entry become tables of their own with the workspace
-- of the row, each side pointing at its row with that workspace ((key, workspaceId) -> (id, workspaceId)): the
-- database refuses a document of a project of another workspace. Every link is kept.
-- Read-only check first: no link may join two workspaces; the migration fails, naming each table and its count, while
-- one does (nothing is changed or removed).
BEGIN;

DO $$
DECLARE
  found bigint;
  wrong text := '';
BEGIN
  SELECT count(*) INTO found FROM "_TreasuryEntryProjectResources" l
  JOIN "ProjectResource" r ON r."id" = l."A" JOIN "TreasuryEntry" e ON e."id" = l."B"
  WHERE r."workspaceId" <> e."workspaceId";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryEntryProjectResources : %s', found);
  END IF;
  SELECT count(*) INTO found FROM "_TreasuryLineProjectResources" l
  JOIN "ProjectResource" r ON r."id" = l."A" JOIN "TreasuryEntryLine" n ON n."id" = l."B"
  WHERE r."workspaceId" <> n."workspaceId";
  IF found > 0 THEN
    wrong := wrong || format(E'\n_TreasuryLineProjectResources : %s', found);
  END IF;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Documents de projets de la trésorerie d’un autre espace (table : nombre) :%', wrong;
  END IF;
END $$;

-- CreateTable
CREATE TABLE "TreasuryEntryProjectResource" (
    "entryId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryEntryProjectResource_pkey" PRIMARY KEY ("entryId","resourceId")
);

-- CreateTable
CREATE TABLE "TreasuryLineProjectResource" (
    "lineId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "TreasuryLineProjectResource_pkey" PRIMARY KEY ("lineId","resourceId")
);

-- The links kept: in the implicit tables, "A" is the document of the project, "B" the entry or the line.
INSERT INTO "TreasuryEntryProjectResource" ("entryId", "resourceId", "workspaceId")
SELECT l."B", l."A", e."workspaceId" FROM "_TreasuryEntryProjectResources" l JOIN "TreasuryEntry" e ON e."id" = l."B";

INSERT INTO "TreasuryLineProjectResource" ("lineId", "resourceId", "workspaceId")
SELECT l."B", l."A", n."workspaceId" FROM "_TreasuryLineProjectResources" l JOIN "TreasuryEntryLine" n ON n."id" = l."B";

-- DropTable
DROP TABLE "_TreasuryEntryProjectResources";

-- DropTable
DROP TABLE "_TreasuryLineProjectResources";

-- CreateIndex
CREATE INDEX "TreasuryEntryProjectResource_resourceId_idx" ON "TreasuryEntryProjectResource"("resourceId");

-- CreateIndex
CREATE INDEX "TreasuryEntryProjectResource_workspaceId_idx" ON "TreasuryEntryProjectResource"("workspaceId");

-- CreateIndex
CREATE INDEX "TreasuryLineProjectResource_resourceId_idx" ON "TreasuryLineProjectResource"("resourceId");

-- CreateIndex
CREATE INDEX "TreasuryLineProjectResource_workspaceId_idx" ON "TreasuryLineProjectResource"("workspaceId");

-- AddForeignKey
ALTER TABLE "TreasuryEntryProjectResource" ADD CONSTRAINT "TreasuryEntryProjectResource_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryProjectResource" ADD CONSTRAINT "TreasuryEntryProjectResource_resourceId_workspaceId_fkey" FOREIGN KEY ("resourceId", "workspaceId") REFERENCES "ProjectResource"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryProjectResource" ADD CONSTRAINT "TreasuryEntryProjectResource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineProjectResource" ADD CONSTRAINT "TreasuryLineProjectResource_lineId_workspaceId_fkey" FOREIGN KEY ("lineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineProjectResource" ADD CONSTRAINT "TreasuryLineProjectResource_resourceId_workspaceId_fkey" FOREIGN KEY ("resourceId", "workspaceId") REFERENCES "ProjectResource"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryLineProjectResource" ADD CONSTRAINT "TreasuryLineProjectResource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
