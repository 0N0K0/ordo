import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR, defaultChartConfig, mergeFields, taskChangedAfter } from '@ordo/shared';
import { inTransaction, prisma } from '../src/db';
import { createCategory, deleteCategory, moveCategory, updateCategory } from '../src/services/categories/categories';
import { labelKeys } from '../src/services/github/sync';
import { writeTaskGithubLink } from '../src/services/tasks/task-github';
import { updateTask } from '../src/services/tasks/tasks';
import { mergeCategories } from '../src/services/categories/merge';
import { automated } from '../src/services/tasks/task-automation-engine';
import { invoiceCategories } from '../src/services/accounting/company';
import { createChart, createDashboard } from '../src/services/dashboards/dashboards';
import { createProduct } from '../src/services/shopping/shopping';
import { setInvoiceCategories } from '../src/services/treasury/treasury-settings';
import { createBudget } from '../src/services/treasury/treasury-budgets';
import { createAccount } from '../src/services/treasury/treasury';
import { setArchived } from '../src/services/workspaces/archive';
import { forgetFilterValues } from '../src/services/workspaces/saved-filters';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, createEntry, demoCategory, EMPTY_ARTICLE, EMPTY_ENTRY, projectFactory, routineFactory, taskFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The merge of two categories (`docs/business-rules/cross-cutting/categories.md`, « Fusion »): every item, budget and
// value of the app having the merged one gets the kept one (once), its sub-categories go under the kept one (merged in
// turn on a label already there), the usages are united, the merged one is deleted; refusals first, nothing written. A
// task linked to GitHub whose categories change by a merge, a deletion or a rename sends its labels as any change of
// its own.

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a test in the workspace of the test.
 * @param {() => Promise<T>} work Test.
 * @returns {Promise<T>} Its result.
 */
const run = <T,>(work: () => Promise<T>): Promise<T> => runInWorkspace(workspace, work);

/** Every usage checked. */
const EVERY_USAGE = { forEvents: true, forTasks: true, forRoutines: true, forProjects: true, forLists: true, forTreasury: true, forShopping: true };

/**
 * Ids of the categories of a row read with `CATEGORY_IDS`, sorted.
 * @param {{ categories: { categoryId: string }[] }} row Row.
 * @returns {string[]} Ids.
 */
const idsOf = (row: { categories: { categoryId: string }[] }): string[] => row.categories.map((link) => link.categoryId).sort();

/** Select of the ids of the categories of a row. */
const CATEGORY_IDS = { select: { categories: { select: { categoryId: true } } } } as const;

