import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { LIST_ID_RENAME_MIGRATION, LIST_RENAME_MIGRATION, migratedRows, renamesUndone } from './migration-run';

// The migration that lets a sheet contain sheets and moves the sources of the items of the lists (JSON lists of sheet
// ids) to rows with a foreign key: run over items written as they were before it (their JSON sources), in one
// transaction rolled back (the columns of before made again for the test only; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261210170000_nested_sheets_and_sources';

/**
 * The tables and columns of before the migration, made again (the sources of every workspace emptied, as JSON lists).
 * The names of the lists of before their rename given back first.
 */
const BEFORE = [
  ...renamesUndone(LIST_ID_RENAME_MIGRATION, LIST_RENAME_MIGRATION),
  'DROP TABLE "ShoppingItemSource"',
  'DROP TABLE "ChecklistItemSource"',
  `ALTER TABLE "ShoppingItem" ADD COLUMN "sheetSources" JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE "ChecklistItem" ADD COLUMN "sources" JSONB NOT NULL DEFAULT '[]'`,
  'DELETE FROM "SheetItem" WHERE "childSheetId" IS NOT NULL',
  'ALTER TABLE "SheetItem" DROP CONSTRAINT "SheetItem_one_target_check", DROP CONSTRAINT "SheetItem_not_itself_check"',
  'ALTER TABLE "SheetItem" DROP COLUMN "childSheetId", DROP COLUMN "multiplier", ALTER COLUMN "label" SET NOT NULL',
  'ALTER TABLE "Sheet" DROP CONSTRAINT "Sheet_portions_check", DROP COLUMN "portions"',
];

/** A source as the test reads it. */
interface SourceAfter {
  itemId: string;
  sheetId: string | null;
  label: string;
  quantity: number | null;
  position: number;
}

/** What the test reads once the migration has run. */
interface After {
  shopping: SourceAfter[];
  checklist: SourceAfter[];
  jsonColumns: number;
}

/**
 * Sources of a table, read as numbers.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} table Table.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<SourceAfter[]>} Sources, by item and position.
 */
async function sourcesOf(tx: Prisma.TransactionClient, table: string, workspaceId: string): Promise<SourceAfter[]> {
  const rows = (await tx.$queryRawUnsafe(`SELECT "itemId", "sheetId", "label", "quantity", "position" FROM "${table}" WHERE "workspaceId" = $1 ORDER BY "itemId", "position"`, workspaceId)) as (Omit<
    SourceAfter,
    'quantity'
  > & { quantity: unknown })[];
  return rows.map((row) => ({ ...row, quantity: row.quantity === null ? null : Number(row.quantity) }));
}

