import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that deletes a search folder with its project (foreign key `ON DELETE CASCADE`): its own SQL (read from
// the migration file, never copied here) run over search folders written as they were before it, on the database as
// it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216090000_mail_search_project_cascade';

describe('migration de la suppression des dossiers de recherche avec leur projet', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every folder as it was, then deletes the folders of a deleted project (sub-projects too), not the others', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId", "parentId") VALUES
           ('c-site', 'Site', now(), $1, NULL), ('c-lot', 'Lot', now(), $1, 'c-site'), ('c-other', 'Autre', now(), $1, NULL)`,
          workspaceId,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "MailSearch" ("id", "label", "criteria", "workspaceId", "projectId") VALUES
           ('c-site', 'Site', '{"state": "all"}', $1, 'c-site'),
           ('c-lot', 'Lot', '{"state": "all"}', $1, 'c-lot'),
           ('c-other', 'Autre', '{"state": "todo"}', $1, 'c-other'),
           ('c-none', 'Sans projet', '{"state": "done"}', $1, NULL)`,
          workspaceId,
        );
      },
      async (tx) => {
        /**
         * Search folders of the workspace with their project.
         * @returns {Promise<{ id: string, projectId: string | null }[]>} Folders, by id.
         */
        const folders = () => tx.$queryRawUnsafe<{ id: string; projectId: string | null }[]>(`SELECT "id", "projectId" FROM "MailSearch" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId);
        const migrated = await folders();
        await tx.$executeRawUnsafe(`DELETE FROM "Project" WHERE "id" = 'c-site'`);
        return { migrated, deleted: await folders() };
      },
    );
    expect(after.migrated).toEqual([
      { id: 'c-lot', projectId: 'c-lot' },
      { id: 'c-none', projectId: null },
      { id: 'c-other', projectId: 'c-other' },
      { id: 'c-site', projectId: 'c-site' },
    ]);
    expect(after.deleted).toEqual([
      { id: 'c-none', projectId: null },
      { id: 'c-other', projectId: 'c-other' },
    ]);
  });
});
