import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { prisma } from '../src/db';
import { categoryForLabel, createCategory, deleteCategory, moveCategory, updateCategory } from '../src/services/categories/categories';
import { setArchived } from '../src/services/workspaces/archive';
import { createProduct } from '../src/services/shopping/shopping';
import { createBudget } from '../src/services/treasury/treasury-budgets';
import { updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, EMPTY_ARTICLE, taskFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The shared categories (`docs/business-rules/cross-cutting/categories.md`): what each one is usable for, the rule of
// a sub-category and its parent (service and database), a usage unchecked or a category archived kept by the items
// having it but no longer given, a label unique among siblings, and what a deletion does in each feature.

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

/**
 * Usages of a category, as stored.
 * @param {string} id Category.
 * @returns {Promise<Record<string, boolean>>} Its flags of the events, tasks and routines.
 */
const usagesOf = async (id: string) => prisma.category.findUniqueOrThrow({ where: { id }, select: { forEvents: true, forTasks: true, forRoutines: true } });

describe('catégories : utilisable pour', () => {
  it('a sub-category is usable only for what its parent is: refused by the service and by the database', async () => {
    await run(async () => {
      const health = await createCategory({ label: 'Santé', color: '#fa5252', parentId: null, forTasks: true, forRoutines: true });
      await expect(createCategory({ label: 'Dents', parentId: health.id, forEvents: true })).rejects.toThrow('La catégorie parente n’est pas utilisable pour les évènements.');
      const teeth = await createCategory({ label: 'Dents', parentId: health.id, forRoutines: true });
      await expect(updateCategory(teeth.id, { forEvents: true })).rejects.toThrow('La catégorie parente n’est pas utilisable pour les évènements.');
      // Written by hand, against the rule: the database refuses it too.
      await expect(prisma.$executeRawUnsafe(`UPDATE "Category" SET "forEvents" = true WHERE "id" = $1`, teeth.id)).rejects.toThrow('usable only for what its parent is usable for');
    });
  });

  it('a usage unchecked on a category: unchecked on its sub-categories, the items having it keep it, none newly takes it', async () => {
    await run(async () => {
      const health = await createCategory({ label: 'Santé', color: '#fa5252', parentId: null, forTasks: true, forRoutines: true });
      const teeth = await createCategory({ label: 'Dents', parentId: health.id, forTasks: true, forRoutines: true });
      const brush = await createCategory({ label: 'Brosse', parentId: teeth.id, forTasks: true });
      const task = await taskFactory.create({ label: 'Dentiste', categoryIds: [teeth.id] });
      await updateCategory(health.id, { forTasks: false });
      expect(await usagesOf(teeth.id)).toEqual({ forEvents: false, forTasks: false, forRoutines: true });
      expect(await usagesOf(brush.id)).toEqual({ forEvents: false, forTasks: false, forRoutines: false });
      // Kept by the task that has it (a change of the task keeps it), refused to another one.
      await updateTask(task.id, { label: 'Dentiste (juin)' });
      expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { categories: { select: { id: true } } } })).categories).toEqual([{ id: teeth.id }]);
      await expect(taskFactory.create({ label: 'Orthodontiste', categoryIds: [teeth.id] })).rejects.toThrow('Cette catégorie n’est pas utilisable pour les tâches.');
    });
  });

  it('an archived category: kept by the items having it, never newly given', async () => {
    await run(async () => {
      const kids = await createCategory({ label: 'Enfants', color: '#7950f2', parentId: null, forEvents: true });
      const event = await calendarEventFactory.create({ categoryIds: [kids.id] });
      await setArchived('CATEGORY', [kids.id], true);
      await expect(calendarEventFactory.create({ categoryIds: [kids.id] })).rejects.toThrow('Élément archivé');
      expect((await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, select: { categories: { select: { id: true } } } })).categories).toEqual([{ id: kids.id }]);
    });
  });

  it('moved under another parent: it keeps only the usages of its new parent (and so do its sub-categories)', async () => {
    await run(async () => {
      const home = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forEvents: true, forTasks: true });
      const work = await createCategory({ label: 'Travail', color: '#228be6', parentId: null, forTasks: true });
      const garden = await createCategory({ label: 'Jardin', parentId: home.id, forEvents: true, forTasks: true });
      const tools = await createCategory({ label: 'Outils', parentId: garden.id, forEvents: true });
      await moveCategory(garden.id, work.id, 0);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: garden.id }, select: { parentId: true, forEvents: true, forTasks: true } })).toEqual({ parentId: work.id, forEvents: false, forTasks: true });
      expect(await usagesOf(tools.id)).toEqual({ forEvents: false, forTasks: false, forRoutines: false });
    });
  });

  it('a label unique among its siblings (the top level included), free under another parent', async () => {
    await run(async () => {
      const home = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTasks: true });
      await expect(createCategory({ label: 'Maison', parentId: null, forEvents: true })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      await createCategory({ label: 'Divers', parentId: null, forTasks: true });
      await expect(createCategory({ label: 'Divers', parentId: home.id, forTasks: true })).resolves.toBeTruthy();
    });
  });

  it('a label of an import or a synchronization: the category usable of that name, else the top one made usable, else a new one', async () => {
    await run(async () => {
      const bug = await createCategory({ label: 'Bug', color: '#e03131', parentId: null, forProjects: true });
      const found = await categoryForLabel('TASKS', 'bug', DEFAULT_LABEL_COLOR);
      expect(found.id).toBe(bug.id);
      expect((await prisma.category.findUniqueOrThrow({ where: { id: bug.id } })).forTasks).toBe(true);
      expect((await categoryForLabel('TASKS', 'BUG', DEFAULT_LABEL_COLOR)).id).toBe(bug.id);
      const created = await categoryForLabel('TASKS', 'Doc', DEFAULT_LABEL_COLOR);
      expect(created).toMatchObject({ label: 'Doc', color: DEFAULT_LABEL_COLOR, parentId: null, forTasks: true, forProjects: false });
    });
  });
});

describe('catégories : suppression', () => {
  it('its sub-categories go up a level, its items lose it (a product left without one), a budget it was the only category of goes', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forTreasury: true, forShopping: true, forEvents: true });
      const fresh = await createCategory({ label: 'Frais', parentId: food.id, forShopping: true });
      const other = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTreasury: true });
      const event = await calendarEventFactory.create({ categoryIds: [food.id] });
      const product = await createProduct({ label: 'Pommes', categoryId: food.id, storeId: null, ...EMPTY_ARTICLE, unitId: null, missing: false });
      const alone = await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [food.id], amount: -100, repeatEvery: null, repeatUntil: null });
      const both = await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [food.id, other.id], amount: -200, repeatEvery: null, repeatUntil: null });
      await deleteCategory(food.id);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: fresh.id }, select: { parentId: true } })).toEqual({ parentId: null });
      expect((await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, select: { categories: true } })).categories).toEqual([]);
      expect((await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id }, select: { categoryId: true } })).categoryId).toBeNull();
      expect(await prisma.treasuryBudget.findUnique({ where: { id: alone.id } })).toBeNull();
      expect((await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: both.id }, select: { categories: { select: { id: true } } } })).categories).toEqual([{ id: other.id }]);
    });
  });
});
