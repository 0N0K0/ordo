-- The flags of a mail kept in Ordo (`MailMark.labelIds`, a list of ids without foreign key) move to a join table,
-- `MailMarkLabel`, with foreign keys: deleting a flag takes it off its mails (cascade). The ids of the list are
-- converted; an id whose flag no longer exists in the workspace of the mark points to nothing and is not kept.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (flags converted; ids pointing to no flag of the workspace, not kept):
--   SELECT (SELECT count(*) FROM "MailMark" m, unnest(m."labelIds") AS u(id)
--            WHERE EXISTS (SELECT 1 FROM "MailLabel" l WHERE l.id = u.id AND l."workspaceId" = m."workspaceId")) AS converted,
--          (SELECT count(*) FROM "MailMark" m, unnest(m."labelIds") AS u(id)
--            WHERE NOT EXISTS (SELECT 1 FROM "MailLabel" l WHERE l.id = u.id AND l."workspaceId" = m."workspaceId")) AS pointing_to_nothing;

-- CreateTable
CREATE TABLE "MailMarkLabel" (
    "accountId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "MailMarkLabel_pkey" PRIMARY KEY ("accountId","messageId","labelId")
);

-- CreateIndex
CREATE INDEX "MailMarkLabel_labelId_idx" ON "MailMarkLabel"("labelId");

-- CreateIndex
CREATE INDEX "MailMarkLabel_workspaceId_idx" ON "MailMarkLabel"("workspaceId");

-- AddForeignKey
ALTER TABLE "MailMarkLabel" ADD CONSTRAINT "MailMarkLabel_accountId_messageId_fkey" FOREIGN KEY ("accountId", "messageId") REFERENCES "MailMark"("accountId", "messageId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMarkLabel" ADD CONSTRAINT "MailMarkLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "MailLabel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMarkLabel" ADD CONSTRAINT "MailMarkLabel_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The ids of the lists, once each, those of a flag of the workspace of the mark.
INSERT INTO "MailMarkLabel" ("accountId", "messageId", "labelId", "workspaceId")
  SELECT DISTINCT m."accountId", m."messageId", l.id, m."workspaceId"
  FROM "MailMark" m
  CROSS JOIN LATERAL unnest(m."labelIds") AS u(id)
  JOIN "MailLabel" l ON l.id = u.id AND l."workspaceId" = m."workspaceId";

-- AlterTable
ALTER TABLE "MailMark" DROP COLUMN "labelIds";
