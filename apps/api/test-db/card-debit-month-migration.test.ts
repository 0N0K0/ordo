import { describe, expect, it } from 'vitest';
import { monthOfDate } from '@ordo/shared';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that keeps the month of debit of a movement on a card from coming before the month of its day (and
// that of an occurrence « modifiée » before the month of the day it takes place on): its own SQL (read from the
// migration file) run over rows written as before it, rolled back afterwards (`migratedRows`).

/** Folder of the migration tested. */
const MIGRATION = '20261226140000_treasury_card_debit_month_not_before';

/** A movement as read after the migration. */
interface Read {
  id: string;
  debitMonth: Date | null;
  exceptions: unknown;
}

/**
 * Movements of a workspace, by id.
 * @param {Prisma.TransactionClient} tx Client of the schema of the test.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<Read[]>} Movements.
 */
const entriesOf = (tx: Prisma.TransactionClient, workspaceId: string) =>
  tx.$queryRawUnsafe(`SELECT "id", "debitMonth", "exceptions" FROM "TreasuryEntry" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId) as Promise<Read[]>;

describe('migration du mois de prélèvement jamais avant le mois du mouvement', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('moves the months of debit before the month of their day to that month, exceptions included, then holds it', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement with the workspace as $1.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "TreasuryAccount" ("id", "label", "openingBalance", "openingDate", "workspaceId") VALUES ('k-account', 'Compte courant', 0, '2026-10-01', $1)`);
        await run(`INSERT INTO "TreasuryPaymentMethod" ("id", "label", "incoming", "outgoing", "workspaceId") VALUES ('k-method', 'Carte', true, true, $1)`);
        await run(`INSERT INTO "TreasuryCard" ("id", "label", "accountId", "methodId", "debitDay", "workspaceId") VALUES ('k-card', 'Visa', 'k-account', 'k-method', 5, $1)`);
        const exceptions = JSON.stringify([
          { date: '2027-01-15', kind: 'MOVED', debitMonth: '2026-12' },
          { date: '2027-02-15', kind: 'MOVED', startDate: '2027-03-02', debitMonth: '2027-02' },
          { date: '2027-04-15', kind: 'MOVED', debitMonth: '2027-05' },
        ]);
        await tx.$executeRawUnsafe(
          `INSERT INTO "TreasuryEntry" ("id", "accountId", "methodId", "cardId", "debitMonth", "status", "date", "valueDate", "label", "amount", "recurrence", "exceptions", "updatedAt", "workspaceId") VALUES
            ('k-a-before', 'k-account', 'k-method', 'k-card', '2026-10-01', 'ACTUAL', '2026-11-20', '2026-11-20', 'Librairie', -30, NULL, '[]', now(), $1),
            ('k-b-after', 'k-account', 'k-method', 'k-card', '2026-12-01', 'ACTUAL', '2026-11-20', '2026-11-20', 'Pharmacie', -12, NULL, '[]', now(), $1),
            ('k-c-repeated', 'k-account', 'k-method', 'k-card', '2026-11-01', 'FORECAST', '2026-11-15', '2026-11-15', 'Abonnement', -10, '{"frequency":"MONTHLY","interval":1}', $2::jsonb, now(), $1)`,
          workspaceId,
          exceptions,
        );
      },
      async (tx) => {
        const once = await entriesOf(tx, workspaceId);
        const refused = await undoneOnError(tx, () => tx.$executeRawUnsafe(`UPDATE "TreasuryEntry" SET "debitMonth" = '2026-10-01' WHERE "id" = 'k-b-after'`)).then(
          () => null,
          (error: unknown) => String(error),
        );
        return { once, refused };
      },
    );
    const months = (rows: Read[]) => rows.map((row) => [row.id, row.debitMonth && monthOfDate(row.debitMonth)]);
    expect(months(after.once)).toEqual([
      ['k-a-before', '2026-11'],
      ['k-b-after', '2026-12'],
      ['k-c-repeated', '2026-11'],
    ]);
    expect(after.once[2].exceptions).toEqual([
      { date: '2027-01-15', kind: 'MOVED', debitMonth: '2027-01' },
      { date: '2027-02-15', kind: 'MOVED', startDate: '2027-03-02', debitMonth: '2027-03' },
      { date: '2027-04-15', kind: 'MOVED', debitMonth: '2027-05' },
    ]);
    expect(after.refused).toContain('TreasuryEntry_card_month_not_before_check');
  });
});
