import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes the foreign keys hold the workspace: its own SQL (read from the migration file, never copied
// here) run over rows written as they were before it, on the database as it was right before it, all in one
// transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216150000_workspace_foreign_keys';

/**
 * Writes a project and a task in it, with a comment on the task, in a workspace; the task's project in a workspace given apart.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} projectWorkspaceId Workspace of the project.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, projectWorkspaceId: string): Promise<void> {
  await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "position", "updatedAt", "workspaceId") VALUES ('u-site', 'Site', 0, now(), $1)`, projectWorkspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "Task" ("id", "label", "projectId", "updatedAt", "workspaceId") VALUES ('u-task', 'Tâche', 'u-site', now(), $1)`, workspaceId);
  await tx.$executeRawUnsafe(`INSERT INTO "Comment" ("id", "body", "taskId", "updatedAt", "workspaceId") VALUES ('u-note', 'Note', 'u-task', now(), $1)`, workspaceId);
}

describe('migration des clés étrangères du même espace', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps the rows; then refuses a key to another workspace, and still empties a key whose row is deleted', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        const kept = await tx.$queryRawUnsafe<{ id: string; projectId: string | null }[]>(`SELECT "id", "projectId" FROM "Task" WHERE "id" = 'u-task'`);
        const comments = await tx.$queryRawUnsafe<{ id: string }[]>(`SELECT "id" FROM "Comment" WHERE "taskId" = 'u-task'`);
        /**
         * Runs a statement, telling whether a foreign key holding the workspace refused it.
         * @param {string} sql Statement ($1: the other workspace).
         * @param {RegExp} key Name of the key expected.
         * @returns {Promise<string>} « refused » or what happened.
         */
        const refusal = (sql: string, key: RegExp) =>
          undoneOnError(tx, () => tx.$executeRawUnsafe(sql, otherId)).then(
            () => 'accepted',
            (error: Error) => (key.test(error.message) ? 'refused' : error.message),
          );
        const project = await refusal(`INSERT INTO "Task" ("id", "label", "projectId", "updatedAt", "workspaceId") VALUES ('u-elsewhere', 'Ailleurs', 'u-site', now(), $1)`, /Task_projectId_workspaceId_fkey/);
        const comment = await refusal(`INSERT INTO "Comment" ("id", "body", "taskId", "updatedAt", "workspaceId") VALUES ('u-note-elsewhere', 'Note', 'u-task', now(), $1)`, /Comment_taskId_workspaceId_fkey/);
        await tx.$executeRawUnsafe(`DELETE FROM "Project" WHERE "id" = 'u-site'`);
        const emptied = await tx.$queryRawUnsafe<{ projectId: string | null }[]>(`SELECT "projectId" FROM "Task" WHERE "id" = 'u-task'`);
        return { kept, comments, project, comment, emptied };
      },
    );
    expect(after.kept).toEqual([{ id: 'u-task', projectId: 'u-site' }]);
    expect(after.comments).toEqual([{ id: 'u-note' }]);
    expect([after.project, after.comment]).toEqual(['refused', 'refused']);
    expect(after.emptied).toEqual([{ projectId: null }]);
  });

  it('fails, naming the key, while a row points at a row of another workspace', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(
      migratedRows(
        MIGRATION,
        (tx) => rowsWritten(tx, workspaceId, otherId),
        async () => null,
      ),
    ).rejects.toThrow(/autre espace[\s\S]*Task_projectId_workspaceId_fkey : 1/);
  });
});
