import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes one list of categories of the seven lists of before (`docs/business-rules/cross-cutting/categories.md`):
// its own SQL (read from the migration file, never copied here) run over categories, their links and values that keep
// their ids, written as they were before it, on the database as it was right before it, all in one transaction rolled
// back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261214150000_shared_categories';

/** A category as the test reads it once migrated. */
interface CategoryRow {
  id: string;
  label: string;
  color: string | null;
  iconId: string | null;
  parentId: string | null;
  archived: boolean;
  usages: string;
}

/** What the test reads once the migration has run. */
interface After {
  categories: CategoryRow[];
  events: { A: string; B: string }[];
  tasks: { A: string; B: string }[];
  routines: { A: string; B: string }[];
  projects: { A: string; B: string }[];
  lists: { A: string; B: string }[];
  entries: { A: string; B: string }[];
  budgets: { A: string; B: string }[];
  invoices: { A: string; B: string }[];
  products: { id: string; categoryId: string | null }[];
  views: { config: unknown }[];
  oldTables: number;
  childRefused: string | null;
  cascaded: string[];
}

/**
 * Rows of a query, the workspace as `$1`.
 * @param {Prisma.TransactionClient} tx Client.
 * @param {string} sql Query.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<T[]>} Rows.
 */
const rowsOf = <T,>(tx: Prisma.TransactionClient, sql: string, workspaceId: string): Promise<T[]> => tx.$queryRawUnsafe(sql, workspaceId) as Promise<T[]>;

/** Usages of a category, as letters (E: events, T: tasks, R: routines, P: projects, L: lists, F: treasury, S: shopping). */
const USAGES = `concat(CASE WHEN "forEvents" THEN 'E' END, CASE WHEN "forTasks" THEN 'T' END, CASE WHEN "forRoutines" THEN 'R' END,
  CASE WHEN "forProjects" THEN 'P' END, CASE WHEN "forLists" THEN 'L' END, CASE WHEN "forTreasury" THEN 'F' END, CASE WHEN "forShopping" THEN 'S' END)`;

