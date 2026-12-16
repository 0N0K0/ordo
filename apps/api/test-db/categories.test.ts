import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { GraphQLError } from 'graphql';
import { inTransaction, prisma } from '../src/db';
import { categoriesForLabels, categoryForLabel, categoryUses, createCategory, deleteCategory, moveCategory, restoreCategoryUsage, updateCategory } from '../src/services/categories/categories';
import { convertRoutineToTask, convertTaskToRoutine } from '../src/services/routines/conversion';
import { setArchived } from '../src/services/workspaces/archive';
import { createProduct } from '../src/services/shopping/shopping';
import { createBudget } from '../src/services/treasury/treasury-budgets';
import { bulkUpdateTasks, updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, EMPTY_ARTICLE, taskFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import type { Request, Response } from 'express';
import { CATEGORY_USAGE_FIELD_LIST } from '@ordo/shared';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { execute, parse } from '../test/schema-graphql';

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

  it('the categories of a task replaced: one kept, one added, one removed (its links written again, never twice)', async () => {
    await run(async () => {
      const work = await createCategory({ label: 'Travail', parentId: null, forTasks: true });
      const home = await createCategory({ label: 'Maison', parentId: null, forTasks: true });
      const garden = await createCategory({ label: 'Jardin', parentId: null, forTasks: true });
      const task = await taskFactory.create({ label: 'Tondre', categoryIds: [work.id, home.id] });
      await updateTask(task.id, { categoryIds: [home.id, garden.id] });
      const links = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { categories: { select: { categoryId: true } } } });
      expect(links.categories.map((link) => link.categoryId).sort()).toEqual([home.id, garden.id].sort());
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
      expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: teeth.id }]);
      await expect(taskFactory.create({ label: 'Orthodontiste', categoryIds: [teeth.id] })).rejects.toThrow('Cette catégorie n’est pas utilisable pour les tâches.');
    });
  });

  it('an archived category: kept by the items having it, never newly given', async () => {
    await run(async () => {
      const kids = await createCategory({ label: 'Enfants', color: '#7950f2', parentId: null, forEvents: true });
      const event = await calendarEventFactory.create({ categoryIds: [kids.id] });
      await setArchived('CATEGORY', [kids.id], true);
      await expect(calendarEventFactory.create({ categoryIds: [kids.id] })).rejects.toThrow('Élément archivé');
      expect((await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: kids.id }]);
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

  it('a label unique among its siblings (the top level included; case, accents and ligatures aside), free under another parent', async () => {
    await run(async () => {
      const home = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTasks: true });
      await expect(createCategory({ label: 'Maison', parentId: null, forEvents: true })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      await expect(createCategory({ label: ' MAISON ', parentId: null, forEvents: true })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      const heart = await createCategory({ label: 'Cœur', parentId: null, forEvents: true });
      await expect(updateCategory(home.id, { label: 'coeur' })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      await expect(updateCategory(heart.id, { label: 'CŒUR' })).resolves.toBeTruthy();
      await createCategory({ label: 'Divers', parentId: null, forTasks: true });
      await expect(createCategory({ label: 'Divers', parentId: home.id, forTasks: true })).resolves.toBeTruthy();
    });
  });

  it('created for a usage on a label of the same level: the category there becomes usable for it, all else kept; refused when archived or already usable', async () => {
    await run(async () => {
      const health = await createCategory({ label: 'Santé', color: '#fa5252', parentId: null, forEvents: true });
      const teeth = await createCategory({ label: 'Dents', parentId: health.id, forEvents: true });
      // The same key, at the same level: the existing one, made usable for the tasks (its label and color kept).
      const found = await createCategory({ label: ' santé ', color: '#000000', parentId: null }, 'TASKS');
      expect(found.id).toBe(health.id);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: health.id }, select: { label: true, color: true, forEvents: true, forTasks: true } })).toEqual({ label: 'Santé', color: '#fa5252', forEvents: true, forTasks: true });
      expect(await prisma.category.count({ where: { parentId: null } })).toBe(1);
      // Already usable for it: the label taken, as without a usage.
      await expect(createCategory({ label: 'Santé', parentId: null }, 'TASKS')).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      await expect(createCategory({ label: 'Santé', parentId: null, forRoutines: true })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
      // Under its parent, the same rule; its parent must allow it.
      expect((await createCategory({ label: 'DENTS', parentId: health.id }, 'TASKS')).id).toBe(teeth.id);
      await expect(createCategory({ label: 'Dents', parentId: health.id }, 'ROUTINES')).rejects.toThrow('La catégorie parente n’est pas utilisable pour les routines.');
      // Another level: a new category.
      const other = await createCategory({ label: 'Dents', parentId: null }, 'ROUTINES');
      expect(other.id).not.toBe(teeth.id);
      expect(other.forRoutines).toBe(true);
      // Archived: refused, nothing changed.
      await setArchived('CATEGORY', [other.id], true);
      await expect(createCategory({ label: 'Dents', parentId: null }, 'LISTS')).rejects.toThrow('Élément archivé');
      expect((await prisma.category.findUniqueOrThrow({ where: { id: other.id } })).forLists).toBe(false);
    });
  });

  it('the undo of a usage unchecked: the category and its sub-categories that lost it get it back at once, archived ones too with their parent; refused under a parent without it, or archived on their own', async () => {
    await run(async () => {
      const home = await createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTasks: true, forEvents: true });
      const garden = await createCategory({ label: 'Jardin', parentId: home.id, forTasks: true });
      const tools = await createCategory({ label: 'Outils', parentId: garden.id, forTasks: true });
      const kitchen = await createCategory({ label: 'Cuisine', parentId: home.id, forTasks: true });
      await setArchived('CATEGORY', [garden.id], true);
      await updateCategory(home.id, { forTasks: false });
      expect((await usagesOf(tools.id)).forTasks).toBe(false);
      // Children listed first: written parents first all the same.
      await restoreCategoryUsage('TASKS', [tools.id, kitchen.id, garden.id, home.id]);
      for (const id of [home.id, garden.id, tools.id, kitchen.id]) expect((await usagesOf(id)).forTasks).toBe(true);
      // Its parent no longer has it: refused, nothing written.
      await updateCategory(home.id, { forTasks: false });
      await expect(restoreCategoryUsage('TASKS', [garden.id, tools.id])).rejects.toThrow('La catégorie parente n’est pas utilisable pour les tâches.');
      expect((await usagesOf(garden.id)).forTasks).toBe(false);
      // Archived without its parent listed (not a cascade undone), or archived at the top level: refused, nothing written.
      await updateCategory(home.id, { forTasks: true });
      await expect(restoreCategoryUsage('TASKS', [garden.id, tools.id])).rejects.toThrow('Élément archivé');
      expect((await usagesOf(garden.id)).forTasks).toBe(false);
      expect((await usagesOf(tools.id)).forTasks).toBe(false);
      await updateCategory(home.id, { forTasks: false });
      await setArchived('CATEGORY', [home.id], true);
      await expect(restoreCategoryUsage('TASKS', [home.id])).rejects.toThrow('Élément archivé');
      expect((await usagesOf(home.id)).forTasks).toBe(false);
    });
  });

  it('one usage checked as the page « Catégories » sends it (`updateCategory` with one field): saved, read back by `categories`', async () => {
    // A signed-in request of the workspace (the session is only checked to be there).
    const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;
    /**
     * Runs an operation of the API in the workspace of the test.
     * @param {string} source Operation.
     * @param {Record<string, unknown>} variableValues Variables.
     * @returns {Promise<unknown>} Data.
     */
    const operation = async (source: string, variableValues: Record<string, unknown> = {}) => {
      const result = await run(async () => execute({ schema, document: parse(source), variableValues, contextValue: context }));
      expect(result.errors).toBeUndefined();
      return result.data;
    };
    const { id: home } = await run(() => createCategory({ label: 'Maison', color: '#fd7e14', parentId: null }));
    const { id: garden } = await run(() => createCategory({ label: 'Jardin', parentId: home }));
    for (const field of CATEGORY_USAGE_FIELD_LIST) {
      for (const [id, value] of [[home, true], [garden, true], [garden, false], [garden, true]] as const) {
        await operation('mutation ($id: ID!, $input: CategoryPatch!) { updateCategory(id: $id, input: $input) { id } }', { id, input: { [field]: value } });
        const { categories } = (await operation(`{ categories { id ${field} } }`)) as { categories: Record<string, unknown>[] };
        expect(categories.find((category) => category.id === id)?.[field]).toBe(value);
      }
    }
  });

  /**
   * Runs writes while other ones hold the rows of some categories (a transaction left open): each write started, then
   * waiting for those rows, before they are released. What two writes at once do, in the order the database lets them.
   * @param {string[]} ids Categories held.
   * @param {(() => Promise<unknown>)[]} writes Writes, started one after the other, each once waiting.
   * @returns {Promise<PromiseSettledResult<unknown>[]>} Their results.
   */
  const whileHeld = async (ids: string[], writes: (() => Promise<unknown>)[]): Promise<PromiseSettledResult<unknown>[]> => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      held = resolve;
    });
    const holder = run(() =>
      inTransaction(async () => {
        await prisma.$queryRaw`SELECT "id" FROM "Category" WHERE "id" = ANY(${ids}) FOR NO KEY UPDATE`;
        held();
        await released;
      }),
    );
    await holding;
    const started: Promise<unknown>[] = [];
    for (const write of writes) {
      started.push(run(write));
      // Waiting for the rows held (or for a write started before it) before the next one starts.
      for (let tries = 0; tries < 500; tries += 1) {
        const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`SELECT count(*)::int AS "waiting" FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`;
        if (waiting >= started.length) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    release();
    await holder;
    return Promise.allSettled(started);
  };

  it('usages changed at once on the same category (two tabs, quick clicks), each read before the others wrote: each change kept, none written over', async () => {
    const health = await run(() => createCategory({ label: 'Santé', color: '#fa5252', parentId: null }));
    const checked = await whileHeld([health.id], [() => updateCategory(health.id, { forEvents: true }), () => updateCategory(health.id, { forTasks: true }), () => updateCategory(health.id, { forRoutines: true })]);
    expect(checked.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
    expect(await run(() => usagesOf(health.id))).toEqual({ forEvents: true, forTasks: true, forRoutines: true });
    await whileHeld([health.id], [() => updateCategory(health.id, { forEvents: false }), () => updateCategory(health.id, { color: '#228be6' }), () => moveCategory(health.id, null, 0)]);
    expect(await run(() => usagesOf(health.id))).toEqual({ forEvents: false, forTasks: true, forRoutines: true });
  });

  it('a usage checked on a sub-category just after its parent loses it: refused under its field, never usable for what its parent is not', async () => {
    const home = await run(() => createCategory({ label: 'Maison', color: '#fd7e14', parentId: null, forTasks: true }));
    const garden = await run(() => createCategory({ label: 'Jardin', parentId: home.id }));
    const [parent, child] = await whileHeld([home.id, garden.id], [() => updateCategory(home.id, { forTasks: false }), () => updateCategory(garden.id, { forTasks: true })]);
    expect(parent.status).toBe('fulfilled');
    expect(child.status).toBe('rejected');
    expect((child as PromiseRejectedResult).reason).toBeInstanceOf(GraphQLError);
    expect((child as PromiseRejectedResult).reason.message).toBe('La catégorie parente n’est pas utilisable pour les tâches.');
    expect((await run(() => usagesOf(garden.id))).forTasks).toBe(false);
  });

  it('two siblings of the same key left by the migration (« Ōsaka », « Osaka »): their colour, image and usages still change, a rename is checked', async () => {
    await run(async () => {
      const osaka = await prisma.category.create({ data: { label: 'Osaka', color: '#228be6', forEvents: true } });
      const other = await prisma.category.create({ data: { label: 'Ōsaka', color: '#fa5252', forEvents: true } });
      await expect(updateCategory(other.id, { color: '#40c057', forTasks: true })).resolves.toMatchObject({ color: '#40c057', forTasks: true });
      await expect(updateCategory(osaka.id, { label: 'OSAKA' })).rejects.toThrow('Une catégorie porte déjà ce libellé.');
    });
  });

  it('the labels of a GitHub item: the category of that name the task has stays, before any other', async () => {
    await run(async () => {
      const dev = await createCategory({ label: 'Dev', color: '#228be6', parentId: null, forTasks: true });
      const own = await createCategory({ label: 'Bug', parentId: dev.id, forTasks: true });
      const top = await createCategory({ label: 'bug', color: '#e03131', parentId: null, forTasks: true });
      expect(await categoriesForLabels('TASKS', ['BUG'], [{ id: own.id, label: own.label }], DEFAULT_LABEL_COLOR)).toEqual([own.id]);
      expect(await categoriesForLabels('TASKS', ['BUG'], [], DEFAULT_LABEL_COLOR)).toEqual([top.id]);
      // Two labels of the same category: it once.
      expect(await categoriesForLabels('TASKS', ['Bug', 'bug'], [], DEFAULT_LABEL_COLOR)).toEqual([top.id]);
    });
  });

  it('a task made a routine, and back: the categories usable for what it becomes stay, the others go (and are counted lost)', async () => {
    await run(async () => {
      const both = await createCategory({ label: 'Santé', color: '#fa5252', parentId: null, forTasks: true, forRoutines: true });
      const tasksOnly = await createCategory({ label: 'Bug', color: '#e03131', parentId: null, forTasks: true });
      const task = await taskFactory.create({ label: 'Vitamines', categoryIds: [both.id, tasksOnly.id] });
      await expect(convertTaskToRoutine(task.id, false)).rejects.toMatchObject({ extensions: { lost: expect.objectContaining({ categories: 1 }) } });
      const routineId = await convertTaskToRoutine(task.id, true);
      expect((await prisma.routine.findUniqueOrThrow({ where: { id: routineId }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: both.id }]);
      const taskId = await convertRoutineToTask(routineId, true);
      expect((await prisma.task.findUniqueOrThrow({ where: { id: taskId }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: both.id }]);
    });
  });

  it('several tasks given a category no longer usable: refused, unless one of them has it (the same change on the others, as for an archived value)', async () => {
    await run(async () => {
      const old = await createCategory({ label: 'Ancien', color: DEFAULT_LABEL_COLOR, parentId: null, forTasks: true });
      const holder = await taskFactory.create({ label: 'A', categoryIds: [old.id] });
      const other = await taskFactory.create({ label: 'B' });
      await updateCategory(old.id, { forTasks: false });
      await expect(bulkUpdateTasks([other.id], { addCategoryIds: [old.id] })).rejects.toThrow('Cette catégorie n’est pas utilisable pour les tâches.');
      await bulkUpdateTasks([holder.id, other.id], { addCategoryIds: [old.id] });
      expect((await prisma.task.findUniqueOrThrow({ where: { id: other.id }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: old.id }]);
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
  it('refused when a sub-category would go up next to a category of the same label (nothing deleted)', async () => {
    await run(async () => {
      const kids = await createCategory({ label: 'Enfants', color: '#7950f2', parentId: null, forEvents: true });
      const family = await createCategory({ label: 'Famille', color: '#40c057', parentId: null, forEvents: true });
      await createCategory({ label: 'enfants', parentId: family.id, forEvents: true });
      await expect(deleteCategory(family.id)).rejects.toThrow('« enfants » existe déjà au niveau au-dessus : renommez-la ou fusionnez-la d’abord.');
      expect(await prisma.category.count({ where: { id: { in: [kids.id, family.id] } } })).toBe(2);
    });
  });

  it('what uses a category, in every feature, counted before its deletion', async () => {
    await run(async () => {
      const food = await createCategory({ label: 'Alimentation', color: '#40c057', parentId: null, forEvents: true, forTasks: true, forTreasury: true, forShopping: true });
      await createCategory({ label: 'Frais', parentId: food.id, forShopping: true });
      await calendarEventFactory.create({ categoryIds: [food.id] });
      await taskFactory.create({ label: 'Courses', categoryIds: [food.id] });
      await createProduct({ label: 'Pommes', categoryId: food.id, storeId: null, ...EMPTY_ARTICLE, unitId: null, missing: false });
      await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [food.id], amount: -100, repeatEvery: null, repeatUntil: null });
      expect(await categoryUses(food.id)).toEqual({
        events: 1,
        tasks: 1,
        routines: 0,
        projects: 0,
        lists: 0,
        treasuryEntries: 0,
        treasuryLines: 0,
        treasuryBudgets: 1,
        budgetsDeleted: 1,
        invoiceSettings: 0,
        products: 1,
        shoppingItems: 0,
        subCategories: 1,
      });
    });
  });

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
      expect((await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: both.id }, select: { categories: { select: { categoryId: true } } } })).categories).toEqual([{ categoryId: other.id }]);
    });
  });
});
