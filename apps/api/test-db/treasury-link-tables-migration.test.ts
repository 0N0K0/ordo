import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that moves the links of the treasury into tables of their own holding the workspace: its own SQL (read
// from the migration file, never copied here) run over links written as they were before it, on the database as it
// was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216180000_treasury_link_tables';

/**
 * Writes, in a workspace, two entries linked to each other and a split entry whose line links a line of another and
 * the first entry as a whole; the entry `e-b` in a workspace given apart.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} apartId Workspace of the entry `e-b`.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, apartId: string): Promise<void> {
  /**
   * Runs a statement ($1: the workspace, $2: the one apart, those it uses).
   * @param {string} sql Statement.
   * @returns {Promise<number>} Rows written.
   */
  const run = (sql: string) => tx.$executeRawUnsafe(sql, ...[workspaceId, apartId].slice(0, sql.includes('$2') ? 2 : sql.includes('$1') ? 1 : 0));
  const apartAccount = apartId === workspaceId ? 'a-here' : 'a-apart';
  await run(`INSERT INTO "TreasuryAccount" ("id", "label", "openingDate", "workspaceId") VALUES ('a-here', 'Courant', '2026-01-01', $1)`);
  if (apartId !== workspaceId) await tx.$executeRawUnsafe(`INSERT INTO "TreasuryAccount" ("id", "label", "openingDate", "workspaceId") VALUES ('a-apart', 'Ailleurs', '2026-01-01', $1)`, apartId);
  await run(
    `INSERT INTO "TreasuryEntry" ("id", "accountId", "date", "valueDate", "label", "amount", "updatedAt", "workspaceId") VALUES
      ('e-a', 'a-here', '2026-06-01', '2026-06-01', 'Avance', -20, now(), $1),
      ('e-b', '${apartAccount}', '2026-06-02', '2026-06-02', 'Remboursement', 20, now(), $2),
      ('e-split', 'a-here', '2026-06-03', '2026-06-03', 'Courses', -30, now(), $1),
      ('e-other', 'a-here', '2026-06-04', '2026-06-04', 'Retour', 30, now(), $1)`,
  );
  await run(`INSERT INTO "TreasuryEntryLine" ("id", "entryId", "value", "workspaceId") VALUES ('l-split', 'e-split', -30, $1), ('l-other', 'e-other', 30, $1)`);
  // In a table of a row linked to itself, "B" holds `links` and "A" is the row it links; a line to an entry: "A" the entry.
  await run(`INSERT INTO "_TreasuryEntryLinks" ("A", "B") VALUES ('e-b', 'e-a')`);
  await run(`INSERT INTO "_TreasuryLineLinks" ("A", "B") VALUES ('l-other', 'l-split')`);
  await run(`INSERT INTO "_TreasuryLineEntryLinks" ("A", "B") VALUES ('e-a', 'l-split')`);
}

describe('migration des liens de la trésorerie', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every link the way it was stored, with its workspace; then refuses a link to another workspace and drops a link with its row', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        /**
         * Rows of a table of links, as text.
         * @param {string} sql Query.
         * @returns {Promise<unknown[]>} Rows.
         */
        const rows = (sql: string) => tx.$queryRawUnsafe<unknown[]>(sql);
        const kept = {
          entries: await rows(`SELECT "fromId", "toId", "workspaceId" FROM "TreasuryEntryLink" WHERE "fromId" LIKE 'e-%'`),
          lines: await rows(`SELECT "fromId", "toId", "workspaceId" FROM "TreasuryLineLink" WHERE "fromId" LIKE 'l-%'`),
          lineEntries: await rows(`SELECT "lineId", "entryId", "workspaceId" FROM "TreasuryLineEntryLink" WHERE "lineId" LIKE 'l-%'`),
        };
        await tx.$executeRawUnsafe(`INSERT INTO "TreasuryAccount" ("id", "label", "openingDate", "workspaceId") VALUES ('a-away', 'Ailleurs', '2026-01-01', $1)`, otherId);
        await tx.$executeRawUnsafe(
          `INSERT INTO "TreasuryEntry" ("id", "accountId", "date", "valueDate", "label", "amount", "updatedAt", "workspaceId") VALUES ('e-away', 'a-away', '2026-06-05', '2026-06-05', 'Ailleurs', 5, now(), $1)`,
          otherId,
        );
        /**
         * Runs a statement, telling whether the key named refused it.
         * @param {string} sql Statement.
         * @param {RegExp} key Name of the key expected.
         * @returns {Promise<string>} « refused » or what happened.
         */
        const refusal = (sql: string, key: RegExp) =>
          undoneOnError(tx, () => tx.$executeRawUnsafe(sql, workspaceId)).then(
            () => 'accepted',
            (error: Error) => (key.test(error.message) ? 'refused' : error.message),
          );
        const refused = [
          await refusal(`INSERT INTO "TreasuryEntryLink" ("fromId", "toId", "workspaceId") VALUES ('e-a', 'e-away', $1)`, /TreasuryEntryLink_toId_workspaceId_fkey/),
          await refusal(`INSERT INTO "TreasuryLineEntryLink" ("lineId", "entryId", "workspaceId") VALUES ('l-other', 'e-away', $1)`, /TreasuryLineEntryLink_entryId_workspaceId_fkey/),
        ];
        await tx.$executeRawUnsafe(`DELETE FROM "TreasuryEntry" WHERE "id" = 'e-a'`);
        const left = await rows(`SELECT (SELECT count(*)::int FROM "TreasuryEntryLink" WHERE 'e-a' IN ("fromId", "toId")) AS entries, (SELECT count(*)::int FROM "TreasuryLineEntryLink" WHERE "entryId" = 'e-a') AS "lineEntries"`);
        return { kept, refused, left };
      },
    );
    expect(after.kept).toEqual({
      entries: [{ fromId: 'e-a', toId: 'e-b', workspaceId }],
      lines: [{ fromId: 'l-split', toId: 'l-other', workspaceId }],
      lineEntries: [{ lineId: 'l-split', entryId: 'e-a', workspaceId }],
    });
    expect(after.refused).toEqual(['refused', 'refused']);
    expect(after.left).toEqual([{ entries: 0, lineEntries: 0 }]);
  });

  it('fails, naming the table, while a link joins two workspaces', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(
      migratedRows(
        MIGRATION,
        (tx) => rowsWritten(tx, workspaceId, otherId),
        async () => null,
      ),
    ).rejects.toThrow(/deux espaces[\s\S]*_TreasuryEntryLinks : 1/);
  });

  it('fails, naming the table, while a link joins a row to itself', async () => {
    const { id: workspaceId } = await freshWorkspace();
    await expect(
      migratedRows(
        MIGRATION,
        async (tx) => {
          await rowsWritten(tx, workspaceId, workspaceId);
          await tx.$executeRawUnsafe(`INSERT INTO "_TreasuryLineLinks" ("A", "B") VALUES ('l-split', 'l-split')`);
        },
        async () => null,
      ),
    ).rejects.toThrow(/lui-même[\s\S]*_TreasuryLineLinks \(à elle-même\) : 1/);
  });
});