/**
 * Runs the migration over the rows of a workspace written as before it, and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  /**
   * Links of a join table, sorted.
   * @param {Prisma.TransactionClient} tx Client.
   * @param {string} table Join table.
   * @returns {Promise<{ A: string, B: string }[]>} Links.
   */
  const links = (tx: Prisma.TransactionClient, table: string) => tx.$queryRawUnsafe(`SELECT "A", "B" FROM "${table}" ORDER BY "A", "B"`) as Promise<{ A: string; B: string }[]>;
  return migratedRows(MIGRATION, write, async (tx) => {
    const categories = await rowsOf<CategoryRow>(tx, `SELECT "id", "label", "color", "iconId", "parentId", "archivedAt" IS NOT NULL AS "archived", ${USAGES} AS "usages" FROM "Category" WHERE "workspaceId" = $1 ORDER BY "id" COLLATE "C"`, workspaceId);
    // A sub-category usable for what its parent is not: refused by the database.
    const childRefused = await undoneOnError(tx, () =>
      tx.$executeRawUnsafe(`INSERT INTO "Category" ("id", "label", "parentId", "forTasks", "workspaceId") VALUES ('x-child', 'Fruits', 'tr-food', true, $1)`, workspaceId),
    )
      .then(() => null)
      .catch((error: Error) => error.message);
    // A usage unchecked on a category: unchecked on its sub-categories (and theirs).
    await tx.$executeRawUnsafe(`UPDATE "Category" SET "forRoutines" = false WHERE "id" = 'c-health'`);
    const cascaded = (await tx.$queryRawUnsafe(`SELECT "id" FROM "Category" WHERE "forRoutines" AND "id" IN ('c-health', 'c-kids', 'r-sport', 'r-teeth') ORDER BY "id"`)) as { id: string }[];
    return {
      categories,
      events: await links(tx, '_CalendarEventCategories'),
      tasks: await links(tx, '_TaskCategories'),
      routines: await links(tx, '_RoutineCategories'),
      projects: await links(tx, '_ProjectCategories'),
      lists: await links(tx, '_ListCategories'),
      entries: await links(tx, '_TreasuryEntryCategories'),
      budgets: await links(tx, '_TreasuryBudgetCategories'),
      invoices: await links(tx, '_InvoiceCategories'),
      products: await rowsOf(tx, `SELECT "id", "categoryId" FROM "ShoppingProduct" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
      views: await rowsOf(tx, `SELECT "config" FROM "TaskView" WHERE "workspaceId" = $1`, workspaceId),
      oldTables: Number(
        ((await tx.$queryRawUnsafe(
          `SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('CalendarCategory', 'TaskTag', 'RoutineCategory', 'ProjectCategory', 'ListCategory', 'TreasuryCategory', 'ShoppingCategory', '_TaskTags', '_ProjectToProjectCategory', '_CalendarCategoryToCalendarEvent')`,
        )) as { n: unknown }[])[0].n,
      ),
      childRefused,
      cascaded: cascaded.map((row) => row.id),
    };
  });
}

describe('migration des catégories partagées', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('copies the seven lists with their ids and links, merges the same labels under the same parent (inside the trees too), and drops the old tables', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      /**
       * Runs a statement in the workspace of the test.
       * @param {string} sql Statement, the workspace as `$1`.
       * @returns {Promise<number>} Rows written.
       */
      const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
      // « Santé » in four lists (twice in the agenda), with sub-categories meeting under it.
      await run(
        `INSERT INTO "CalendarCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES
         ('c-health', 'Santé', '#fa5252', NULL, 0, '2026-01-01', $1),
         ('c-health-2', 'santé', '#000000', NULL, 1, '2026-01-02', $1),
         ('c-work', 'Travail', '#228be6', NULL, 2, '2026-01-01', $1)`,
      );
      await run(`INSERT INTO "CalendarCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('c-kids', 'Enfants', '#7950f2', 'c-health', 0, '2026-01-01', $1)`);
      await run(`INSERT INTO "RoutineCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('r-health', 'Sante', NULL, NULL, 0, '2026-02-01', $1)`);
      await run(
        `INSERT INTO "RoutineCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES
         ('r-kids', ' enfants ', NULL, 'r-health', 0, '2026-02-01', $1),
         ('r-sport', 'Sport', NULL, 'r-health', 1, '2026-02-01', $1)`,
      );
      await run(`INSERT INTO "RoutineCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('r-teeth', 'Dents', NULL, 'r-kids', 0, '2026-02-01', $1)`);
      await run(
        `INSERT INTO "TaskTag" ("id", "label", "color", "position", "createdAt", "workspaceId") VALUES
         ('t-health', 'SANTÉ', '#123456', 0, '2026-03-01', $1),
         ('t-urgent', 'Urgent', '#e03131', 1, '2026-03-01', $1)`,
      );
      await run(`INSERT INTO "ProjectCategory" ("id", "label", "color", "position", "createdAt", "workspaceId") VALUES ('p-work', 'Travail', '#000000', 0, '2026-03-01', $1)`);
      await run(`INSERT INTO "ListCategory" ("id", "label", "color", "position", "createdAt", "workspaceId") VALUES ('l-recipes', 'Recettes', '#fd7e14', 0, '2026-03-01', $1)`);
      // « Alimentation » of the treasury and of the shopping, each with « Frais »; « Ancien » archived on one side only.
      await run(
        `INSERT INTO "TreasuryCategory" ("id", "label", "color", "parentId", "position", "archivedAt", "createdAt", "workspaceId") VALUES
         ('tr-food', 'Alimentation', '#40c057', NULL, 0, NULL, '2026-01-01', $1),
         ('tr-old', 'Ancien', NULL, NULL, 1, '2026-05-01', '2026-01-01', $1)`,
      );
      await run(`INSERT INTO "TreasuryCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('tr-fresh', 'Frais', NULL, 'tr-food', 0, '2026-01-01', $1)`);
      await run(
        `INSERT INTO "ShoppingCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES
         ('s-food', 'alimentation', '#82c91e', NULL, 0, '2026-02-01', $1),
         ('s-old', 'ancien', '#123456', NULL, 1, '2026-02-01', $1)`,
      );
      // The image of « ancien » given to « Ancien », which has none.
      await run(`INSERT INTO "Icon" ("id", "mimeType", "data", "workspaceId") VALUES ('m-icon', 'image/png', '\\x00', $1)`);
      await tx.$executeRawUnsafe(`UPDATE "ShoppingCategory" SET "iconId" = 'm-icon' WHERE "id" = 's-old'`);
      // Ligatures and decomposed accents: « Cœur » is « COEUR », « Santé » written with a combining accent is « Santé ».
      await run(`INSERT INTO "RoutineCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('r-heart', 'Cœur', NULL, NULL, 2, '2026-02-01', $1)`);
      await run(`INSERT INTO "TaskTag" ("id", "label", "color", "position", "createdAt", "workspaceId") VALUES ('t-heart', 'COEUR', '#aa0000', 2, '2026-03-01', $1)`);
      await run(`INSERT INTO "ListCategory" ("id", "label", "color", "position", "createdAt", "workspaceId") VALUES ('l-health', 'Sante\u0301', '#000000', 1, '2026-03-02', $1)`);
      await run(`INSERT INTO "ShoppingCategory" ("id", "label", "color", "parentId", "position", "createdAt", "workspaceId") VALUES ('s-fresh', 'Frais', NULL, 's-food', 0, '2026-02-01', $1)`);
      // Their items and links.
      await run(`INSERT INTO "Calendar" ("id", "label", "color", "workspaceId") VALUES ('m-calendar', 'Famille', '#228be6', $1)`);
      await run(`INSERT INTO "CalendarEvent" ("id", "label", "startDate", "endDate", "updatedAt", "calendarId", "workspaceId") VALUES ('m-event', 'Dentiste', '2026-06-01', '2026-06-01', now(), 'm-calendar', $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_CalendarCategoryToCalendarEvent" ("A", "B") VALUES ('c-health', 'm-event'), ('c-health-2', 'm-event'), ('c-kids', 'm-event')`);
      await run(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('m-task', 'Vaccins', now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_TaskTags" ("A", "B") VALUES ('m-task', 't-health'), ('m-task', 't-urgent')`);
      await run(`INSERT INTO "Routine" ("id", "label", "startDate", "recurrence", "updatedAt", "workspaceId") VALUES ('m-routine', 'Brossage', '2026-01-01', '{}', now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_RoutineCategories" ("A", "B") VALUES ('m-routine', 'r-teeth'), ('m-routine', 'r-health')`);
      await run(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('m-project', 'Site', now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_ProjectToProjectCategory" ("A", "B") VALUES ('m-project', 'p-work')`);
      await run(`INSERT INTO "List" ("id", "label", "updatedAt", "workspaceId") VALUES ('m-list', 'Crêpes', now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_ListCategories" ("A", "B") VALUES ('m-list', 'l-recipes')`);
      await run(`INSERT INTO "TreasuryAccount" ("id", "label", "openingDate", "workspaceId") VALUES ('m-account', 'Courant', '2026-01-01', $1)`);
      await run(`INSERT INTO "TreasuryEntry" ("id", "accountId", "date", "valueDate", "label", "amount", "updatedAt", "workspaceId") VALUES ('m-entry', 'm-account', '2026-06-01', '2026-06-01', 'Marché', -20, now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_TreasuryEntryCategories" ("A", "B") VALUES ('tr-fresh', 'm-entry'), ('tr-old', 'm-entry')`);
      await run(`INSERT INTO "TreasuryBudget" ("id", "month", "amount", "workspaceId") VALUES ('m-budget', '2026-06-01', -200, $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_TreasuryBudgetCategories" ("A", "B") VALUES ('m-budget', 'tr-food')`);
      await run(`INSERT INTO "CompanyProfile" ("id", "updatedAt", "workspaceId") VALUES ('m-company', now(), $1)`);
      await tx.$executeRawUnsafe(`INSERT INTO "_InvoiceCategories" ("A", "B") VALUES ('m-company', 'tr-food')`);
      await run(
        `INSERT INTO "ShoppingProduct" ("id", "label", "categoryId", "updatedAt", "workspaceId") VALUES
         ('m-milk', 'Lait', 's-fresh', now(), $1), ('m-old', 'Vieux', 's-old', now(), $1), ('m-none', 'Sans', NULL, now(), $1)`,
      );
      // A view filtered on categories merged (their ids kept in a value of the app).
      await run(`INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES ('m-view', 'Santé', 'TABLE', 'tasks', '{"filter": {"value": ["t-health", "s-fresh", "c-health-2", "c-health"]}, "groupBy": ["l-recipes", "l-recipes"]}', now(), $1)`);
    });

    expect(after.oldTables).toBe(0);
    expect(after.categories).toEqual([
      // The oldest of each label kept, usable for every usage of the merged ones, active when one of them was.
      { id: 'c-health', label: 'Santé', color: '#fa5252', iconId: null, parentId: null, archived: false, usages: 'ETRL' },
      // Its sub-categories: met under it (« Enfants » / « enfants » merged), or moved under it.
      { id: 'c-kids', label: 'Enfants', color: '#7950f2', iconId: null, parentId: 'c-health', archived: false, usages: 'ER' },
      { id: 'c-work', label: 'Travail', color: '#228be6', iconId: null, parentId: null, archived: false, usages: 'EP' },
      { id: 'l-recipes', label: 'Recettes', color: '#fd7e14', iconId: null, parentId: null, archived: false, usages: 'L' },
      // Without a color, the first one of the merged ones, by age.
      { id: 'r-heart', label: 'Cœur', color: '#aa0000', iconId: null, parentId: null, archived: false, usages: 'TR' },
      // The sub-category of a merged one, under the category it went into.
      { id: 'r-sport', label: 'Sport', color: null, iconId: null, parentId: 'c-health', archived: false, usages: 'R' },
      { id: 'r-teeth', label: 'Dents', color: null, iconId: null, parentId: 'c-kids', archived: false, usages: 'R' },
      { id: 't-urgent', label: 'Urgent', color: '#e03131', iconId: null, parentId: null, archived: false, usages: 'T' },
      { id: 'tr-food', label: 'Alimentation', color: '#40c057', iconId: null, parentId: null, archived: false, usages: 'FS' },
      { id: 'tr-fresh', label: 'Frais', color: null, iconId: null, parentId: 'tr-food', archived: false, usages: 'FS' },
      // Without a color nor an image, those of the merged one; active as it was.
      { id: 'tr-old', label: 'Ancien', color: '#123456', iconId: 'm-icon', parentId: null, archived: false, usages: 'FS' },
    ]);
    // The links follow, once each; the category is `A` everywhere but for the events (`CalendarEvent` before `Category`).
    expect(after.events).toEqual([
      { A: 'm-event', B: 'c-health' },
      { A: 'm-event', B: 'c-kids' },
    ]);
    expect(after.tasks).toEqual([
      { A: 'c-health', B: 'm-task' },
      { A: 't-urgent', B: 'm-task' },
    ]);
    expect(after.routines).toEqual([
      { A: 'c-health', B: 'm-routine' },
      { A: 'r-teeth', B: 'm-routine' },
    ]);
    expect(after.projects).toEqual([{ A: 'c-work', B: 'm-project' }]);
    expect(after.lists).toEqual([{ A: 'l-recipes', B: 'm-list' }]);
    expect(after.entries).toEqual([
      { A: 'tr-fresh', B: 'm-entry' },
      { A: 'tr-old', B: 'm-entry' },
    ]);
    expect(after.budgets).toEqual([{ A: 'tr-food', B: 'm-budget' }]);
    expect(after.invoices).toEqual([{ A: 'tr-food', B: 'm-company' }]);
    expect(after.products).toEqual([
      { id: 'm-milk', categoryId: 'tr-fresh' },
      { id: 'm-none', categoryId: null },
      { id: 'm-old', categoryId: 'tr-old' },
    ]);
    // Each id of a category kept once in a list (where it first was); the other values of the lists as they were.
    expect(after.views).toEqual([{ config: { filter: { value: ['c-health', 'tr-fresh'] }, groupBy: ['l-recipes', 'l-recipes'] } }]);
    // The rules of the database.
    expect(after.childRefused).toContain('usable only for what its parent is usable for');
    expect(after.cascaded).toEqual([]);
  });
});
