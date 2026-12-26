import { beforeEach, describe, expect, it } from 'vitest';
import {
  CONTAINED_LIST_DRAFT_MESSAGE,
  DRAFT_FORECAST_PAID_MESSAGE,
  DRAFT_LIST_MESSAGE,
  DRAFT_LIST_USED_MESSAGE,
  DRAFT_PARENT_MESSAGE,
  DRAFT_TIME_MESSAGE,
  GITHUB_ISSUE_DRAFT_MESSAGE,
  ISSUE_DUE_FIRST,
  SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE,
  TIME_SPENT_DRAFT_MESSAGE,
} from '@ordo/shared';
import { prisma } from '../src/db';
import { NOT_DRAFT } from '../src/services/core/drafts';
import { draftRefusal, setDraft } from '../src/services/workspaces/drafts';
import { bulkSetTasksArchived, bulkTransferTasks, createTask, setTaskArchived, undoTaskTransfer, updateTask } from '../src/services/tasks/tasks';
import { bulkSetRoutinesArchived, updateRoutine } from '../src/services/routines/routines';
import { createTimeEntry } from '../src/services/tasks/time-entries';
import { createDocument, defaultFields } from '../src/services/accounting/accounting-documents';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { createRecurringInvoice } from '../src/services/accounting/recurring-invoices';
import { createClient } from '../src/services/projects/clients';
import { addItem, createShoppingList, setItemPurchased } from '../src/services/shopping/shopping';
import { createOrder } from '../src/services/shopping/orders';
import { attachEntry } from '../src/services/shopping/entry-links';
import { addListChild, createList } from '../src/services/shopping/lists';
import { useList } from '../src/services/shopping/stock';
import { createAccount } from '../src/services/treasury/treasury';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { DEMO_COMPANY_PROFILE } from '../prisma/fixtures/accounting';
import { createEntry, EMPTY_ENTRY, parisAt, projectFactory, routineFactory, taskFactory } from '../prisma/fixtures/factories';
import { rule } from '../prisma/fixtures/scenario';
import { freezeAt, freshWorkspace } from './database';

// The refusals around the drafts (`docs/business-rules/cross-cutting/drafts.md`): restored under a draft, a draft
// along with it; an undo gives back the exact state, never an active item under a draft; time spent and drafts never
// together; a shopping list bought, a recurring invoice with invoices to issue, a list contained in another never made
// drafts; a list that is a draft neither used nor put in another list; a forecast that is a draft pays nothing. Each
// refusal foreseen by `draftRefusal`.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Message of the refusal of a write, none when it is accepted.
 * @param {() => Promise<unknown>} write Write.
 * @returns {Promise<string | null>} Message.
 */
const refusal = (write: () => Promise<unknown>): Promise<string | null> =>
  write().then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

/**
 * `draft`, `draftByCascade` and archived state of a task.
 * @param {string} id Task.
 * @returns {Promise<[boolean, boolean, boolean]>} Its state.
 */
const taskState = async (id: string): Promise<[boolean, boolean, boolean]> => {
  const task = await prisma.task.findUniqueOrThrow({ where: { id } });
  return [task.draft, task.draftByCascade, task.archivedAt !== null];
};

/**
 * Refusal `draftRefusal` foresees for an element.
 * @param {'TASK' | 'ROUTINE' | 'SHOPPING_LIST' | 'RECURRING_INVOICE' | 'LIST'} kind Kind.
 * @param {string} id Element.
 * @returns {Promise<string | null>} Message.
 */
async function foreseen(kind: 'TASK' | 'ROUTINE' | 'SHOPPING_LIST' | 'RECURRING_INVOICE' | 'LIST', id: string): Promise<string | null> {
  const model = { TASK: 'task', ROUTINE: 'routine', SHOPPING_LIST: 'shoppingList', RECURRING_INVOICE: 'recurringInvoice', LIST: 'list' }[kind] as 'task';
  const item = await (prisma[model] as typeof prisma.task).findUniqueOrThrow({ where: { id }, select: { id: true, draft: true, archivedAt: true } });
  return draftRefusal(kind, item);
}

