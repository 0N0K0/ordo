-- The comments of a mail name it by its Message-ID header (text, without angle brackets), in `mailHeaderId`. The rows
-- keep their values (a rename of the column and of its index). No foreign key: the mail stays on its server, and a copy
-- linked to a project (`MailMessage`) is one per project, not one per mail. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the comments of mails, and the mails they are on):
--   SELECT COUNT(*) AS mail_comments, COUNT(DISTINCT "mailMessageId") AS mails
--   FROM "Comment"
--   WHERE "mailMessageId" IS NOT NULL;
-- After the migration, the same counts on the new column:
--   SELECT COUNT(*) AS mail_comments, COUNT(DISTINCT "mailHeaderId") AS mails
--   FROM "Comment"
--   WHERE "mailHeaderId" IS NOT NULL;

ALTER TABLE "Comment" RENAME COLUMN "mailMessageId" TO "mailHeaderId";
ALTER INDEX "Comment_mailMessageId_idx" RENAME TO "Comment_mailHeaderId_idx";
