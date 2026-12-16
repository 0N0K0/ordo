import type { GraphQLError } from 'graphql';
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingListProjectIds } from '@ordo/shared';
import { prisma } from '../src/db';
import { attachEntry } from '../src/services/shopping/entry-links';
import { createOrder, updateOrder } from '../src/services/shopping/orders';
import { addItem, createShoppingList, duplicateShoppingList, setItemPurchased, updateShoppingList } from '../src/services/shopping/shopping';
import { LIST_PROJECTS, listProjectSources } from '../src/services/shopping/list-projects';
import { shoppingLinksLost, shoppingListOccurrences } from '../src/services/shopping/list-routines';
import { setProjectArchived } from '../src/services/projects/projects';
import { bulkDeleteRoutines, bulkSetRoutinesArchived, moveRoutineOccurrence, patchRoutine, removeRoutineException } from '../src/services/routines/routines';
import { convertRoutineToTask } from '../src/services/routines/conversion';
import { deleteProject, projectLosses } from '../src/services/projects/projects';
import { createAccount } from '../src/services/treasury/treasury';
import { createContributor } from '../src/services/people/contributors';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt, projectFactory, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// The project of a shopping list and of an order, and the occurrences of routines a shopping list is for
// (`docs/business-rules/supplies/shopping.md`, « Projet d’une liste d’achats ou d’une commande », « Occurrences de
// routines d’une liste d’achats »), and the project a treasury entry paying them takes.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** An order without store, number nor link, of the 11th of December. */
const ORDER = { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] };

/** An item of its own, without anything but its label. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

/**
 * Message of the refusal of a write (none: done).
 * @param {Promise<unknown>} write Write.
 * @returns {Promise<string>} Message.
 */
const refusalOf = (write: Promise<unknown>): Promise<string> =>
  write.then(
    () => 'none',
    (error: Error) => error.message,
  );

/**
 * Projects a shopping list is in, as the API reads them.
 * @param {string} id Shopping list.
 * @returns {Promise<string[]>} Projects.
 */
const projectsOf = (id: string) => inWorkspace(async () => shoppingListProjectIds(listProjectSources(await prisma.shoppingList.findUniqueOrThrow({ where: { id }, select: LIST_PROJECTS }))));

/**
 * A routine « Noël » every 25th of December from 2025, in a project if given.
 * @param {string | null} [projectId] Project. Optional. Default = none.
 * @returns {Promise<string>} Routine.
 */
const christmas = (projectId: string | null = null) =>
  inWorkspace(async () => (await routineFactory.create({ label: 'Noël', startDate: '2025-12-25', recurrence: rule({ frequency: 'YEARLY' }), projectId })).id);

/**
 * A treasury entry of the 11th of December.
 * @param {string} label Label.
 * @param {string | null} [projectId] Its own project. Optional. Default = none.
 * @returns {Promise<string>} Entry.
 */
async function entryOf(label: string, projectId: string | null = null): Promise<string> {
  const { id: accountId } = await createAccount({ label: `Compte ${label}`, openingBalance: 0, openingDate: '2026-10-01' });
  return (await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label, amount: -10, categoryIds: [], methodId: null, projectId })).id;
}

beforeEach(async () => {
  freezeAt(parisAt('2026-12-11', 9));
  workspace = await freshWorkspace();
});