describe('restaurer sous un brouillon', () => {
  it('restores an archived task under a draft as a draft along with it, with its sub-tasks; made active with it', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      const grandchild = await taskFactory.create({ label: 'Petit-enfant', parentId: child.id });
      await setTaskArchived(child.id, true);
      await setDraft('TASK', [parent.id], true);
      await setTaskArchived(child.id, false);
      expect(await taskState(child.id)).toEqual([true, true, false]);
      expect(await taskState(grandchild.id)).toEqual([true, true, false]);
      await setDraft('TASK', [parent.id], false);
      expect(await taskState(grandchild.id)).toEqual([false, false, false]);
    });
  });

  it('restores as drafts only the ancestors under the draft, those above it as they were', async () => {
    await inWorkspace(async () => {
      const grand = await taskFactory.create({ label: 'Grand-parent' });
      const parent = await taskFactory.create({ label: 'Parent', parentId: grand.id });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      await setDraft('TASK', [parent.id], true);
      // The draft parent left out of the archive of the grandparent; its sub-task archived on its own before.
      await prisma.task.update({ where: { id: child.id }, data: { ...NOT_DRAFT, draftByCascade: false, archivedAt: new Date(), archivedByCascade: false } });
      await setTaskArchived(grand.id, true);
      await setTaskArchived(child.id, false);
      expect(await taskState(child.id)).toEqual([true, true, false]);
      expect(await taskState(grand.id)).toEqual([false, false, false]);
    });
  });

  it('restores as drafts the sub-tasks archived along with it, not past one archived on its own', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const task = await taskFactory.create({ label: 'Tâche', parentId: parent.id });
      const own = await taskFactory.create({ label: 'Seule', parentId: task.id });
      const below = await taskFactory.create({ label: 'Sous la seule', parentId: own.id });
      await setTaskArchived(own.id, true);
      await setTaskArchived(task.id, true);
      // Time spent under the sub-task archived on its own: not restored, it does not refuse the restore.
      await prisma.task.update({ where: { id: below.id }, data: { archivedAt: null } });
      await createTimeEntry({ taskIds: [below.id], startedAt: parisAt('2026-11-02', 8), duration: 600 });
      await prisma.task.update({ where: { id: below.id }, data: { archivedAt: new Date() } });
      await setDraft('TASK', [parent.id], true);
      await setTaskArchived(task.id, false);
      expect(await taskState(task.id)).toEqual([true, true, false]);
      expect(await taskState(own.id)).toEqual([false, false, true]);
      expect(await taskState(below.id)).toEqual([false, false, true]);
    });
  });

  it('refuses to restore as a draft a task with time spent or an issue on GitHub; a bulk restore changes none', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const timed = await taskFactory.create({ label: 'Chronométrée', parentId: parent.id });
      const issue = await taskFactory.create({ label: 'Issue', parentId: parent.id });
      const plain = await taskFactory.create({ label: 'Simple', parentId: parent.id });
      await createTimeEntry({ taskIds: [timed.id], startedAt: parisAt('2026-11-02', 8), duration: 1800 });
      await prisma.task.update({ where: { id: issue.id }, data: { githubContentType: 'ISSUE', githubContentId: 'issue-1' } });
      await bulkSetTasksArchived([timed.id, issue.id, plain.id], true);
      await setDraft('TASK', [parent.id], true);
      expect(await refusal(() => setTaskArchived(timed.id, false))).toBe(TIME_SPENT_DRAFT_MESSAGE);
      expect(await refusal(() => setTaskArchived(issue.id, false))).toBe(GITHUB_ISSUE_DRAFT_MESSAGE);
      expect(await refusal(() => bulkSetTasksArchived([plain.id, timed.id], false))).toBe(TIME_SPENT_DRAFT_MESSAGE);
      // All of it or nothing: the first one stays archived too.
      expect(await taskState(plain.id)).toEqual([false, false, true]);
    });
  });

  it('restores an archived routine under a draft as a draft along with it', async () => {
    await inWorkspace(async () => {
      const parent = await routineFactory.create({ label: 'Matin' });
      const child = await routineFactory.create({ label: 'Café', parentId: parent.id });
      await bulkSetRoutinesArchived([child.id], true);
      await setDraft('ROUTINE', [parent.id], true);
      await bulkSetRoutinesArchived([child.id], false);
      expect(await prisma.routine.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ draft: true, draftByCascade: true, archivedAt: null });
    });
  });
});

