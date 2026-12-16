import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that moves the documents of projects of the entries and lines of the treasury into tables of their
// own holding the workspace: its own SQL (read from the migration file, never copied here) run over links written as
// they were before it, on the database as it was right before it, all in one transaction rolled back afterwards
// (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216210000_treasury_project_resources';

/**
 * Writes, in a workspace, an entry and a line of another entry each supported by a document of a project; the project
 * of the document in a workspace given apart.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} projectWorkspaceId Workspace of the project and its document.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, projectWorkspaceId: string): Promise<void> {
  await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "position", "updatedAt", "workspaceId") VALUES ('p-site', 'Site', 0, now(), $1)`, projectWorkspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "ProjectResource" ("id", "kind", "label", "url", "projectId", "position", "workspaceId") VALUES ('p-quote', 'LINK', 'Devis', 'https://example.org', 'p-site', 0, $1)`, projectWorkspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "TreasuryAccount" ("id", "label", "openingDate", "workspaceId") VALUES ('p-account', 'Courant', '2026-01-01', $1)`, workspaceId);
  await tx.$executeRawUnsafe(
    `INSERT INTO "TreasuryEntry" ("id", "accountId", "date", "valueDate", "label", "amount", "updatedAt", "workspaceId") VALUES
      ('p-entry', 'p-account', '2026-06-01', '2026-06-01', 'Acompte', -20, now(), $1),
      ('p-split', 'p-account', '2026-06-02', '2026-06-02', 'Solde', -30, now(), $1)`,
    workspaceId,
  );
  await tx.$executeRawUnsafe(`INSERT INTO "TreasuryEntryLine" ("id", "entryId", "value", "workspaceId") VALUES ('p-line', 'p-split', -30, $1)`, workspaceId);
  // "A" is the document of the project, "B" the entry or the line.
  await tx.$executeRawUnsafe(`INSERT INTO "_TreasuryEntryProjectResources" ("A", "B") VALUES ('p-quote', 'p-entry')`);
  await tx.$executeRawUnsafe(`INSERT INTO "_TreasuryLineProjectResources" ("A", "B") VALUES ('p-quote', 'p-line')`);
}

describe('migration des documents de projets de la trésorerie', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every document with its workspace; then refuses one of another workspace and drops a link with its document', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        const kept = {
          entries: await tx.$queryRawUnsafe(`SELECT "entryId", "resourceId", "workspaceId" FROM "TreasuryEntryProjectResource" WHERE "entryId" LIKE 'p-%'`),
          lines: await tx.$queryRawUnsafe(`SELECT "lineId", "resourceId", "workspaceId" FROM "TreasuryLineProjectResource" WHERE "lineId" LIKE 'p-%'`),
        };
        await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "position", "updatedAt", "workspaceId") VALUES ('p-away', 'Ailleurs', 0, now(), $1)`, otherId);
        await tx.$executeRawUnsafe(`INSERT INTO "ProjectResource" ("id", "kind", "label", "url", "projectId", "position", "workspaceId") VALUES ('p-far', 'LINK', 'Loin', 'https://example.org', 'p-away', 0, $1)`, otherId);
        const refused = await undoneOnError(tx, () => tx.$executeRawUnsafe(`INSERT INTO "TreasuryEntryProjectResource" ("entryId", "resourceId", "workspaceId") VALUES ('p-entry', 'p-far', $1)`, workspaceId)).then(
          () => 'accepted',
          (error: Error) => (/TreasuryEntryProjectResource_resourceId_workspaceId_fkey/.test(error.message) ? 'refused' : error.message),
        );
        await tx.$executeRawUnsafe(`DELETE FROM "ProjectResource" WHERE "id" = 'p-quote'`);
        const left = await tx.$queryRawUnsafe(
          `SELECT (SELECT count(*)::int FROM "TreasuryEntryProjectResource" WHERE "entryId" = 'p-entry') AS entries, (SELECT count(*)::int FROM "TreasuryLineProjectResource" WHERE "lineId" = 'p-line') AS lines`,
        );
        return { kept, refused, left };
      },
    );
    expect(after.kept).toEqual({
      entries: [{ entryId: 'p-entry', resourceId: 'p-quote', workspaceId }],
      lines: [{ lineId: 'p-line', resourceId: 'p-quote', workspaceId }],
    });
    expect(after.refused).toBe('refused');
    expect(after.left).toEqual([{ entries: 0, lines: 0 }]);
  });

  it('fails, naming the table, while a document of a project of another workspace supports an entry', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(
      migratedRows(
        MIGRATION,
        (tx) => rowsWritten(tx, workspaceId, otherId),
        async () => null,
      ),
    ).rejects.toThrow(/autre espace[\s\S]*_TreasuryEntryProjectResources : 1[\s\S]*_TreasuryLineProjectResources : 1/);
  });
});