describe('projet d’une liste d’achats ou d’une commande', () => {
  it('puts a list and an order in a project of their own, an archived one refused when newly chosen and kept when already there', async () => {
    const { house, old } = await inWorkspace(async () => ({ house: (await projectFactory.create({ label: 'Maison' })).id, old: (await projectFactory.create({ label: 'Ancien' })).id }));
    await inWorkspace(() => setProjectArchived(old, true));
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: house }));
    expect(list.projectId).toBe(house);
    expect(await refusalOf(inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: old })))).toBe('Élément archivé : restaurez-le pour le modifier.');
    expect(await refusalOf(inWorkspace(() => updateShoppingList(list.id, { projectId: old })))).toBe('Élément archivé : restaurez-le pour le modifier.');
    const order = await inWorkspace(() => createOrder(null, { ...ORDER, projectId: house }));
    expect(order.projectId).toBe(house);
    await inWorkspace(() => setProjectArchived(house, true));
    // Archived since: it stays, and the other fields still change.
    expect((await inWorkspace(() => updateShoppingList(list.id, { label: 'Courses du samedi' }))).projectId).toBe(house);
    expect((await inWorkspace(() => updateOrder(order.id, { number: '7' }))).projectId).toBe(house);
    expect(await refusalOf(inWorkspace(() => updateOrder(order.id, { projectId: old })))).toBe('Élément archivé : restaurez-le pour le modifier.');
    expect((await inWorkspace(() => updateOrder(order.id, { projectId: null }))).projectId).toBeNull();
  });

  it('refuses a project of another workspace', async () => {
    const elsewhere = await inWorkspace(async () => (await projectFactory.create({ label: 'Ailleurs' })).id);
    workspace = await freshWorkspace();
    expect(await refusalOf(inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: elsewhere })))).toBe('Projet introuvable.');
    expect(await refusalOf(inWorkspace(() => createOrder(null, { ...ORDER, projectId: elsewhere })))).toBe('Projet introuvable.');
  });

  it('never gives an order the project of its list; a copy of a list keeps its own project', async () => {
    const house = await inWorkspace(async () => (await projectFactory.create({ label: 'Maison' })).id);
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: house }));
    expect((await inWorkspace(() => createOrder(list.id, ORDER))).projectId).toBeNull();
    expect((await inWorkspace(() => duplicateShoppingList(list.id))).projectId).toBe(house);
  });

  it('is in a project by its own field, by its tasks or by the routines of its occurrences', async () => {
    const { house, garden, party } = await inWorkspace(async () => ({
      house: (await projectFactory.create({ label: 'Maison' })).id,
      garden: (await projectFactory.create({ label: 'Jardin' })).id,
      party: (await projectFactory.create({ label: 'Fêtes' })).id,
    }));
    const task = await inWorkspace(() => taskFactory.create({ label: 'Tailler la haie', projectId: garden }));
    const noel = await christmas(party);
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats', taskIds: [task.id], missing: false, projectId: house }));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    expect(await projectsOf(list.id)).toEqual([house, garden, party]);
    // Counted with what the deletion of the project leaves: by its own field only.
    expect(await inWorkspace(() => projectLosses([house, party]))).toMatchObject({ shoppingLists: 1, shoppingOrders: 0 });
  });
});