describe('annuler rend l’état exact d’avant', () => {
  it('gives back to a sub-task its draft along with its parent when a transfer is undone', async () => {
    await inWorkspace(async () => {
      const [garden, house] = await Promise.all([projectFactory.create(), projectFactory.create()]);
      const parent = await taskFactory.create({ label: 'Haut', projectId: garden.id });
      const child = await taskFactory.create({ label: 'Bas', projectId: garden.id, parentId: parent.id });
      await setDraft('TASK', [parent.id], true);
      const links = await bulkTransferTasks([child.id], house.id);
      expect(await taskState(child.id)).toEqual([true, false, false]);
      await undoTaskTransfer([{ ids: [child.id], projectId: garden.id }], links);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ parentId: parent.id, draft: true, draftByCascade: true });
      await setDraft('TASK', [parent.id], false);
      expect(await taskState(child.id)).toEqual([false, false, false]);
    });
  });

  it('refuses an undo of a transfer that would put an active task under a parent made a draft since', async () => {
    await inWorkspace(async () => {
      const [garden, house] = await Promise.all([projectFactory.create(), projectFactory.create()]);
      const parent = await taskFactory.create({ label: 'Haut', projectId: garden.id });
      const child = await taskFactory.create({ label: 'Bas', projectId: garden.id, parentId: parent.id });
      const links = await bulkTransferTasks([child.id], house.id);
      await setDraft('TASK', [parent.id], true);
      expect(await refusal(() => undoTaskTransfer([{ ids: [child.id], projectId: garden.id }], links))).toBe(DRAFT_PARENT_MESSAGE);
      // All of it or nothing: still in the other project.
      expect(await prisma.task.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ parentId: null, projectId: house.id });
    });
  });

  it('refuses an undo of a move that would put an active task or routine under a parent made a draft since', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Haut' });
      const child = await taskFactory.create({ label: 'Bas', parentId: parent.id });
      await updateTask(child.id, { parentId: null });
      await setDraft('TASK', [parent.id], true);
      expect(await refusal(() => updateTask(child.id, { parentId: parent.id }, true))).toBe(DRAFT_PARENT_MESSAGE);

      const routine = await routineFactory.create({ label: 'Matin' });
      const sub = await routineFactory.create({ label: 'Café' });
      await setDraft('ROUTINE', [routine.id], true);
      expect(await refusal(() => updateRoutine(sub.id, routineFactory.build({ label: 'Café', parentId: routine.id }), { restoring: true }))).toBe(DRAFT_PARENT_MESSAGE);
    });
  });

  it('gives back each task of an activation undone as it was: drafts on their own stay so, those along stay along', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const own = await taskFactory.create({ label: 'Seule', parentId: parent.id });
      const along = await taskFactory.create({ label: 'Avec', parentId: parent.id });
      await setDraft('TASK', [own.id], true);
      await setDraft('TASK', [parent.id], true);
      // The three made active together, then the undo puts them back.
      await setDraft('TASK', [parent.id, own.id, along.id], false);
      // An id out of the selection given as a draft on its own is left as it is.
      const other = await taskFactory.create({ label: 'Autre' });
      const otherChild = await taskFactory.create({ label: 'Sous autre', parentId: other.id });
      await setDraft('TASK', [other.id], true);
      await setDraft('TASK', [parent.id, own.id, along.id], true, { ownDrafts: [parent.id, own.id, otherChild.id] });
      expect(await taskState(otherChild.id)).toEqual([true, true, false]);
      expect(await taskState(parent.id)).toEqual([true, false, false]);
      expect(await taskState(own.id)).toEqual([true, false, false]);
      expect(await taskState(along.id)).toEqual([true, true, false]);
    });
  });
});

