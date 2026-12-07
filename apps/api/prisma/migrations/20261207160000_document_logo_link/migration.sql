-- The logo a final document prints is its own link (a foreign key), no longer an id inside its frozen seller: the
-- company changes its logo, the former one stays while a final document prints it. The logo of the company profile is a
-- foreign key too. The frozen seller keeps no id of another row (its logo, its workspace).
--
-- Read-only check, to run first (final documents with a logo, and those whose logo file no longer exists):
--   SELECT count(*) FILTER (WHERE "seller"->>'logoId' IS NOT NULL) AS with_logo,
--          count(*) FILTER (WHERE "seller"->>'logoId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Attachment" a WHERE a.id = d."seller"->>'logoId')) AS logo_missing
--   FROM "AccountingDocument" d;
--   SELECT count(*) AS company_logo_missing FROM "CompanyProfile" c
--   WHERE c."logoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Attachment" a WHERE a.id = c."logoId");

ALTER TABLE "AccountingDocument" ADD COLUMN "logoId" TEXT;

UPDATE "AccountingDocument" d SET "logoId" = d."seller"->>'logoId'
WHERE d."seller"->>'logoId' IS NOT NULL AND EXISTS (SELECT 1 FROM "Attachment" a WHERE a.id = d."seller"->>'logoId');

UPDATE "AccountingDocument" SET "seller" = ("seller"::jsonb - 'logoId' - 'workspaceId') WHERE "seller" IS NOT NULL;

UPDATE "CompanyProfile" c SET "logoId" = NULL
WHERE c."logoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Attachment" a WHERE a.id = c."logoId");

CREATE INDEX "AccountingDocument_logoId_idx" ON "AccountingDocument"("logoId");

ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CompanyProfile" ADD CONSTRAINT "CompanyProfile_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