describe('occurrences de routines d’une liste d’achats', () => {
  it('takes a day that identifies an occurrence, refuses another one, keeps each once', async () => {
    const noel = await christmas();
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats de Noël', taskIds: [], missing: false }));
    expect(await refusalOf(inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-24' }] })))).toBe('Cette routine n’a pas d’occurrence ce jour-là.');
    await inWorkspace(() =>
      updateShoppingList(list.id, {
        routineOccurrences: [
          { routineId: noel, date: '2026-12-25' },
          { routineId: noel, date: '2026-12-25' },
          { routineId: noel, date: '2025-12-25' },
        ],
      }),
    );
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([
      { routineId: noel, date: '2025-12-25' },
      { routineId: noel, date: '2026-12-25' },
    ]);
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([{ routineId: noel, date: '2026-12-25' }]);
  });

  it('refuses an archived routine newly chosen, keeps the occurrence of one archived since', async () => {
    const noel = await christmas();
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats de Noël', taskIds: [], missing: false }));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    await inWorkspace(() => bulkSetRoutinesArchived([noel], true));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([{ routineId: noel, date: '2026-12-25' }]);
    expect(await refusalOf(inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2025-12-25' }] })))).toBe('Élément archivé : restaurez-le pour le modifier.');
  });

  it('follows its occurrence when it moves, and goes (the list staying) when it disappears', async () => {
    const noel = await christmas();
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats de Noël', taskIds: [], missing: false }));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    expect(await inWorkspace(() => moveRoutineOccurrence(noel, '2026-12-25', '2026-12-24'))).toBe('2026-12-24');
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([{ routineId: noel, date: '2026-12-24' }]);
    // Every 1st of January instead: its occurrences of Christmas disappear, the link counted to confirm.
    const refused = await inWorkspace(() => patchRoutine(noel, { startDate: '2026-01-01', exceptions: [] }, { confirmLoss: false })).catch((error: GraphQLError) => error);
    expect((refused as GraphQLError).extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { shoppingLists: 1 } });
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([{ routineId: noel, date: '2026-12-24' }]);
    await inWorkspace(() => patchRoutine(noel, { startDate: '2026-01-01', exceptions: [] }, { confirmLoss: true }));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([]);
    expect(await inWorkspace(() => prisma.shoppingList.count({ where: { id: list.id } }))).toBe(1);
  });
});

describe('occurrences de routines d’une liste d’achats : fusion, suppression', () => {
  it('keeps one link when its occurrence is merged into another one the list has: none left on the day it left', async () => {
    const daily = await inWorkspace(async () => (await routineFactory.create({ label: 'Courses', startDate: '2026-12-01', recurrence: rule({ frequency: 'DAILY' }) })).id);
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats', taskIds: [], missing: false }));
    await inWorkspace(() =>
      updateShoppingList(list.id, {
        routineOccurrences: [
          { routineId: daily, date: '2026-12-24' },
          { routineId: daily, date: '2026-12-25' },
        ],
      }),
    );
    await inWorkspace(() => moveRoutineOccurrence(daily, '2026-12-25', '2026-12-24', undefined, 'MERGE'));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([{ routineId: daily, date: '2026-12-24' }]);
    expect(await inWorkspace(() => prisma.shoppingListRoutineMerge.count())).toBe(1);
    // The merge undone: the link it dropped is made again on the day of the occurrence, its note gone.
    await inWorkspace(() => removeRoutineException(daily, '2026-12-25', [], true));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([
      { routineId: daily, date: '2026-12-24' },
      { routineId: daily, date: '2026-12-25' },
    ]);
    expect(await inWorkspace(() => prisma.shoppingListRoutineMerge.count())).toBe(0);
  });

  it('forgets the note of a dropped link once the merge is removed another way', async () => {
    const daily = await inWorkspace(async () => (await routineFactory.create({ label: 'Courses', startDate: '2026-12-01', recurrence: rule({ frequency: 'DAILY' }) })).id);
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats', taskIds: [], missing: false }));
    await inWorkspace(() =>
      updateShoppingList(list.id, {
        routineOccurrences: [
          { routineId: daily, date: '2026-12-24' },
          { routineId: daily, date: '2026-12-25' },
        ],
      }),
    );
    await inWorkspace(() => moveRoutineOccurrence(daily, '2026-12-25', '2026-12-24', undefined, 'MERGE'));
    // Mondays only: the 25th of December (a Friday) is no longer a day of its rule, its merge no longer applies.
    await inWorkspace(() => patchRoutine(daily, { recurrence: rule({ weekdays: [1] }) }, { confirmLoss: true }));
    expect(await inWorkspace(() => prisma.shoppingListRoutineMerge.count())).toBe(0);
  });

  it('counts the links of a routine turned into a task in the confirmation', async () => {
    const noel = await christmas();
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats de Noël', taskIds: [], missing: false }));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    await expect(inWorkspace(() => convertRoutineToTask(noel, false))).rejects.toMatchObject({ extensions: { code: 'CONFIRMATION_REQUIRED', lost: { shoppingLists: 1 } } });
  });

  it('counts the links a deletion of the routine takes, then they go with it (the list stays)', async () => {
    const noel = await christmas();
    const list = await inWorkspace(() => createShoppingList({ label: 'Achats de Noël', taskIds: [], missing: false }));
    await inWorkspace(() => updateShoppingList(list.id, { routineOccurrences: [{ routineId: noel, date: '2026-12-25' }] }));
    expect(await inWorkspace(() => shoppingLinksLost({ routineIds: [noel] }))).toBe(1);
    await inWorkspace(() => bulkDeleteRoutines([noel], true));
    expect(await inWorkspace(() => shoppingListOccurrences(list.id))).toEqual([]);
    expect(await inWorkspace(() => prisma.shoppingList.count({ where: { id: list.id } }))).toBe(1);
  });

  it('leaves a list and an order without project when their project is deleted', async () => {
    const house = await inWorkspace(async () => (await projectFactory.create({ label: 'Maison' })).id);
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: house }));
    const order = await inWorkspace(() => createOrder(null, { ...ORDER, projectId: house }));
    await inWorkspace(() => deleteProject(house));
    expect((await inWorkspace(() => prisma.shoppingList.findUniqueOrThrow({ where: { id: list.id } }))).projectId).toBeNull();
    expect((await inWorkspace(() => prisma.shoppingOrder.findUniqueOrThrow({ where: { id: order.id } }))).projectId).toBeNull();
  });
});