describe('temps passé et brouillons', () => {
  it('refuses time spent on a draft task or routine, the time already there kept', async () => {
    await inWorkspace(async () => {
      const task = await createTask({ label: 'Esquisse' }, true);
      const routine = await routineFactory.create({ label: 'Matin' });
      await setDraft('ROUTINE', [routine.id], true);
      const at = { startedAt: parisAt('2026-11-02', 8), duration: 1800 };
      expect(await refusal(() => createTimeEntry({ taskIds: [task.id], ...at }))).toBe(DRAFT_TIME_MESSAGE);
      expect(await refusal(() => createTimeEntry({ routineIds: [routine.id], ...at }))).toBe(DRAFT_TIME_MESSAGE);
    });
  });

  it('refuses to make a draft of a task with time spent, or of its parent; the same for a routine', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      await createTimeEntry({ taskIds: [child.id], startedAt: parisAt('2026-11-02', 8), duration: 1800 });
      expect(await refusal(() => setDraft('TASK', [child.id], true))).toBe(TIME_SPENT_DRAFT_MESSAGE);
      expect(await refusal(() => setDraft('TASK', [parent.id], true))).toBe(TIME_SPENT_DRAFT_MESSAGE);
      expect(await foreseen('TASK', parent.id)).toBe(TIME_SPENT_DRAFT_MESSAGE);
      expect(await taskState(parent.id)).toEqual([false, false, false]);

      const routine = await routineFactory.create({ label: 'Matin' });
      await createTimeEntry({ routineIds: [routine.id], startedAt: parisAt('2026-11-02', 7), duration: 600 });
      expect(await refusal(() => setDraft('ROUTINE', [routine.id], true))).toBe(TIME_SPENT_DRAFT_MESSAGE);
      expect(await foreseen('ROUTINE', routine.id)).toBe(TIME_SPENT_DRAFT_MESSAGE);
    });
  });

  it('foresees the activation refused under a draft parent, and none on a task free to change', async () => {
    await inWorkspace(async () => {
      const parent = await createTask({ label: 'Parent' }, true);
      const child = await createTask({ label: 'Enfant', parentId: parent.id }, true);
      expect(await foreseen('TASK', child.id)).toBe(DRAFT_PARENT_MESSAGE);
      expect(await foreseen('TASK', parent.id)).toBeNull();
    });
  });
});

/** An item of its own, without anything but its label and its quantity typed by hand. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

/** An order without anything but its day. */
const ORDER = { storeId: null, date: '2026-11-02', number: null, url: null, itemIds: [] };

/**
 * An account opened with 1 000 € and an entry of it.
 * @param {'FORECAST' | 'ACTUAL'} status Status of the entry.
 * @returns {Promise<string>} Entry id.
 */
async function entryOf(status: 'FORECAST' | 'ACTUAL'): Promise<string> {
  const accountId = (await prisma.treasuryAccount.findFirst({ select: { id: true } }))?.id ?? (await createAccount({ label: 'Compte courant', openingBalance: 1000, openingDate: '2026-10-01' })).id;
  return (await createEntry({ ...EMPTY_ENTRY, accountId, status, date: '2026-11-03', label: 'Courses', amount: -20, categoryIds: [], methodId: null })).id;
}