/**
 * Runs the migration over the rows of a workspace written as before it (in a transaction rolled back), and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  return migratedRows(MIGRATION, BEFORE, write, async (tx) => ({
    shopping: await sourcesOf(tx, 'ShoppingItemSource', workspaceId),
    checklist: await sourcesOf(tx, 'ChecklistItemSource', workspaceId),
    jsonColumns: Number(
      ((await tx.$queryRawUnsafe(
        `SELECT count(*) AS n FROM information_schema.columns WHERE (table_name = 'ShoppingItem' AND column_name = 'sheetSources') OR (table_name = 'ChecklistItem' AND column_name = 'sources')`,
      )) as { n: unknown }[])[0].n,
    ),
  }));
}

describe('migration des sources des listes', () => {
  it('makes each share of a sheet a row with a foreign key, in its order: a sheet deleted kept as none with its label, a sheet twice added up', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
      await tx.$executeRawUnsafe(`INSERT INTO "Sheet" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-other-sheet', 'Ailleurs', now(), $1)`, otherId);
      await run(`INSERT INTO "Sheet" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-crepes', 'Crêpes', now(), $1), ('t-picnic', 'Pique-nique', now(), $1)`);
      await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
      await run(
        `INSERT INTO "ShoppingItem" ("id", "listId", "holderId", "label", "sheetSources", "workspaceId") VALUES
         ('t-milk', 't-list', 't-list', 'Lait', '[{"sheetId": "t-crepes", "label": "Crêpes", "quantity": 2}, {"sheetId": "t-gone", "label": "Gâteau", "quantity": 1},
                                       {"sheetId": "t-crepes", "label": "Crêpes", "quantity": 0.5}, {"sheetId": "t-picnic", "label": "Pique-nique", "quantity": null}]', $1),
         ('t-eggs', 't-list', 't-list', 'Œufs', '[{"sheetId": "t-other-sheet", "label": "Ailleurs", "quantity": 6}]', $1),
         ('t-flour', 't-list', 't-list', 'Farine', '[]', $1)`,
      );
      await run(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-task', 'Préparer le pique-nique', now(), $1)`);
      await run(`INSERT INTO "Checklist" ("id", "taskId", "workspaceId") VALUES ('t-checklist', 't-task', $1)`);
      await run(
        `INSERT INTO "ChecklistItem" ("id", "listId", "label", "sources", "workspaceId") VALUES
         ('t-bread', 't-checklist', 'Pain', '[{"sheetId": "t-picnic", "label": "Pique-nique", "quantity": 1.25}, {"sheetId": "t-crepes", "label": "Crêpes", "quantity": null}]', $1)`,
      );
    });
    expect(after.jsonColumns).toBe(0);
    expect(after.shopping).toEqual([
      // A sheet of another workspace points to nothing here: none, its label kept.
      { itemId: 't-eggs', sheetId: null, label: 'Ailleurs', quantity: 6, position: 0 },
      { itemId: 't-milk', sheetId: 't-crepes', label: 'Crêpes', quantity: 2.5, position: 0 },
      { itemId: 't-milk', sheetId: null, label: 'Gâteau', quantity: 1, position: 1 },
      { itemId: 't-milk', sheetId: 't-picnic', label: 'Pique-nique', quantity: null, position: 2 },
    ]);
    expect(after.checklist).toEqual([
      { itemId: 't-bread', sheetId: 't-picnic', label: 'Pique-nique', quantity: 1.25, position: 0 },
      { itemId: 't-bread', sheetId: 't-crepes', label: 'Crêpes', quantity: null, position: 1 },
    ]);
  });

  it.each([
    ['a list that is not a JSON list', `'{"sheetId": "t-crepes", "label": "Crêpes", "quantity": 1}'`, /ne sont pas des listes JSON/],
    ['a share without label', `'[{"sheetId": "t-crepes", "quantity": 1}]'`, /parts sans libellé ou sans fiche/],
    ['a share without sheet id', `'[{"label": "Crêpes", "quantity": 1}]'`, /parts sans libellé ou sans fiche/],
    ['a quantity that is not a number', `'[{"sheetId": "t-crepes", "label": "Crêpes", "quantity": "2"}]'`, /quantité n’est pas un nombre/],
  ])('stops before writing anything on %s', async (_case, sources, refusal) => {
    const { id: workspaceId } = await freshWorkspace();
    await expect(
      migrated(workspaceId, async (tx) => {
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "Sheet" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-crepes', 'Crêpes', now(), $1)`);
        await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
        await run(`INSERT INTO "ShoppingItem" ("id", "listId", "holderId", "label", "sheetSources", "workspaceId") VALUES ('t-milk', 't-list', 't-list', 'Lait', ${sources}, $1)`);
      }),
    ).rejects.toThrow(refusal);
  });

  it.each([
    ['the sheet itself', `('t-line', 't-suitcase', NULL, 't-suitcase', NULL, 1)`, /SheetItem_not_itself_check/],
    ['a sheet and a product at once', `('t-line', 't-suitcase', 't-sock', 't-kit', NULL, 1)`, /SheetItem_one_target_check/],
    ['a sheet without multiplier', `('t-line', 't-suitcase', NULL, 't-kit', NULL, NULL)`, /SheetItem_one_target_check/],
    ['an item of its own without label', `('t-line', 't-suitcase', NULL, NULL, NULL, NULL)`, /SheetItem_one_target_check/],
  ])('refuses a line of a sheet that is %s, once the migration has run', async (_case, line, constraint) => {
    const { id: workspaceId } = await freshWorkspace();
    await expect(
      migratedRows(
        MIGRATION,
        BEFORE,
        async () => undefined,
        async (tx) => {
          const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
          await run(`INSERT INTO "Sheet" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-suitcase', 'Valise', now(), $1), ('t-kit', 'Trousse', now(), $1)`);
          await run(`INSERT INTO "ShoppingProduct" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-sock', 'Chaussettes', now(), $1)`);
          await run(`INSERT INTO "SheetItem" ("id", "sheetId", "productId", "childSheetId", "label", "multiplier", "workspaceId") VALUES ${line.replace(/\)$/, ', $1)')}`);
        },
      ),
    ).rejects.toThrow(constraint);
  });
});