describe('catégories : fusion', () => {
  it('every item of every feature passes to the kept one, once when it had both; budgets kept; the merged one deleted', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, ...EVERY_USAGE });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, ...EVERY_USAGE });
      const other = await createCategory({ label: 'Maison', color: '#228be6', parentId: null, ...EVERY_USAGE });
      const event = await calendarEventFactory.create({ categoryIds: [food.id, meals.id] });
      const task = await taskFactory.create({ label: 'Courses', categoryIds: [food.id] });
      const routine = await routineFactory.create({ categoryIds: [food.id] });
      const project = await projectFactory.create({ label: 'Cuisine' });
      const list = await prisma.list.create({ data: { label: 'Recettes' } });
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Marché', amount: -30, methodId: null, categoryIds: [food.id] });
      const split = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-21', label: 'Supermarché', amount: -50, methodId: null });
      const line = await prisma.treasuryEntryLine.create({ data: { entryId: split.id, value: -50 } });
      await setInvoiceCategories({ invoiceCategoryIds: [food.id] });
      await prisma.category.update({
        where: { id: food.id },
        data: { projects: { create: [{ projectId: project.id }] }, lists: { create: [{ listId: list.id }] }, treasuryLines: { create: [{ lineId: line.id }] } },
      });
      const alone = await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [food.id], amount: -100, repeatEvery: null, repeatUntil: null });
      const both = await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [food.id, meals.id, other.id], amount: -200, repeatEvery: null, repeatUntil: null });
      const product = await createProduct({ label: 'Pommes', categoryId: food.id, storeId: null, ...EMPTY_ARTICLE, unitId: null, missing: false });
      const productChanged = (await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } })).updatedAt;
      const shoppingList = await prisma.shoppingList.create({ data: { label: 'Samedi' } });
      const item = await prisma.shoppingItem.create({ data: { shoppingListId: shoppingList.id, holderId: shoppingList.id, label: 'Poires', categoryId: food.id } });
      const listItem = await prisma.listItem.create({ data: { listId: list.id, label: 'Farine', categoryId: food.id } });
      const checklist = await prisma.checklist.create({ data: { taskId: task.id } });
      const checked = await prisma.checklistItem.create({ data: { checklistId: checklist.id, label: 'Sel', categoryId: food.id } });

      const kept = await mergeCategories(food.id, meals.id);

      expect(kept.id).toBe(meals.id);
      expect(await prisma.category.findUnique({ where: { id: food.id } })).toBeNull();
      expect(idsOf(await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.task.findUniqueOrThrow({ where: { id: task.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.routine.findUniqueOrThrow({ where: { id: routine.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.project.findUniqueOrThrow({ where: { id: project.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.list.findUniqueOrThrow({ where: { id: list.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: line.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect((await invoiceCategories()).invoiceCategoryIds).toEqual([meals.id]);
      // Both budgets kept: the one of the merged category alone now has the kept one, the other has it once.
      expect(idsOf(await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: alone.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
      expect(idsOf(await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: both.id }, ...CATEGORY_IDS }))).toEqual([meals.id, other.id].sort());
      // The shopping: a product keeps its time of last change.
      expect(await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id }, select: { categoryId: true, updatedAt: true } })).toEqual({ categoryId: meals.id, updatedAt: productChanged });
      expect((await prisma.shoppingItem.findUniqueOrThrow({ where: { id: item.id } })).categoryId).toBe(meals.id);
      expect((await prisma.listItem.findUniqueOrThrow({ where: { id: listItem.id } })).categoryId).toBe(meals.id);
      expect((await prisma.checklistItem.findUniqueOrThrow({ where: { id: checked.id } })).categoryId).toBe(meals.id);
    });
  });

  it('the values of the app holding the merged id hold the kept one, once in a list: a saved view, a rule of the tasks (still applied), a chart', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true, forTreasury: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true, forTreasury: true });
      const view = await prisma.taskView.create({ data: { label: 'Repas', config: { filter: { field: 'categories', value: [food.id, 'autre', meals.id] }, groupBy: ['categories', 'categories'] } } });
      const rule = await prisma.taskAutomation.create({
        data: { label: 'Repas', color: '#40c057', trigger: { event: 'CREATED' }, actions: [{ kind: 'ADD', field: 'CATEGORIES', value: [food.id, meals.id] }] },
      });
      const dashboard = await createDashboard('Budget', null, 'TREASURY');
      const base = defaultChartConfig('treasury');
      const chart = await createChart(dashboard.id, { label: 'Repas', config: { ...base, treasury: { ...base.treasury, categories: [food.id], detailCategoryId: food.id } }, wide: false });

      await mergeCategories(food.id, meals.id);

      expect((await prisma.taskView.findUniqueOrThrow({ where: { id: view.id } })).config).toEqual({ filter: { field: 'categories', value: [meals.id, 'autre'] }, groupBy: ['categories', 'categories'] });
      expect((await prisma.taskAutomation.findUniqueOrThrow({ where: { id: rule.id } })).actions).toEqual([{ kind: 'ADD', field: 'CATEGORIES', value: [meals.id] }]);
      expect((await prisma.dashboardChart.findUniqueOrThrow({ where: { id: chart.id } })).config).toMatchObject({ treasury: { categories: [meals.id], detailCategoryId: meals.id } });
      // The rule still applies: a new task gets the kept category.
      const task = await taskFactory.create({ label: 'Pain' });
      expect(idsOf(await prisma.task.findUniqueOrThrow({ where: { id: task.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
    });
  });

  it('a merge during a deletion rewriting the saved filters waits for it: both changes kept, nothing overwritten', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true });
      const gone = 'cgone000000000000000000001';
      const view = await prisma.taskView.create({ data: { label: 'Repas', config: { filter: { field: 'categories', value: [food.id, gone] } } } });
      // A deletion dropping `gone` from the saved filters, its transaction still open while the categories merge.
      let rewritten!: () => void;
      let release!: () => void;
      const written = new Promise<void>((resolve) => (rewritten = resolve));
      const held = new Promise<void>((resolve) => (release = resolve));
      const deleted = inTransaction(async () => {
        await forgetFilterValues([gone]);
        rewritten();
        await held;
      });
      await written;
      const merged = mergeCategories(food.id, meals.id);
      // The merge waits for the lock of the saved filters held by the deletion.
      const waiting = () => prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS "n" FROM pg_locks WHERE "locktype" = 'advisory' AND NOT "granted"`;
      for (let tries = 0; tries < 100 && !(await waiting())[0].n; tries++) await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await waiting())[0].n).toBeGreaterThan(0);
      release();
      await Promise.all([deleted, merged]);
      expect((await prisma.taskView.findUniqueOrThrow({ where: { id: view.id } })).config).toEqual({ filter: { field: 'categories', value: [meals.id] } });
    });
  });

  it('sub-categories go under the kept one, one of a label already there merged into it in turn; usages united, the children keeping theirs', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forEvents: true, forShopping: true });
      const fruits = await createCategory({ label: 'Fruits', parentId: food.id, forShopping: true });
      const apples = await createCategory({ label: 'Pommes', parentId: fruits.id, forShopping: true });
      const drinks = await createCategory({ label: 'Boissons', parentId: food.id, forEvents: true, forShopping: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true, forShopping: true });
      const ownFruits = await createCategory({ label: 'FRUITS', parentId: meals.id, forShopping: true });
      const apple = await createProduct({ label: 'Golden', categoryId: fruits.id, storeId: null, ...EMPTY_ARTICLE, unitId: null, missing: false });

      await mergeCategories(food.id, meals.id);

      const read = (id: string) => prisma.category.findUnique({ where: { id }, select: { parentId: true, forEvents: true, forTasks: true, forShopping: true } });
      expect(await read(meals.id)).toEqual({ parentId: null, forEvents: true, forTasks: true, forShopping: true });
      // « Fruits » merged into « FRUITS »: its sub-category and its product follow.
      expect(await prisma.category.findUnique({ where: { id: fruits.id } })).toBeNull();
      expect(await read(apples.id)).toEqual({ parentId: ownFruits.id, forEvents: false, forTasks: false, forShopping: true });
      expect((await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: apple.id } })).categoryId).toBe(ownFruits.id);
      // « Boissons » moved, last, its own usages kept.
      expect(await read(drinks.id)).toEqual({ parentId: meals.id, forEvents: true, forTasks: false, forShopping: true });
      const position = async (id: string) => (await prisma.category.findUniqueOrThrow({ where: { id }, select: { position: true } })).position;
      expect(await position(drinks.id)).toBeGreaterThan(await position(ownFruits.id));
    });
  });

  it('into a sub-category: united usages within what its parent allows; into its own parent: a sub-category of its label goes up next to it', async () => {
    await run(async () => {
      const shopping = await createCategory({ label: 'Courses', color: '#40c057', parentId: null, forShopping: true });
      const meals = await createCategory({ label: 'Nourriture', parentId: shopping.id, forShopping: true });
      const food = await createCategory({ label: 'Alimentation', color: '#fd7e14', parentId: null, forEvents: true, forShopping: true });
      await mergeCategories(food.id, meals.id);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: meals.id }, select: { forEvents: true, forShopping: true } })).toEqual({ forEvents: false, forShopping: true });

      const home = await createCategory({ label: 'Maison', color: '#228be6', parentId: null, forTasks: true });
      const garden = await createCategory({ label: 'Jardin', parentId: home.id, forTasks: true });
      const inner = await createCategory({ label: 'Jardin', parentId: garden.id, forTasks: true });
      await mergeCategories(garden.id, home.id);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: inner.id }, select: { parentId: true, label: true } })).toEqual({ parentId: home.id, label: 'Jardin' });
    });
  });

  it('refused, nothing written: with itself, into one of its sub-categories, into an archived one, a category of another workspace', async () => {
    const food = await run(() => createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forEvents: true }));
    const fruits = await run(() => createCategory({ label: 'Fruits', parentId: food.id, forEvents: true }));
    const old = await run(() => createCategory({ label: 'Ancienne', color: DEFAULT_LABEL_COLOR, parentId: null, forEvents: true }));
    await run(() => setArchived('CATEGORY', [old.id], true));
    await expect(run(() => mergeCategories(food.id, food.id))).rejects.toThrow('Choisissez une autre catégorie que celle fusionnée.');
    await expect(run(() => mergeCategories(food.id, fruits.id))).rejects.toThrow('Une catégorie ne fusionne pas avec l’une de ses sous-catégories.');
    await expect(run(() => mergeCategories(food.id, old.id))).rejects.toThrow('Élément archivé : restaurez-le pour le modifier.');
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const elsewhere = { id: await runInWorkspace({ id: otherId, kind }, () => demoCategory('EVENTS', `Ailleurs ${Date.now()}`, DEFAULT_LABEL_COLOR)) };
    try {
      await expect(run(() => mergeCategories(food.id, elsewhere.id))).rejects.toThrow('Catégorie introuvable.');
      await expect(run(() => mergeCategories(elsewhere.id, food.id))).rejects.toThrow('Catégorie introuvable.');
    } finally {
      await runInWorkspace({ id: otherId, kind }, () => prisma.category.delete({ where: { id: elsewhere.id } }));
    }
    expect(await run(() => prisma.category.count({ where: { id: { in: [food.id, fruits.id, old.id] } } }))).toBe(3);
  });

  it('a sub-category merging into an archived one of the kept category: refused, nothing written', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forEvents: true });
      await createCategory({ label: 'Fruits', parentId: food.id, forEvents: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forEvents: true });
      const fruits = await createCategory({ label: 'Fruits', parentId: meals.id, forEvents: true });
      await setArchived('CATEGORY', [fruits.id], true);
      await expect(mergeCategories(food.id, meals.id)).rejects.toThrow('Catégorie « Nourriture › Fruits » : Élément archivé : restaurez-le pour le modifier.');
      expect(await prisma.category.count({ where: { id: food.id } })).toBe(1);
    });
  });

  it('a chain of the same labels on several levels: nothing merged into a category being merged, nothing lifted to the top', async () => {
    await run(async () => {
      // « Maison › Jardin › Outils », merged into « Maison »: its « Jardin » merges into « Maison › Jardin », whose own
      // « Outils » (the category being merged) takes nothing: « Outils › Jardin › Outils » goes under « Maison › Jardin ».
      const home = await createCategory({ label: 'Maison', color: '#40c057', parentId: null, forTasks: true });
      const garden = await createCategory({ label: 'Jardin', parentId: home.id, forTasks: true });
      const tools = await createCategory({ label: 'Outils', parentId: garden.id, forTasks: true });
      const innerGarden = await createCategory({ label: 'Jardin', parentId: tools.id, forTasks: true });
      const innerTools = await createCategory({ label: 'Outils', parentId: innerGarden.id, forTasks: true });
      const task = await taskFactory.create({ label: 'Tondeuse', categoryIds: [innerTools.id] });

      await mergeCategories(tools.id, home.id);

      expect(await prisma.category.count({ where: { id: { in: [tools.id, innerGarden.id] } } })).toBe(0);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: innerTools.id }, select: { parentId: true, label: true } })).toEqual({ parentId: garden.id, label: 'Outils' });
      expect(idsOf(await prisma.task.findUniqueOrThrow({ where: { id: task.id }, ...CATEGORY_IDS }))).toEqual([innerTools.id]);
    });
  });

  it('no rule of the tasks applies: a rule « when « Nourriture » is added » leaves the tasks getting it by a merge as they are', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true });
      const urgent = await createCategory({ label: 'Urgent', color: '#e03131', parentId: null, forTasks: true });
      const task = await taskFactory.create({ label: 'Pain', categoryIds: [food.id] });
      await prisma.taskAutomation.create({
        data: { label: 'Repas', color: '#40c057', trigger: { event: 'FIELD_CHANGED', field: 'CATEGORIES', change: 'IS', value: meals.id }, actions: [{ kind: 'ADD', field: 'CATEGORIES', value: [urgent.id] }] },
      });

      await mergeCategories(food.id, meals.id);

      expect(idsOf(await prisma.task.findUniqueOrThrow({ where: { id: task.id }, ...CATEGORY_IDS }))).toEqual([meals.id]);
    });
  });
});

describe('catégories : fusion et règles des tâches', () => {
  it('a merge waits for a write applying the rules of the tasks that runs: it never sees the merge as its own change', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true });
      await prisma.taskAutomation.create({ data: { label: 'Repas', color: '#40c057', trigger: { event: 'FIELD_CHANGED', field: 'CATEGORIES', change: 'IS', value: meals.id }, actions: [{ kind: 'ADD', field: 'CATEGORIES', value: [meals.id] }] } });
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let started: () => void = () => undefined;
      const running = new Promise<void>((resolve) => {
        started = resolve;
      });
      const steps: string[] = [];
      // A write applying the rules (the rule above is on), still running.
      const write = automated(async () => {
        started();
        await held;
        steps.push('write');
      })();
      await running;
      const merge = mergeCategories(food.id, meals.id).then(() => steps.push('merge'));
      // Holding the turn, the write keeps the merge from starting whatever the delay: the wait can only let a missing turn
      // pass unseen, never fail a right one.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(steps).toEqual([]);
      expect(await prisma.category.count({ where: { id: food.id } })).toBe(1);
      release();
      await Promise.all([write, merge]);
      expect(steps).toEqual(['write', 'merge']);
      expect(await prisma.category.count({ where: { id: food.id } })).toBe(0);
    });
  });
});

describe('catégories : labels GitHub des tâches', () => {
  /**
   * A task linked to an issue, its last sync holding its title and its labels.
   * @param {string[]} categoryIds Categories of the task.
   * @param {string[]} labels Their labels.
   * @returns {Promise<string>} Task.
   */
  const linkedTask = async (categoryIds: string[], labels: string[]): Promise<string> => {
    const task = await taskFactory.create({ label: 'Pain', categoryIds });
    await writeTaskGithubLink(task.id, { githubItemId: `item-${task.id}`, githubContentType: 'ISSUE', githubSnapshot: { title: 'Pain', labels: labelKeys(labels) }, updatedAt: task.updatedAt });
    return task.id;
  };

  /**
   * Last change of a task.
   * @param {string} id Task.
   * @returns {Promise<Date>} Its `updatedAt`.
   */
  const changedAt = async (id: string): Promise<Date> => (await prisma.task.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })).updatedAt;

  /**
   * A moment after the present one: the clock moves on.
   * @returns {Promise<string>} Now (ISO), a few milliseconds later.
   */
  const later = async (): Promise<string> => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const now = new Date().toISOString();
    await new Promise((resolve) => setTimeout(resolve, 5));
    return now;
  };

  /**
   * What the next sync does with a task whose issue changed (its title and a label « Urgent » added) at a moment: the
   * merge of the sync (`mergeFields`, each field arbitrated by `taskChangedAfter`).
   * @param {string} taskId Task.
   * @param {string[]} synced Labels of the last sync.
   * @param {string} issueChanged When the issue changed (ISO).
   * @returns {Promise<ReturnType<typeof mergeFields>>} Values sent and taken.
   */
  const nextSync = async (taskId: string, synced: string[], issueChanged: string) => {
    const task = await prisma.task.findUniqueOrThrow({ where: { id: taskId }, select: { label: true, updatedAt: true, categoriesChangedAt: true, categories: { select: { category: { select: { label: true } } } } } });
    const local = { title: task.label, labels: labelKeys(task.categories.map((link) => link.category.label)) };
    const remote = { title: 'Pain complet', labels: labelKeys([...synced, 'Urgent']) };
    return mergeFields(local, remote, { title: 'Pain', labels: labelKeys(synced) }, taskChangedAfter(task, issueChanged));
  };

  it('a merge: the task sends its new labels; a title changed on both sides keeps the newer one, the issue’s; its last change stays', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const meals = await createCategory({ label: 'Nourriture', color: '#fd7e14', parentId: null, forTasks: true });
      const taskId = await linkedTask([food.id], ['Alimentation']);
      // Renamed in Ordo, then on GitHub.
      await updateTask(taskId, { label: 'Pain bio' });
      const issueChanged = await later();
      const before = await changedAt(taskId);
      await mergeCategories(food.id, meals.id);
      expect(await changedAt(taskId)).toEqual(before);
      const merged = await nextSync(taskId, ['Alimentation'], issueChanged);
      expect(merged.push).toEqual({ labels: labelKeys(['Nourriture']) });
      expect(merged.pull).toEqual({ title: 'Pain complet' });
    });
  });

  it('a rename to another label: the task sends it, its last change stays; a move keeps the label (a label is no path), the task unchanged', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const home = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTasks: true });
      const taskId = await linkedTask([food.id], ['Alimentation']);
      const before = await changedAt(taskId);
      await moveCategory(food.id, home.id);
      await updateCategory(food.id, { label: 'ALIMENTATION' });
      expect((await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).categoriesChangedAt).toBeNull();
      const issueChanged = await later();
      await updateCategory(food.id, { label: 'Nourriture' });
      expect(await changedAt(taskId)).toEqual(before);
      expect((await nextSync(taskId, ['Alimentation'], issueChanged)).push).toEqual({ labels: labelKeys(['Nourriture']) });
    });
  });

  it('a deletion: the task sends its labels without it, its last change stays', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTasks: true });
      const bread = await createCategory({ label: 'Boulangerie', color: '#fd7e14', parentId: null, forTasks: true });
      const taskId = await linkedTask([food.id, bread.id], ['Alimentation', 'Boulangerie']);
      const before = await changedAt(taskId);
      const issueChanged = await later();
      await deleteCategory(food.id);
      expect(await changedAt(taskId)).toEqual(before);
      expect((await nextSync(taskId, ['Alimentation', 'Boulangerie'], issueChanged)).push).toEqual({ labels: labelKeys(['Boulangerie']) });
    });
  });
});
