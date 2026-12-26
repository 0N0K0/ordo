import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, DRAFT_LIST_MESSAGE, DRAFT_MOVED_MESSAGE, DRAFT_POINTED_MESSAGE, DRAFT_SHOPPING_LIST_MESSAGE, POINTED_DRAFT_MESSAGE, ruleApart, SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE } from '@ordo/shared';
import { prisma } from '../src/db';
import { createAccount, DRAFT_REALIZED_MESSAGE, realizeForecast, treasuryProjection } from '../src/services/treasury/treasury';
import { groupEntries, moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { importStatement } from '../src/services/treasury/treasury-import';
import { relationLoans } from '../src/services/treasury/treasury-loans';
import { setPointed } from '../src/services/treasury/treasury-pointing';
import { draftRefusal, setDraft } from '../src/services/workspaces/drafts';
import { budgetChart, budgetReport, createBudget } from '../src/services/treasury/treasury-budgets';
import { createCategory } from '../src/services/categories/categories';
import { createDocument, defaultFields } from '../src/services/accounting/accounting-documents';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { createRecurringInvoice, DRAFT_ISSUE, hasIssueDue, issueRecurringInvoice } from '../src/services/accounting/recurring-invoices';
import { createClient } from '../src/services/projects/clients';
import { addItem, createShoppingList, setItemPurchased } from '../src/services/shopping/shopping';
import { createDelivery, createOrder, setDeliveryReceived, setOrderList } from '../src/services/shopping/orders';
import { attachEntry } from '../src/services/shopping/entry-links';
import { setItemMissing } from '../src/services/shopping/purchases';
import { expectedDeliveriesWhere } from '../src/services/shopping/expected-deliveries';
import { addListToChecklist, addListToShoppingList, checklist, createList, createShoppingListFrom, setListLinks } from '../src/services/shopping/lists';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { DEMO_COMPANY_PROFILE } from '../prisma/fixtures/accounting';
import { createEntry, EMPTY_ENTRY, parisAt, taskFactory } from '../prisma/fixtures/factories';
import { rule } from '../prisma/fixtures/scenario';
import { freezeAt, freshWorkspace } from './database';

// A draft counts nowhere (`docs/business-rules/cross-cutting/drafts.md`): in the treasury (forecast, balances, budgets),
// the recurring invoices (« À émettre », « Émettre »), the shopping (bought, ordered, paid) and the lists (added to a
// shopping list or a checklist).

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
 * An account opened with 1 000 € and a forecast of it on 10 November 2026.
 * @param {number} amount Signed amount of the forecast.
 * @param {boolean} draft The forecast is a draft.
 * @param {object} [more] Other fields of the forecast. Optional.
 * @returns {Promise<{ accountId: string, forecastId: string }>} Ids.
 */
async function forecastOf(amount: number, draft: boolean, more: Partial<Parameters<typeof createEntry>[0]> = {}) {
  const accountId = (await prisma.treasuryAccount.findFirst({ select: { id: true } }))?.id ?? (await createAccount({ label: 'Compte courant', openingBalance: 1000, openingDate: '2026-10-01' })).id;
  const forecast = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-10', label: draft ? 'Esquisse' : 'Loyer', amount, categoryIds: [], methodId: null, ...more });
  if (draft) await setDraft('TREASURY_ENTRY', [forecast.id], true);
  return { accountId, forecastId: forecast.id };
}

describe('une prévision en brouillon', () => {
  it('stays in the forecast, flagged, out of the balance and the curves', async () => {
    await inWorkspace(async () => {
      const active = await forecastOf(-300, false);
      const draft = await forecastOf(-500, true);
      const projection = await treasuryProjection('2026-11-02', '2026-11-01', '2026-11-30', { perAccount: true });
      expect(projection.items.map((item) => [item.entryId, item.draft])).toEqual(
        expect.arrayContaining([
          [active.forecastId, false],
          [draft.forecastId, true],
        ]),
      );
      // 1 000 € less the active forecast only.
      expect(projection.series.at(-1)?.balance).toBe(70000);
      expect(projection.accounts[0].series.at(-1)?.balance).toBe(70000);
    });
  });

  it('is neither realized nor put into a split', async () => {
    await inWorkspace(async () => {
      const { accountId, forecastId } = await forecastOf(-500, true);
      const other = await forecastOf(-100, false);
      const actual = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-02', label: 'Carte', amount: -600, categoryIds: [], methodId: null });
      expect(await refusal(() => realizeForecast(forecastId, '2026-11-10', { date: '2026-11-10', amount: -500 }))).toBe(DRAFT_REALIZED_MESSAGE);
      expect(await refusal(() => moveEntriesIntoSplit({ entryIds: [forecastId], targetId: actual.id }))).toBe(DRAFT_MOVED_MESSAGE);
      expect(await refusal(() => moveEntriesIntoSplit({ entryIds: [forecastId], targetId: actual.id, copy: true }))).toBe(DRAFT_MOVED_MESSAGE);
      // Taking another one into its split.
      expect(await refusal(() => moveEntriesIntoSplit({ entryIds: [other.forecastId], targetId: forecastId }))).toBe(DRAFT_MOVED_MESSAGE);
      expect(await refusal(() => groupEntries({ entryIds: [forecastId, other.forecastId], accountId, date: '2026-11-10', label: 'Groupe', amount: -600 }))).toBe(DRAFT_MOVED_MESSAGE);
      expect(await prisma.treasuryEntry.count({ where: { id: forecastId } })).toBe(1);
      // A statement realizing it: refused whole, nothing written.
      const rows = [
        { date: '2026-11-01', label: 'Carte', amount: -4 },
        { date: '2026-11-10', label: 'Prélèvement', amount: -500, forecastId, occurrence: '2026-11-10' },
      ];
      expect(await refusal(() => importStatement({ accountId, mapping: null, rows }))).toBe(DRAFT_REALIZED_MESSAGE);
      expect(await prisma.treasuryEntry.count({ where: { status: 'ACTUAL' } })).toBe(1);
    });
  });
});

describe('une prévision en brouillon, prêts et pointage', () => {
  it('counts in no loan with a relation', async () => {
    await inWorkspace(async () => {
      const relation = await prisma.treasuryRelation.create({ data: { name: 'Léa' } });
      const loanLine = (value: number) => [{ label: 'Prêt', mode: 'AMOUNT' as const, value, memberId: null, categoryIds: [], contextId: null, loan: true, relationId: relation.id }];
      await forecastOf(-200, false, { lines: loanLine(-200) });
      const draft = await forecastOf(-500, true, { lines: loanLine(-500) });
      const [loans] = await relationLoans('2026-11-02', '2026-12-31');
      expect(loans).toMatchObject({ relationId: relation.id, forecastBalance: 200, totalBalance: 200, out: 200 });
      expect(loans.items.map((item) => item.entryId)).not.toContain(draft.forecastId);
    });
  });

  it('is not pointed, nor an occurrence or a line of it; unpointed, it may be', async () => {
    await inWorkspace(async () => {
      const simple = await forecastOf(-500, true, { lines: [{ label: 'Part', mode: 'AMOUNT', value: -100, memberId: null, categoryIds: [], contextId: null }] });
      const [line] = await prisma.treasuryEntryLine.findMany({ where: { entryId: simple.forecastId } });
      const repeated = await forecastOf(-50, true, { recurrence: ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence });
      expect(await refusal(() => setPointed({ entryIds: [simple.forecastId], pointed: true }))).toBe(DRAFT_POINTED_MESSAGE);
      expect(await refusal(() => setPointed({ lineIds: [line.id], pointed: true }))).toBe(DRAFT_POINTED_MESSAGE);
      expect(await refusal(() => setPointed({ occurrences: [{ entryId: repeated.forecastId, day: '2026-12-10' }], pointed: true }))).toBe(DRAFT_POINTED_MESSAGE);
      expect(await prisma.treasuryPointedOccurrence.count()).toBe(0);
      expect(await refusal(() => setPointed({ entryIds: [simple.forecastId], pointed: false }))).toBeNull();
    });
  });

  it('a forecast pointed (itself, an occurrence, a line) is not made a draft, the refusal foreseen', async () => {
    await inWorkspace(async () => {
      const simple = await forecastOf(-500, false);
      await setPointed({ entryIds: [simple.forecastId], pointed: true });
      expect(await refusal(() => setDraft('TREASURY_ENTRY', [simple.forecastId], true))).toBe(POINTED_DRAFT_MESSAGE);
      expect(await draftRefusal('TREASURY_ENTRY', await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: simple.forecastId } }))).toBe(POINTED_DRAFT_MESSAGE);
      const repeated = await forecastOf(-50, false, { recurrence: ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence });
      await setPointed({ occurrences: [{ entryId: repeated.forecastId, day: '2026-12-10' }], pointed: true });
      expect(await refusal(() => setDraft('TREASURY_ENTRY', [repeated.forecastId], true))).toBe(POINTED_DRAFT_MESSAGE);
      // Unpointed: made a draft.
      await setPointed({ entryIds: [simple.forecastId], pointed: false });
      expect(await refusal(() => setDraft('TREASURY_ENTRY', [simple.forecastId], true))).toBeNull();
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: repeated.forecastId } })).draft).toBe(false);
    });
  });
});

