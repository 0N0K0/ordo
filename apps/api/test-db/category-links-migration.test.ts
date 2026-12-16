import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes the links of the categories tables of their own, holding the workspace: its own SQL (read
// from the migration file, never copied here) run over rows written as they were before it, on the database as it was
// right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216170000_category_links';

/**
 * Writes a category, a task and the company profile in a workspace, the task and the invoices of the profile having the
 * category, and a task of a workspace given apart having it too.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} otherTaskWorkspaceId Workspace of the other task.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, otherTaskWorkspaceId: string): Promise<void> {
  await tx.$executeRawUnsafe(`INSERT INTO "Category" ("id", "label", "workspaceId") VALUES ('k-food', 'Alimentation', $1)`, workspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('k-task', 'Courses', now(), $1)`, workspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('k-other', 'Marché', now(), $1)`, otherTaskWorkspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "CompanyProfile" ("id", "updatedAt", "workspaceId") VALUES ('k-company', now(), $1)`, workspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "_TaskCategories" ("A", "B") VALUES ('k-food', 'k-task'), ('k-food', 'k-other')`);
  await tx.$executeRawUnsafe(`INSERT INTO "_InvoiceCategories" ("A", "B") VALUES ('k-food', 'k-company')`);
}

describe('migration des liens des catégories', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every link with the workspace of its item; then refuses a link to another workspace, and deletes the links with their item or category', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        const tasks = await tx.$queryRawUnsafe<{ taskId: string; categoryId: string; same: boolean }[]>(
          `SELECT "taskId", "categoryId", "workspaceId" = $1 AS "same" FROM "TaskCategory" ORDER BY "taskId"`,
          workspaceId,
        );
        const invoices = await tx.$queryRawUnsafe<{ profileId: string; categoryId: string }[]>(`SELECT "profileId", "categoryId" FROM "InvoiceCategory"`);
        await tx.$executeRawUnsafe(`INSERT INTO "Category" ("id", "label", "workspaceId") VALUES ('k-elsewhere', 'Ailleurs', $1)`, otherId);
        const refused = await undoneOnError(tx, () => tx.$executeRawUnsafe(`INSERT INTO "TaskCategory" ("taskId", "categoryId", "workspaceId") VALUES ('k-task', 'k-elsewhere', $1)`, workspaceId)).then(
          () => 'accepted',
          (error: Error) => (/TaskCategory_categoryId_workspaceId_fkey/.test(error.message) ? 'refused' : error.message),
        );
        await tx.$executeRawUnsafe(`DELETE FROM "Task" WHERE "id" = 'k-task'`);
        const tasksLeft = await tx.$queryRawUnsafe<{ taskId: string }[]>(`SELECT "taskId" FROM "TaskCategory" ORDER BY "taskId"`);
        await tx.$executeRawUnsafe(`DELETE FROM "Category" WHERE "id" = 'k-food'`);
        const linksLeft = await tx.$queryRawUnsafe<{ count: bigint }[]>(`SELECT (SELECT count(*) FROM "TaskCategory") + (SELECT count(*) FROM "InvoiceCategory") AS "count"`);
        return { tasks, invoices, refused, tasksLeft, linksLeft: Number(linksLeft[0].count) };
      },
    );
    expect(after.tasks).toEqual([
      { taskId: 'k-other', categoryId: 'k-food', same: true },
      { taskId: 'k-task', categoryId: 'k-food', same: true },
    ]);
    expect(after.invoices).toEqual([{ profileId: 'k-company', categoryId: 'k-food' }]);
    expect(after.refused).toBe('refused');
    expect(after.tasksLeft).toEqual([{ taskId: 'k-other' }]);
    expect(after.linksLeft).toBe(0);
  });

  it('fails, naming the table, while a link joins a category and an item of two workspaces', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(
      migratedRows(
        MIGRATION,
        (tx) => rowsWritten(tx, workspaceId, otherId),
        async () => null,
      ),
    ).rejects.toThrow(/deux espaces[\s\S]*_TaskCategories : 1/);
  });
});