describe('mouvement qui paie une liste d’achats ou une commande', () => {
  it('takes the project of the list on the lines it adds, when it has none', async () => {
    const house = await inWorkspace(async () => (await projectFactory.create({ label: 'Maison' })).id);
    const { list, entry } = await inWorkspace(async () => {
      const member = await createContributor({ name: 'Paul', handle: 'paul' });
      const created = await createShoppingList({ label: 'Courses', taskIds: [], missing: false, projectId: house });
      const bread = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Pain', typedQuantity: 1, unitPrice: 2, memberIds: [member.id] });
      await setItemPurchased(bread.id, true);
      return { list: created.id, entry: await entryOf('Boulangerie') };
    });
    await inWorkspace(() => attachEntry({ shoppingListId: list }, entry));
    const lines = await inWorkspace(() => prisma.treasuryEntryLine.findMany({ where: { entryId: entry }, select: { label: true, projectId: true } }));
    expect(lines).toEqual([{ label: 'Courses', projectId: house }]);
    // Detached, the entry keeps the project its lines took.
    await inWorkspace(() => attachEntry({ shoppingListId: list }, null));
    expect(await inWorkspace(() => prisma.treasuryEntryLine.findMany({ where: { entryId: entry }, select: { projectId: true } }))).toEqual([{ projectId: house }]);
  });

  it('takes the project of an order on itself when nothing is split, keeps its own project otherwise', async () => {
    const { house, shop } = await inWorkspace(async () => ({ house: (await projectFactory.create({ label: 'Maison' })).id, shop: (await projectFactory.create({ label: 'Boutique' })).id }));
    const order = await inWorkspace(() => createOrder(null, { ...ORDER, projectId: house }));
    const plain = await inWorkspace(() => entryOf('Drive'));
    await inWorkspace(() => attachEntry({ orderId: order.id }, plain));
    expect((await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id: plain } }))).projectId).toBe(house);
    const other = await inWorkspace(() => createOrder(null, { ...ORDER, projectId: house }));
    const own = await inWorkspace(() => entryOf('Drive 2', shop));
    await inWorkspace(() => attachEntry({ orderId: other.id }, own));
    expect((await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id: own } }))).projectId).toBe(shop);
  });

  it('takes no archived project, and none from a list in several projects by its tasks', async () => {
    const { garden, party } = await inWorkspace(async () => ({ garden: (await projectFactory.create({ label: 'Jardin' })).id, party: (await projectFactory.create({ label: 'Fêtes' })).id }));
    const tasks = await inWorkspace(async () => [(await taskFactory.create({ label: 'Haie', projectId: garden })).id, (await taskFactory.create({ label: 'Sapin', projectId: party })).id]);
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: tasks, missing: false }));
    const entry = await inWorkspace(() => entryOf('Magasin'));
    await inWorkspace(() => attachEntry({ shoppingListId: list.id }, entry));
    expect((await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry } }))).projectId).toBeNull();
    const order = await inWorkspace(() => createOrder(null, { ...ORDER, projectId: garden }));
    await inWorkspace(() => setProjectArchived(garden, true));
    const late = await inWorkspace(() => entryOf('Magasin 2'));
    await inWorkspace(() => attachEntry({ orderId: order.id }, late));
    expect((await inWorkspace(() => prisma.treasuryEntry.findUniqueOrThrow({ where: { id: late } }))).projectId).toBeNull();
  });
});
