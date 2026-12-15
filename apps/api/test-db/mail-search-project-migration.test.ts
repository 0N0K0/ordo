import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that moves the project of a search folder from its criteria (JSON) to a column with a foreign key: its
// own SQL (read from the migration file, never copied here) run over search folders written as they were before it,
// on the database as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing
// stays).

/** Folder of the migration tested. */
const MIGRATION = '20261215160000_mail_search_project';

/** A search folder read after the migration. */
interface SearchRow {
  id: string;
  projectId: string | null;
  criteria: unknown;
}

describe('migration du projet des dossiers de recherche', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps a project of the workspace of the folder in its column (archived too), empties the others, drops the key from every criteria; then empties it when the project is deleted', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('s-site', 'Site', now(), $1), ('s-elsewhere', 'Ailleurs', now(), $2)`, workspaceId, otherId);
        await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "archivedAt", "updatedAt", "workspaceId") VALUES ('s-done', 'Fini', now(), now(), $1)`, workspaceId);
        await tx.$executeRawUnsafe(
          `INSERT INTO "MailSearch" ("id", "label", "criteria", "workspaceId") VALUES
           ('s-project', 'Site', '{"state": "all", "projectId": "s-site"}', $1),
           ('s-archived', 'Fini', '{"state": "all", "projectId": "s-done"}', $1),
           ('s-other-space', 'Ailleurs', '{"state": "all", "projectId": "s-elsewhere"}', $1),
           ('s-gone', 'Supprimé', '{"state": "todo", "projectId": "s-deleted"}', $1),
           ('s-null', 'Sans projet', '{"state": "todo", "projectId": null}', $1),
           ('s-none', 'Ancien', '{"state": "done"}', $1),
           ('s-list', 'Illisible', '["projectId"]', $1)`,
          workspaceId,
        );
      },
      async (tx) => {
        const rows = await tx.$queryRawUnsafe<SearchRow[]>(`SELECT "id", "projectId", "criteria" FROM "MailSearch" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId);
        const unknown = await undoneOnError(tx, () => tx.$executeRawUnsafe(`UPDATE "MailSearch" SET "projectId" = 's-unknown' WHERE "id" = 's-none'`)).then(
          () => 'accepted',
          (error: Error) => (/MailSearch_projectId_fkey/.test(error.message) ? 'refused' : error.message),
        );
        await tx.$executeRawUnsafe(`DELETE FROM "Project" WHERE "id" = 's-site'`);
        const deleted = await tx.$queryRawUnsafe<{ projectId: string | null }[]>(`SELECT "projectId" FROM "MailSearch" WHERE "id" = 's-project'`);
        return { rows, unknown, deleted };
      },
    );
    expect(after.rows).toEqual([
      { id: 's-archived', projectId: 's-done', criteria: { state: 'all' } },
      { id: 's-gone', projectId: null, criteria: { state: 'todo' } },
      { id: 's-list', projectId: null, criteria: ['projectId'] },
      { id: 's-none', projectId: null, criteria: { state: 'done' } },
      { id: 's-null', projectId: null, criteria: { state: 'todo' } },
      { id: 's-other-space', projectId: null, criteria: { state: 'all' } },
      { id: 's-project', projectId: 's-site', criteria: { state: 'all' } },
    ]);
    expect(after.unknown).toBe('refused');
    expect(after.deleted).toEqual([{ projectId: null }]);
  });
});
