-- Comments of GitHub issues to delete there: a task's comment deleted in Ordo is written here in the same transaction
-- as its deletion, and stays until GitHub has deleted its comment (or no longer has it). No row to convert.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the table does not exist yet: no row):
--   SELECT count(*) FROM information_schema.tables WHERE table_name = 'GithubPendingCommentDeletion';

BEGIN;

CREATE TABLE "GithubPendingCommentDeletion" (
    "id" TEXT NOT NULL,
    "githubCommentId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "GithubPendingCommentDeletion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GithubPendingCommentDeletion_attempts_check" CHECK ("attempts" >= 0)
);

CREATE UNIQUE INDEX "GithubPendingCommentDeletion_workspaceId_githubCommentId_key" ON "GithubPendingCommentDeletion"("workspaceId", "githubCommentId");

ALTER TABLE "GithubPendingCommentDeletion" ADD CONSTRAINT "GithubPendingCommentDeletion_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