describe('liste d’achats et brouillon', () => {
  it('refuses to make a draft of a shopping list bought, ordered or paid', async () => {
    await inWorkspace(async () => {
      const bought = await createShoppingList({ label: 'Achetée', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: bought.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
      expect(await foreseen('SHOPPING_LIST', bought.id)).toBeNull();
      await setItemPurchased(milk.id, true);
      expect(await refusal(() => setDraft('SHOPPING_LIST', [bought.id], true))).toBe(SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);
      expect(await foreseen('SHOPPING_LIST', bought.id)).toBe(SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);

      const ordered = await createShoppingList({ label: 'Commandée', taskIds: [], missing: false });
      await createOrder(ordered.id, ORDER);
      expect(await refusal(() => setDraft('SHOPPING_LIST', [ordered.id], true))).toBe(SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);

      const paid = await createShoppingList({ label: 'Payée', taskIds: [], missing: false });
      await attachEntry({ shoppingListId: paid.id }, await entryOf('ACTUAL'));
      expect(await refusal(() => setDraft('SHOPPING_LIST', [paid.id], true))).toBe(SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);
    });
  });

  it('refuses to pay a shopping list with a forecast that is a draft', async () => {
    await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const forecast = await entryOf('FORECAST');
      await setDraft('TREASURY_ENTRY', [forecast], true);
      expect(await refusal(() => attachEntry({ shoppingListId: list.id }, forecast))).toBe(DRAFT_FORECAST_PAID_MESSAGE);
      expect((await prisma.shoppingList.findUniqueOrThrow({ where: { id: list.id } })).entryId).toBeNull();
    });
  });
});

describe('facture récurrente et brouillon', () => {
  it('refuses to make a draft of a recurring invoice with invoices to issue', async () => {
    await inWorkspace(async () => {
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Maintenance',
        lines: [{ kind: 'ITEM', label: 'Maintenance', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null }],
      });
      const due = await createRecurringInvoice(invoice.id, { label: 'Maintenance', recurrence: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), startDate: '2026-11-01', active: true });
      expect(await refusal(() => setDraft('RECURRING_INVOICE', [due.id], true))).toBe(ISSUE_DUE_FIRST);
      expect(await foreseen('RECURRING_INVOICE', due.id)).toBe(ISSUE_DUE_FIRST);
      const later = await createRecurringInvoice(invoice.id, { label: 'Plus tard', recurrence: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), startDate: '2026-12-01', active: true });
      await setDraft('RECURRING_INVOICE', [later.id], true);
      expect((await prisma.recurringInvoice.findUniqueOrThrow({ where: { id: later.id } })).draft).toBe(true);
    });
  });
});

describe('liste dans une liste et brouillon', () => {
  it('refuses a draft put in another list or used, and to make a draft of a list contained in another', async () => {
    await inWorkspace(async () => {
      const fields = { categoryIds: [], note: null, projectId: null };
      const trip = await createList({ label: 'Voyage', ...fields });
      const bag = await createList({ label: 'Valise', ...fields });
      const draft = await createList({ label: 'Trousse', ...fields }, true);
      expect(await refusal(() => addListChild(trip.id, { childListId: draft.id, multiplier: 1 }))).toBe(DRAFT_LIST_MESSAGE);
      expect(await refusal(() => useList(draft.id, 1))).toBe(DRAFT_LIST_USED_MESSAGE);
      await addListChild(trip.id, { childListId: bag.id, multiplier: 1 });
      expect(await refusal(() => setDraft('LIST', [bag.id], true))).toBe(CONTAINED_LIST_DRAFT_MESSAGE);
      expect(await foreseen('LIST', bag.id)).toBe(CONTAINED_LIST_DRAFT_MESSAGE);
      // The list containing it can be a draft.
      await setDraft('LIST', [trip.id], true);
      expect((await prisma.list.findUniqueOrThrow({ where: { id: trip.id } })).draft).toBe(true);
    });
  });
});