describe('un budget en brouillon', () => {
  it('is followed nowhere: its movements are out of budget, and the forecasts that are drafts count nowhere', async () => {
    await inWorkspace(async () => {
      const food = (await createCategory({ label: 'Courses', parentId: null, forTreasury: true })).id;
      const budget = { month: '2026-11', memberId: null, contextId: null, categoryIds: [food], amount: -400, repeatEvery: null, repeatUntil: null };
      await createBudget(budget, true);
      await forecastOf(-100, false, { categoryIds: [food] });
      await forecastOf(-50, true, { categoryIds: [food] });
      const report = await budgetReport('2026-11', '2026-11', null, '2026-11-02');
      expect(report.map((row) => [row.budgeted, row.budget, row.forecast])).toEqual([[false, 0, -10000]]);
      const chart = await budgetChart(null, '2026-11', null, '2026-11-02');
      expect(chart.some((row) => row.kind === 'BUDGET')).toBe(false);
      // Made active, it is followed.
      const [{ id }] = await prisma.treasuryBudget.findMany({ select: { id: true } });
      await setDraft('TREASURY_BUDGET', [id], false);
      expect((await budgetReport('2026-11', '2026-11', null, '2026-11-02')).map((row) => [row.budgeted, row.budget, row.forecast])).toEqual([[true, -40000, -10000]]);
    });
  });
});

