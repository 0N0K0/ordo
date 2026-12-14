import { beforeEach, describe, expect, it } from 'vitest';
import { createDocument, defaultFields } from '../src/services/accounting/accounting-documents';
import { createClient } from '../src/services/projects/clients';
import { createTask, updateTask } from '../src/services/tasks/tasks';
import { DEMO_COMPANY_PROFILE } from '../prisma/fixtures/accounting';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { prisma } from '../src/db';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// Every number that is not whole is stored with 5 decimals; the amounts of the treasury movements and the totals of
// the accounting documents stay to the cent (`docs/data-model.md`).

/** Folder of the migration that gives 5 decimals to the numbers that are not whole. */
const MIGRATION = '20261213130000_five_decimals';

/** A column: its precision and scale. */
interface ColumnType {
  table: string;
  column: string;
  precision: number;
  scale: number;
}

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('migration des 5 décimales', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every value stored, then stores 5 decimals; the movements and the totals stay as they were', async () => {
    const after = await migratedRows(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspace.id);
        await run(`INSERT INTO "CatalogItem" ("id", "label", "unitPrice", "vatRate", "updatedAt", "workspaceId") VALUES ('t-catalog', 'Conseil', 9999999999.9999, 5.5, now(), $1)`);
        await run(`INSERT INTO "ShoppingProduct" ("id", "label", "unitPrice", "stockThreshold", "missing", "renewal", "stockTracked", "updatedAt", "workspaceId") VALUES ('t-milk', 'Lait', 1.879, 999999999.999, false, 'REGULAR', true, now(), $1)`);
        await run(`INSERT INTO "StockLot" ("id", "productId", "quantity", "workspaceId") VALUES ('t-lot', 't-milk', 1.234, $1)`);
        await run(`INSERT INTO "TreasuryAccount" ("id", "label", "openingBalance", "openingDate", "workspaceId") VALUES ('t-account', 'Banque', 12.34, '2026-01-01', $1)`);
      },
      async (tx) => {
        // A unit price and a quantity of 5 decimals, written once migrated.
        await tx.$executeRawUnsafe(`UPDATE "CatalogItem" SET "vatRate" = 5.55555 WHERE "id" = 't-catalog'`);
        await tx.$executeRawUnsafe(`UPDATE "StockLot" SET "quantity" = 0.12345 WHERE "id" = 't-lot'`);
        return {
          catalog: await tx.$queryRawUnsafe<{ unitPrice: string; vatRate: string }[]>(`SELECT "unitPrice"::text AS "unitPrice", "vatRate"::text AS "vatRate" FROM "CatalogItem" WHERE "id" = 't-catalog'`),
          product: await tx.$queryRawUnsafe<{ unitPrice: string; stockThreshold: string }[]>(
            `SELECT "unitPrice"::text AS "unitPrice", "stockThreshold"::text AS "stockThreshold" FROM "ShoppingProduct" WHERE "id" = 't-milk'`,
          ),
          lot: await tx.$queryRawUnsafe<{ quantity: string }[]>(`SELECT "quantity"::text AS "quantity" FROM "StockLot" WHERE "id" = 't-lot'`),
          account: await tx.$queryRawUnsafe<{ openingBalance: string }[]>(`SELECT "openingBalance"::text AS "openingBalance" FROM "TreasuryAccount" WHERE "id" = 't-account'`),
          types: await tx.$queryRawUnsafe<ColumnType[]>(
            `SELECT table_name AS "table", column_name AS "column", numeric_precision AS "precision", numeric_scale AS "scale" FROM information_schema.columns
             WHERE table_schema = current_schema() AND data_type = 'numeric' ORDER BY table_name, column_name`,
          ),
        };
      },
    );
    // The values of before kept, the largest ones included; 5 decimals stored after.
    expect(after.catalog).toEqual([{ unitPrice: '9999999999.99990', vatRate: '5.55555' }]);
    expect(after.product).toEqual([{ unitPrice: '1.87900', stockThreshold: '999999999.99900' }]);
    expect(after.lot).toEqual([{ quantity: '0.12345' }]);
    expect(after.account).toEqual([{ openingBalance: '12.3400' }]);
    const type = (table: string, column: string) => after.types.find((item) => item.table === table && item.column === column);
    expect(type('AccountingLine', 'quantity')).toMatchObject({ precision: 16, scale: 5 });
    expect(type('AccountingLine', 'unitPrice')).toMatchObject({ precision: 15, scale: 5 });
    expect(type('AccountingLine', 'vatRate')).toMatchObject({ precision: 8, scale: 5 });
    expect(type('ListLink', 'multiplier')).toMatchObject({ precision: 11, scale: 5 });
    expect(type('TreasuryEntryLine', 'value')).toMatchObject({ precision: 15, scale: 5 });
    // To the cent, unchanged: the movements, the totals of the documents.
    expect(type('TreasuryEntry', 'amount')).toMatchObject({ precision: 14, scale: 4 });
    expect(type('AccountingDocument', 'totalNet')).toMatchObject({ precision: 14, scale: 2 });
    expect(type('AccountingDocument', 'totalGross')).toMatchObject({ precision: 14, scale: 2 });
    // Every other number that is not whole has 5 decimals.
    const others = after.types.filter((item) => item.scale !== 5).map((item) => `${item.table}.${item.column}`);
    expect(others.sort()).toEqual(
      [
        'AccountingDocument.totalGross',
        'AccountingDocument.totalNet',
        'AccountingDocument.totalVat',
        'ImportedDocument.totalGross',
        'ImportedDocument.totalNet',
        'ImportedDocument.totalVat',
        'TreasuryAccount.openingBalance',
        'TreasuryAllocation.amount',
        'TreasuryEntry.amount',
        'TreasuryEntry.realizedExpected',
        'TreasuryEntryLine.realizedExpected',
      ].sort(),
    );
  });
});

describe('totaux d’un document aux lignes à 5 décimales', () => {
  it('stores the lines with their 5 decimals and the totals to the cent, each line rounded once multiplied', async () => {
    const id = await runInWorkspace(workspace, async () => {
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      /** An item line of a quantity and a unit price, VAT at 5,5 %. */
      const line = (quantity: number, unitPrice: number) => ({ kind: 'ITEM' as const, label: 'Farine', description: null, quantity, unit: 'UNIT' as const, unitPrice, vatRate: 5.5, discountType: null, discountValue: null });
      const document = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Farine',
        // 1 000 × 0,12345 € = 123,45 €; 3 × 0,33333 € = 0,99999 €, 1,00 € once rounded.
        lines: [line(1000, 0.12345), line(3, 0.33333)],
      });
      return document.id;
    });
    const document = await runInWorkspace(workspace, () => prisma.accountingDocument.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { quantity: 'desc' } } } }));
    expect(document.lines.map((line) => [line.quantity.toString(), line.unitPrice.toString()])).toEqual([
      ['1000', '0.12345'],
      ['3', '0.33333'],
    ]);
    expect(document.totalNet.toString()).toBe('124.45');
    // VAT at 5,5 % of 124,45 €: 6,84 €.
    expect(document.totalVat.toString()).toBe('6.84');
    expect(document.totalGross.toString()).toBe('131.29');
  });
});

describe('effort d’une tâche', () => {
  it('is stored with 5 decimals at most, rounded by the API', async () => {
    const effort = await runInWorkspace(workspace, async () => {
      const task = await createTask({ label: 'Maquettes', effort: 1.234567 });
      const created = (await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).effort;
      await updateTask(task.id, { effort: 2.000004 });
      return [created, (await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).effort];
    });
    expect(effort).toEqual([1.23457, 2]);
  });
});
