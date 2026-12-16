import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes the links of the people tables of their own, holding the workspace: its own SQL (read from
// the migration file, never copied here) run over rows written as they were before it, on the database as it was right
// before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216220000_people_links';

/**
 * Each old table of links, with its new table: the column of the item and of the person in the old one (A or B), the
 * item linked, and the columns of the new one.
 */
const LINKS = [
  { old: '_CalendarEventToContributor', table: 'CalendarEventContributor', item: 'p-event', itemColumn: 'A', key: 'eventId', person: 'contributorId' },
  { old: '_ContributorToTask', table: 'TaskAssignee', item: 'p-task', itemColumn: 'B', key: 'taskId', person: 'contributorId' },
  { old: '_RoutineAssignees', table: 'RoutineAssignee', item: 'p-routine', itemColumn: 'B', key: 'routineId', person: 'contributorId' },
  { old: '_ProjectContributors', table: 'ProjectContributor', item: 'p-project', itemColumn: 'B', key: 'projectId', person: 'contributorId' },
  { old: '_ShoppingProductMembers', table: 'ShoppingProductMember', item: 'p-product', itemColumn: 'B', key: 'productId', person: 'contributorId' },
  { old: '_ShoppingItemMembers', table: 'ShoppingItemMember', item: 'p-item', itemColumn: 'B', key: 'itemId', person: 'contributorId' },
  { old: '_ListItemMembers', table: 'ListItemMember', item: 'p-list-item', itemColumn: 'B', key: 'itemId', person: 'contributorId' },
  { old: '_TaskBeneficiaries', table: 'TaskBeneficiary', item: 'p-task', itemColumn: 'B', key: 'taskId', person: 'contributorId' },
  { old: '_RoutineBeneficiaries', table: 'RoutineBeneficiary', item: 'p-routine', itemColumn: 'B', key: 'routineId', person: 'contributorId' },
  { old: '_EventBeneficiaries', table: 'CalendarEventBeneficiary', item: 'p-event', itemColumn: 'A', key: 'eventId', person: 'contributorId' },
  { old: '_CalendarEventToTreasuryRelation', table: 'CalendarEventRelation', item: 'p-event', itemColumn: 'A', key: 'eventId', person: 'relationId' },
  { old: '_EventBeneficiaryRelations', table: 'CalendarEventBeneficiaryRelation', item: 'p-event', itemColumn: 'A', key: 'eventId', person: 'relationId' },
  { old: '_ListItemRelations', table: 'ListItemRelation', item: 'p-list-item', itemColumn: 'A', key: 'itemId', person: 'relationId' },
  { old: '_RoutineBeneficiaryRelations', table: 'RoutineBeneficiaryRelation', item: 'p-routine', itemColumn: 'A', key: 'routineId', person: 'relationId' },
  { old: '_ShoppingItemRelations', table: 'ShoppingItemRelation', item: 'p-item', itemColumn: 'A', key: 'itemId', person: 'relationId' },
  { old: '_ShoppingProductRelations', table: 'ShoppingProductRelation', item: 'p-product', itemColumn: 'A', key: 'productId', person: 'relationId' },
  { old: '_TaskBeneficiaryRelations', table: 'TaskBeneficiaryRelation', item: 'p-task', itemColumn: 'A', key: 'taskId', person: 'relationId' },
] as const;

/**
 * Writes a contributor, a relation and one item of each kind in a workspace (the task in a workspace given apart), and
 * one link in each old table: the contributor, or the relation, and the item.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} taskWorkspaceId Workspace of the task.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, taskWorkspaceId: string): Promise<void> {
  /**
   * Runs a statement in the workspace of the rows ($1).
   * @param {string} sql Statement.
   * @returns {Promise<number>} Rows written.
   */
  const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
  await run(`INSERT INTO "Contributor" ("id", "name", "handle", "workspaceId") VALUES ('p-paul', 'Paul', 'paul', $1)`);
  await run(`INSERT INTO "TreasuryRelation" ("id", "name", "workspaceId") VALUES ('p-mamie', 'Mamie', $1)`);
  await tx.$executeRawUnsafe(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('p-task', 'Cadeau', now(), $1)`, taskWorkspaceId);
  await run(`INSERT INTO "Routine" ("id", "label", "startDate", "recurrence", "updatedAt", "workspaceId") VALUES ('p-routine', 'Appel', '2026-01-01', '{}', now(), $1)`);
  await run(`INSERT INTO "Calendar" ("id", "label", "color", "workspaceId") VALUES ('p-calendar', 'Famille', '#228be6', $1)`);
  await run(`INSERT INTO "CalendarEvent" ("id", "label", "startDate", "endDate", "updatedAt", "calendarId", "workspaceId") VALUES ('p-event', 'Déjeuner', '2026-06-01', '2026-06-01', now(), 'p-calendar', $1)`);
  await run(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('p-project', 'Maison', now(), $1)`);
  await run(`INSERT INTO "ShoppingProduct" ("id", "label", "updatedAt", "workspaceId") VALUES ('p-product', 'Thé', now(), $1)`);
  await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('p-shopping', 'Semaine', now(), $1)`);
  await run(`INSERT INTO "ShoppingItem" ("id", "label", "shoppingListId", "holderId", "workspaceId") VALUES ('p-item', 'Fleurs', 'p-shopping', 'p-shopping', $1)`);
  await run(`INSERT INTO "List" ("id", "label", "updatedAt", "workspaceId") VALUES ('p-list', 'Valise', now(), $1)`);
  await run(`INSERT INTO "ListItem" ("id", "listId", "label", "workspaceId") VALUES ('p-list-item', 'p-list', 'Gâteau', $1)`);
  for (const link of LINKS) {
    const person = link.person === 'contributorId' ? 'p-paul' : 'p-mamie';
    const [a, b] = link.itemColumn === 'A' ? [link.item, person] : [person, link.item];
    await tx.$executeRawUnsafe(`INSERT INTO "${link.old}" ("A", "B") VALUES ('${a}', '${b}')`);
  }
}

describe('migration des liens des personnes', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every link of each table with the workspace of its item; then refuses a link to another workspace, and deletes the links with their item or person', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        /**
         * The links of a new table: the item, the person, and whether the link has the workspace of the rows.
         * @param {(typeof LINKS)[number]} link Table.
         * @returns {Promise<{ item: string, person: string, same: boolean }[]>} Links.
         */
        const read = (link: (typeof LINKS)[number]) =>
          tx.$queryRawUnsafe<{ item: string; person: string; same: boolean }[]>(`SELECT "${link.key}" AS "item", "${link.person}" AS "person", "workspaceId" = $1 AS "same" FROM "${link.table}"`, workspaceId);
        const kept = [];
        for (const link of LINKS) kept.push([link.table, await read(link)]);
        await tx.$executeRawUnsafe(`INSERT INTO "Contributor" ("id", "name", "handle", "workspaceId") VALUES ('p-elsewhere', 'Ailleurs', 'ailleurs', $1)`, otherId);
        const refused = await undoneOnError(tx, () => tx.$executeRawUnsafe(`INSERT INTO "TaskAssignee" ("taskId", "contributorId", "workspaceId") VALUES ('p-task', 'p-elsewhere', $1)`, workspaceId)).then(
          () => 'accepted',
          (error: Error) => (/TaskAssignee_contributorId_workspaceId_fkey/.test(error.message) ? 'refused' : error.message),
        );
        await tx.$executeRawUnsafe(`DELETE FROM "Task" WHERE "id" = 'p-task'`);
        const taskLinks = await tx.$queryRawUnsafe<{ count: bigint }[]>(`SELECT (SELECT count(*) FROM "TaskAssignee") + (SELECT count(*) FROM "TaskBeneficiary") + (SELECT count(*) FROM "TaskBeneficiaryRelation") AS "count"`);
        await tx.$executeRawUnsafe(`DELETE FROM "Contributor" WHERE "id" = 'p-paul'`);
        await tx.$executeRawUnsafe(`DELETE FROM "TreasuryRelation" WHERE "id" = 'p-mamie'`);
        let left = 0;
        for (const link of LINKS) left += (await read(link)).length;
        return { kept, refused, taskLinks: Number(taskLinks[0].count), left };
      },
    );
    expect(after.kept).toEqual(LINKS.map((link) => [link.table, [{ item: link.item, person: link.person === 'contributorId' ? 'p-paul' : 'p-mamie', same: true }]]));
    expect(after.refused).toBe('refused');
    expect(after.taskLinks).toBe(0);
    expect(after.left).toBe(0);
  });

  it('fails, naming the table, while a link joins a person and an item of two workspaces', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(
      migratedRows(
        MIGRATION,
        (tx) => rowsWritten(tx, workspaceId, otherId),
        async () => null,
      ),
    ).rejects.toThrow(/deux espaces[\s\S]*_ContributorToTask : 1[\s\S]*_TaskBeneficiaries : 1[\s\S]*_TaskBeneficiaryRelations : 1/);
  });
});