describe('une facture récurrente en brouillon', () => {
  it('has nothing to issue, refuses « Émettre » and is out of the forecast', async () => {
    await inWorkspace(async () => {
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Maintenance',
        lines: [{ kind: 'ITEM', label: 'Maintenance', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null }],
      });
      const recurring = await createRecurringInvoice(invoice.id, { label: 'Maintenance', recurrence: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), startDate: '2026-11-01', active: true }, true);
      const stored = await prisma.recurringInvoice.findUniqueOrThrow({ where: { id: recurring.id } });
      expect(hasIssueDue(stored, '2026-11-02')).toBe(false);
      expect(await refusal(() => issueRecurringInvoice(recurring.id, '2026-11-01', '2026-11-02'))).toBe(DRAFT_ISSUE);
      expect((await treasuryProjection('2026-11-02', '2026-11-01', '2026-12-31')).items.some((item) => item.recurringInvoiceId === recurring.id)).toBe(false);
      // Made active: to issue.
      await setDraft('RECURRING_INVOICE', [recurring.id], false);
      expect(hasIssueDue(await prisma.recurringInvoice.findUniqueOrThrow({ where: { id: recurring.id } }), '2026-11-02')).toBe(true);
    });
  });
});

/** An item of its own, without anything but its label and its quantity typed by hand. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

/** An order without anything but its day. */
const ORDER = { storeId: null, date: '2026-11-02', number: null, url: null, itemIds: [] };

