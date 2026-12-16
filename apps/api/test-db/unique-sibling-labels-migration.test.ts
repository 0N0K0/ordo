import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes a label unique among siblings (projects, lists): its own SQL (read from the migration file,
// never copied here) run over rows written as they were before it, on the database as it was right before it, all in
// one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216110000_unique_sibling_labels';

/** A label of 250 characters. */
const LONG = 'L'.repeat(250);

/** A row read after the migration. */
interface Row {
  id: string;
  label: string;
}

describe('migration des libellés uniques entre frères', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('numbers the second and next twins among siblings, nothing lost; then refuses a twin', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        /**
         * Runs a statement with the two workspaces.
         * @param {string} sql Statement ($1: workspace of the test, $2: the other).
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId, otherId);
        await tx.$executeRawUnsafe(`INSERT INTO "Client" ("id", "name", "updatedAt", "workspaceId") VALUES ('u-dupont', 'Dupont', now(), $1), ('u-martin', 'Martin', now(), $1)`, workspaceId);
        await run(
          `INSERT INTO "Project" ("id", "label", "clientId", "parentId", "position", "archivedAt", "updatedAt", "workspaceId") VALUES
           ('u-site-a', 'Site', 'u-dupont', NULL, 0, NULL, now(), $1),
           ('u-site-b', 'Site', 'u-dupont', NULL, 1, now(), now(), $1),
           ('u-site-c', 'Site', 'u-dupont', NULL, 2, NULL, now(), $1),
           ('u-site-2', 'Site (2)', 'u-dupont', NULL, 3, NULL, now(), $1),
           ('u-site-martin', 'Site', 'u-martin', NULL, 0, NULL, now(), $1),
           ('u-site-none', 'Site', NULL, NULL, 0, NULL, now(), $1),
           ('u-site-none-b', 'Site', NULL, NULL, 1, NULL, now(), $1),
           ('u-lot-a', 'Lot', 'u-dupont', 'u-site-a', 0, NULL, now(), $1),
           ('u-lot-b', 'Lot', 'u-dupont', 'u-site-a', 1, NULL, now(), $1),
           ('u-lot-other', 'Lot', 'u-dupont', 'u-site-c', 0, NULL, now(), $1),
           ('u-long-a', '${LONG}', NULL, NULL, 2, NULL, now(), $1),
           ('u-long-b', '${LONG}', NULL, NULL, 3, NULL, now(), $1),
           ('u-elsewhere', 'Site', NULL, NULL, 0, NULL, now(), $2)`,
        );
        await run(
          `INSERT INTO "List" ("id", "label", "position", "archivedAt", "updatedAt", "workspaceId") VALUES
           ('u-valise-a', 'Valise', 0, NULL, now(), $1),
           ('u-valise-b', 'Valise', 1, now(), now(), $1),
           ('u-picnic', 'Pique-nique', 2, NULL, now(), $1),
           ('u-valise-other', 'Valise', 0, NULL, now(), $2)`,
        );
      },
      async (tx) => {
        const projects = await tx.$queryRawUnsafe<Row[]>(`SELECT "id", "label" FROM "Project" WHERE "id" LIKE 'u-%' ORDER BY "id"`);
        const lists = await tx.$queryRawUnsafe<Row[]>(`SELECT "id", "label" FROM "List" WHERE "id" LIKE 'u-%' ORDER BY "id"`);
        /**
         * Runs a statement, telling whether a unique index refused it.
         * @param {string} sql Statement.
         * @param {RegExp} index Name of the index expected.
         * @returns {Promise<string>} « refused » or what happened.
         */
        const refusal = (sql: string, index: RegExp) =>
          undoneOnError(tx, () => tx.$executeRawUnsafe(sql)).then(
            () => 'accepted',
            (error: Error) => (index.test(error.message) ? 'refused' : error.message),
          );
        return {
          projects,
          lists,
          root: await refusal(`UPDATE "Project" SET "label" = 'Site' WHERE "id" = 'u-site-2'`, /Project_client_top_label_key/),
          clientless: await refusal(`UPDATE "Project" SET "label" = 'Site' WHERE "id" = 'u-site-none-b'`, /Project_top_label_key/),
          sub: await refusal(`UPDATE "Project" SET "label" = 'Lot' WHERE "id" = 'u-lot-b'`, /Project_workspaceId_parentId_label_key/),
          list: await refusal(`UPDATE "List" SET "label" = 'Valise' WHERE "id" = 'u-picnic'`, /List_workspaceId_label_key/),
        };
      },
    );
    const label = (rows: Row[], id: string) => rows.find((row) => row.id === id)?.label;
    // The first (by position) keeps its label; the next ones the first free number, « Site (2) » being taken.
    expect(label(after.projects, 'u-site-a')).toBe('Site');
    expect(label(after.projects, 'u-site-b')).toBe('Site (3)');
    expect(label(after.projects, 'u-site-c')).toBe('Site (4)');
    expect(label(after.projects, 'u-site-2')).toBe('Site (2)');
    // Other siblings untouched: another client, without client (its own twin numbered), another parent, another workspace.
    expect(label(after.projects, 'u-site-martin')).toBe('Site');
    expect(label(after.projects, 'u-site-none')).toBe('Site');
    expect(label(after.projects, 'u-site-none-b')).toBe('Site (2)');
    expect(label(after.projects, 'u-lot-a')).toBe('Lot');
    expect(label(after.projects, 'u-lot-b')).toBe('Lot (2)');
    expect(label(after.projects, 'u-lot-other')).toBe('Lot');
    expect(label(after.projects, 'u-elsewhere')).toBe('Site');
    // Within 250 characters.
    expect(label(after.projects, 'u-long-a')).toBe(LONG);
    expect(label(after.projects, 'u-long-b')).toBe(`${'L'.repeat(246)} (2)`);
    expect(after.lists).toEqual([
      { id: 'u-picnic', label: 'Pique-nique' },
      { id: 'u-valise-a', label: 'Valise' },
      { id: 'u-valise-b', label: 'Valise (2)' },
      { id: 'u-valise-other', label: 'Valise' },
    ]);
    expect([after.root, after.clientless, after.sub, after.list]).toEqual(['refused', 'refused', 'refused', 'refused']);
  });
});
