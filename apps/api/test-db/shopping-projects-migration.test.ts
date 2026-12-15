import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that gives a shopping list and an order a project of their own: its own SQL (read from the migration
// file, never copied here) run over lists written as they were before it, on the database as it was right before it, all in one
// transaction rolled back afterwards (`migratedRows`; nothing stays). A list whose tasks all belong to one same
// project is put in it; the others, and every order, stay without one.

/** Folder of the migration tested. */
const MIGRATION = '20261215120000_shopping_projects';

describe('migration des projets des listes d’achats', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('puts a list in the one project of all its tasks, and no other', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement, the workspace as `$1`.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('m-house', 'Maison', now(), $1), ('m-garden', 'Jardin', now(), $1)`);
        await run(
          `INSERT INTO "Task" ("id", "label", "projectId", "updatedAt", "workspaceId") VALUES
           ('m-paint', 'Peindre', 'm-house', now(), $1), ('m-floor', 'Sol', 'm-house', now(), $1),
           ('m-hedge', 'Haie', 'm-garden', now(), $1), ('m-free', 'Sans projet', NULL, now(), $1)`,
        );
        await run(
          `INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES
           ('m-one', 'Travaux', now(), $1), ('m-two', 'Mélange', now(), $1), ('m-part', 'En partie', now(), $1), ('m-none', 'Sans tâche', now(), $1)`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "_ShoppingListTasks" ("A", "B") VALUES ('m-one', 'm-paint'), ('m-one', 'm-floor'), ('m-two', 'm-paint'), ('m-two', 'm-hedge'), ('m-part', 'm-paint'), ('m-part', 'm-free')`,
        );
        await run(`INSERT INTO "ShoppingOrder" ("id", "shoppingListId", "holderId", "date", "updatedAt", "workspaceId") VALUES ('m-order', 'm-one', 'm-one', '2026-12-11', now(), $1)`);
      },
      async (tx) => ({
        lists: (await tx.$queryRawUnsafe(`SELECT "id", "projectId" FROM "ShoppingList" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId)) as { id: string; projectId: string | null }[],
        orders: (await tx.$queryRawUnsafe(`SELECT "id", "projectId" FROM "ShoppingOrder" WHERE "workspaceId" = $1`, workspaceId)) as { id: string; projectId: string | null }[],
        links: Number(((await tx.$queryRawUnsafe(`SELECT count(*) AS n FROM "ShoppingListRoutine"`)) as { n: unknown }[])[0].n),
      }),
    );
    expect(after.lists).toEqual([
      { id: 'm-none', projectId: null },
      { id: 'm-one', projectId: 'm-house' },
      { id: 'm-part', projectId: null },
      { id: 'm-two', projectId: null },
    ]);
    expect(after.orders).toEqual([{ id: 'm-order', projectId: null }]);
    expect(after.links).toBe(0);
  });
});