describe('une liste d’achats en brouillon', () => {
  it('is neither bought, ordered nor paid', async () => {
    await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false, draft: true });
      const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
      expect(await refusal(() => setItemPurchased(milk.id, true))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      expect(await refusal(() => createOrder(list.id, ORDER))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      const own = await createOrder(null, ORDER);
      expect(await refusal(() => setOrderList(own.id, list.id))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      const { accountId } = await forecastOf(-10, false);
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-02', label: 'Courses', amount: -20, categoryIds: [], methodId: null });
      expect(await refusal(() => attachEntry({ shoppingListId: list.id }, entry.id))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      expect(await prisma.shoppingItem.findUniqueOrThrow({ where: { id: milk.id }, select: { purchasedAt: true } })).toEqual({ purchasedAt: null });
    });
  });

  it('a draft once ordered: its delivery is neither received nor expected', async () => {
    await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
      const order = await createOrder(list.id, { ...ORDER, itemIds: [milk.id] });
      const delivery = await createDelivery(order.id, { label: null, trackingUrl: null, pickup: false, windowFrom: '2026-11-03T09:00:00.000Z', windowTo: '2026-11-03T12:00:00.000Z', address: null, lat: null, lon: null, itemIds: [milk.id] });
      const expected = () => prisma.shoppingDelivery.count({ where: expectedDeliveriesWhere({ from: '2026-11-03', to: '2026-11-03', includeArchived: true, receivedInPeriod: false }) });
      expect(await expected()).toBe(1);
      // An ordered list is not made a draft; written so by hand, the readings and the writes still leave it out.
      await expect(setDraft('SHOPPING_LIST', [list.id], true)).rejects.toThrow(SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);
      await prisma.shoppingList.update({ where: { id: list.id }, data: { draft: true } });
      expect(await expected()).toBe(0);
      expect(await refusal(() => setDeliveryReceived(delivery.id, true))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      expect(await refusal(() => setItemMissing(milk.id, true))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
      // Its order paid: refused too (the holder of the order is the list).
      const { accountId } = await forecastOf(-10, false);
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-02', label: 'Drive', amount: -20, categoryIds: [], methodId: null });
      expect(await refusal(() => attachEntry({ orderId: order.id }, entry.id))).toBe(DRAFT_SHOPPING_LIST_MESSAGE);
    });
  });
});

describe('une liste en brouillon', () => {
  it('is added neither to a shopping list nor to a checklist, nor newly attached', async () => {
    await inWorkspace(async () => {
      const draft = await createList({ label: 'Valise', categoryIds: [], note: null, projectId: null }, true);
      const active = await createList({ label: 'Trousse', categoryIds: [], note: null, projectId: null });
      await prisma.listItem.create({ data: { listId: active.id, label: 'Brosse', position: 0 } });
      const shopping = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      expect(await refusal(() => addListToShoppingList({ shoppingListId: shopping.id }, draft.id, 1))).toBe(DRAFT_LIST_MESSAGE);
      expect(await refusal(() => createShoppingListFrom({ label: 'Voyage', taskIds: [], missing: false, listIds: [draft.id] }))).toBe(DRAFT_LIST_MESSAGE);
      const task = await taskFactory.create({ label: 'Partir' });
      expect(await refusal(() => setListLinks({ taskId: task.id }, [{ listId: draft.id, multiplier: 1 }]))).toBe(DRAFT_LIST_MESSAGE);
      await setListLinks({ taskId: task.id }, [{ listId: active.id, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      expect(await refusal(() => addListToChecklist(made!.id, draft.id, 1))).toBe(DRAFT_LIST_MESSAGE);
      // Attached, then made a draft: left out of the checklists made afterwards.
      await setDraft('LIST', [active.id], true);
      const other = await taskFactory.create({ label: 'Revenir' });
      await prisma.listLink.create({ data: { taskId: other.id, listId: active.id, multiplier: 1, position: 0 } });
      expect(await checklist({ taskId: other.id })).toBeNull();
    });
  });
});
