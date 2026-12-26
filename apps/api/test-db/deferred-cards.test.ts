/* eslint-disable no-restricted-syntax -- rows written past the services on purpose where the database alone is tried. */
import { DEBIT_MONTH_BEFORE_DATE, DEFAULT_RECURRENCE, STATEMENT_ROW_ONE_MATCH, formatDay, ruleApart, sumOf, monthOfDate } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { accountBalance, CARD_SPLIT_TARGET, createAccount, deleteAccount, realizeForecast, treasuryProjection, updateEntry } from '../src/services/treasury/treasury';
import { CARD_DEBIT_DONE_ALREADY, CARD_DEBIT_OF_OTHER_ACCOUNT, CARD_OF_OTHER_ACCOUNT, importStatement } from '../src/services/treasury/treasury-import';
import { CARD_MIX, CARD_MOVE_TARGET, groupEntries, moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { transferLines, transferLinesToNewEntry } from '../src/services/treasury/treasury-line-transfers';
import { ACCOUNT_OF_CARD, cardDebits, createCard, deleteCard, METHOD_OF_CARD, setCardDebitDone, updateCard } from '../src/services/treasury/treasury-cards';
import { createPaymentMethod, deletePaymentMethod } from '../src/services/treasury/treasury-settings';
import { budgetReport } from '../src/services/treasury/treasury-budgets';
import { setArchived } from '../src/services/workspaces/archive';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Deferred debit cards (`docs/business-rules/finances/treasury.md`, « Cartes à débit différé »): the movements on a
// card count in the balance of its account only through the debit of their card, computed by month.

let workspace: WorkspaceScope;

/** Today of the tests. */
const TODAY = '2026-11-02';

/** « Tous les mois » from its first day, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence;

beforeEach(async () => {
  freezeAt(parisAt(TODAY, 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * An account, a payment method and a card on them, debited on the 5th.
 * @returns {Promise<{ accountId: string, methodId: string, cardId: string }>} Ids.
 */
async function cardSetup(): Promise<{ accountId: string; methodId: string; cardId: string }> {
  const account = await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' });
  const method = await createPaymentMethod({ label: 'Carte', incoming: true, outgoing: true });
  const card = await createCard({ label: 'Visa', accountId: account.id, methodId: method.id, debitDay: 5 });
  return { accountId: account.id, methodId: method.id, cardId: card.id };
}

/**
 * A movement on a card, not split.
 * @param {{ accountId: string, cardId: string }} ids Account and card.
 * @param {object} fields Label, date, amount, month of debit and, for a forecast, its status and rule.
 * @returns {Promise<{ id: string }>} Entry.
 */
const onCard = (ids: { accountId: string; cardId: string }, fields: { label: string; date: string; amount: number; debitMonth: string; status?: 'ACTUAL' | 'FORECAST'; recurrence?: typeof MONTHLY }) =>
  createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, cardId: ids.cardId, ...fields });

/**
 * Balance of an account at the end of a day, in cents.
 * @param {string} accountId Account.
 * @param {string} day Day.
 * @returns {Promise<number>} Balance.
 */
const balanceOn = async (accountId: string, day: string) => accountBalance(await prisma.treasuryAccount.findUniqueOrThrow({ where: { id: accountId } }), day);

describe('the balance of the account of a card', () => {
  it('counts the debit of the card, on its day in theory while expected, then on the day ticked; never its movements', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' });
      await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, label: 'Salaire', date: '2026-10-25', amount: 1000 });
      // Expected: not in the actual balance, but in the forecast on the 5th.
      expect(await balanceOn(ids.accountId, '2026-11-30')).toBe(1000_00);
      const projection = await treasuryProjection(TODAY, '2026-10-01', '2026-11-30');
      const debit = projection.items.find((item) => item.kind === 'CARD_DEBIT');
      expect(debit).toMatchObject({ date: '2026-11-05', amount: -30_00, cardId: ids.cardId, debitMonth: '2026-11', debitDoneOn: null, overdue: false, parts: [] });
      // The movement on the card is shown, never counted.
      expect(projection.series.find((point) => point.forecast && point.date === '2026-11-04')?.balance).toBe(1000_00);
      expect(projection.series.find((point) => point.forecast && point.date === '2026-11-05')?.balance).toBe(970_00);
      // Ticked on the 7th: actual that day.
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-11', date: '2026-11-07' });
      expect(await balanceOn(ids.accountId, '2026-11-06')).toBe(1000_00);
      expect(await balanceOn(ids.accountId, '2026-11-07')).toBe(970_00);
      // No longer ticked: expected again.
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-11', date: null });
      expect(await balanceOn(ids.accountId, '2026-11-30')).toBe(1000_00);
    });
  });

  it('a month ticked stays open: a movement added or changed changes its debit, still actual', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const book = await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-10' });
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-10', date: '2026-10-28' });
      await onCard(ids, { label: 'Pharmacie', date: '2026-10-22', amount: -12.5, debitMonth: '2026-10' });
      await updateEntry(book.id, { amount: -40 });
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-10', toMonth: '2026-10' });
      expect(debit).toMatchObject({ month: '2026-10', status: 'ACTUAL', date: '2026-10-28', amount: -52_50 });
      expect(await balanceOn(ids.accountId, TODAY)).toBe(-52_50);
    });
  });
});

describe('the debit of a month', () => {
  it('leaves out a forecast that is a draft: neither in its total nor as a month of the card', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      const draft = await onCard(ids, { label: 'Cadeau', date: '2026-11-25', amount: -50, debitMonth: '2026-12', status: 'FORECAST' });
      const later = await onCard(ids, { label: 'Voyage', date: '2027-02-10', amount: -200, debitMonth: '2027-02', status: 'FORECAST' });
      await prisma.treasuryEntry.updateMany({ where: { id: { in: [draft.id, later.id] } }, data: { draft: true } });
      const debits = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-11', toMonth: '2027-03' });
      expect(debits.map((debit) => [debit.month, debit.amount])).toEqual([['2026-12', -30_00]]);
      expect(debits[0].occurrences).toEqual([]);
    });
  });

  it('totals the actual movements and the occurrences still expected of the month, the same month or the next, an exception moving one', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      // Debited the next month, each occurrence; that of 15 January moved to March.
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-12', status: 'FORECAST', recurrence: MONTHLY });
      await updateEntry(subscription.id, { exceptions: [{ date: '2027-01-15', kind: 'MOVED', debitMonth: '2027-03' }] });
      // Another, simple, debited the same month.
      await onCard(ids, { label: 'Cadeau', date: '2026-12-10', amount: -25, debitMonth: '2026-12', status: 'FORECAST' });
      const debits = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-12', toMonth: '2027-03' });
      expect(debits.map((debit) => [debit.month, debit.amount, debit.day, debit.status])).toEqual([
        ['2026-12', -65_00, '2026-12-05', 'FORECAST'],
        ['2027-01', -10_00, '2027-01-05', 'FORECAST'],
        ['2027-03', -20_00, '2027-03-05', 'FORECAST'],
      ]);
      expect(debits[0].occurrences.map((occurrence) => occurrence.occurrence).sort()).toEqual(['2026-11-15', '2026-12-10']);
    });
  });

  it('a repeated forecast whose first day moves keeps its month of debit after each occurrence', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-12', status: 'FORECAST', recurrence: MONTHLY });
      await updateEntry(subscription.id, { date: '2027-01-15' });
      const stored = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: subscription.id } });
      expect(monthOfDate(stored.debitMonth as Date)).toBe('2027-02');
    });
  });
});

describe('a movement on a card', () => {
  it('takes the account and the payment method of its card; another one given is refused', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const other = await createAccount({ label: 'Épargne', openingBalance: 0, openingDate: '2026-10-01' });
      const cash = await createPaymentMethod({ label: 'Espèces', incoming: true, outgoing: true });
      await expect(onCard({ ...ids, accountId: other.id }, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' })).rejects.toThrow(ACCOUNT_OF_CARD);
      await expect(createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], accountId: ids.accountId, cardId: ids.cardId, debitMonth: '2026-11', methodId: cash.id, label: 'Librairie', date: '2026-10-20', amount: -30 })).rejects.toThrow(METHOD_OF_CARD);
      const book = await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' });
      expect(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ methodId: ids.methodId, accountId: ids.accountId });
      // An entry of another account put on the card moves to its account, with its method.
      const lunch = await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: cash.id, accountId: other.id, label: 'Déjeuner', date: '2026-10-21', amount: -15 });
      await updateEntry(lunch.id, { cardId: ids.cardId, debitMonth: '2026-11' });
      expect(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: lunch.id } })).toMatchObject({ accountId: ids.accountId, methodId: ids.methodId, cardId: ids.cardId });
      // The card changes method and account: its movements follow.
      await updateCard(ids.cardId, { methodId: cash.id, accountId: other.id });
      const moved = await prisma.treasuryEntry.findMany({ where: { cardId: ids.cardId } });
      expect(moved.map((entry) => [entry.accountId, entry.methodId])).toEqual([
        [other.id, cash.id],
        [other.id, cash.id],
      ]);
      // Off the card: back to its account itself.
      await updateEntry(lunch.id, { cardId: null, debitMonth: null });
      expect(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: lunch.id } })).toMatchObject({ cardId: null, debitMonth: null, accountId: other.id });
    });
  });

  it('has its card and its month of debit, both or neither, in the database too', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const base = { accountId: ids.accountId, methodId: ids.methodId, status: 'ACTUAL' as const, date: new Date('2026-10-20'), valueDate: new Date('2026-10-20'), label: 'Librairie', amount: -30 };
      await expect(prisma.treasuryEntry.create({ data: { ...base, cardId: ids.cardId } })).rejects.toThrow(/TreasuryEntry_card_debit_month_check/);
      await expect(prisma.treasuryEntry.create({ data: { ...base, debitMonth: new Date('2026-11-01') } })).rejects.toThrow(/TreasuryEntry_card_debit_month_check/);
      await expect(prisma.treasuryEntry.create({ data: { ...base, cardId: ids.cardId, debitMonth: new Date('2026-11-03') } })).rejects.toThrow(/TreasuryEntry_card_debit_month_check/);
      await expect(prisma.treasuryEntry.create({ data: { ...base, methodId: null, cardId: ids.cardId, debitMonth: new Date('2026-11-01') } })).rejects.toThrow(/TreasuryEntry_card_method_check/);
      await expect(prisma.treasuryEntry.create({ data: { ...base, status: 'FORECAST', recurrence: MONTHLY, cardId: ids.cardId, debitMonth: new Date('2026-12-01') } })).rejects.toThrow(/TreasuryEntry_card_repeated_month_check/);
      const other = await createAccount({ label: 'Épargne', openingBalance: 0, openingDate: '2026-10-01' });
      await expect(prisma.treasuryEntry.create({ data: { ...base, accountId: other.id, cardId: ids.cardId, debitMonth: new Date('2026-11-01') } })).rejects.toThrow(/TreasuryEntry_cardId_accountId_workspaceId_fkey/);
    });
  });

  it('counts in the budgets on its own day, never its debit; a card with movements, its account and its method are kept', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' });
      const report = await budgetReport('2026-10', '2026-11', null, TODAY);
      const actualOf = (month: string) => sumOf(report.filter((row) => row.month === month), (row) => row.actual + row.forecast);
      expect(actualOf('2026-10')).toBe(-30_00);
      expect(actualOf('2026-11')).toBe(0);
      await expect(deleteCard(ids.cardId)).rejects.toThrow('Cette carte a des mouvements : archivez-la plutôt.');
      await expect(deletePaymentMethod(ids.methodId)).rejects.toThrow('Des cartes ont ce moyen de paiement : archivez-le plutôt.');
      await prisma.treasuryEntry.deleteMany({ where: { cardId: ids.cardId } });
      await expect(deleteAccount(ids.accountId)).rejects.toThrow('Ce compte a des cartes : archivez-le plutôt.');
    });
  });
});

describe('realizing an occurrence of a forecast on a card', () => {
  it('makes an actual movement on the same card, of the month of debit of the occurrence', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-12', status: 'FORECAST', recurrence: MONTHLY });
      await updateEntry(subscription.id, { exceptions: [{ date: '2027-01-15', kind: 'MOVED', debitMonth: '2027-03' }] });
      const december = await realizeForecast(subscription.id, '2026-12-15', { date: '2026-12-16', amount: -10 });
      const january = await realizeForecast(subscription.id, '2027-01-15', { date: '2027-01-15', amount: -11 });
      const read = await prisma.treasuryEntry.findMany({ where: { id: { in: [december.id, january.id] } }, orderBy: { date: 'asc' } });
      expect(read.map((entry) => [entry.status, entry.cardId, monthOfDate(entry.debitMonth as Date), entry.methodId, formatDay(entry.date)])).toEqual([
        ['ACTUAL', ids.cardId, '2027-01', ids.methodId, '2026-12-16'],
        ['ACTUAL', ids.cardId, '2027-03', ids.methodId, '2027-01-15'],
      ]);
      // The occurrence realized is counted once: by the actual movement.
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2027-01', toMonth: '2027-01' });
      expect(debit.amount).toBe(-10_00);
      expect(debit.occurrences).toEqual([]);
    });
  });
});

describe('the debit of a card in the forecast', () => {
  it('overdue: expected today; ticked after today: on that day; ticked by today: in the actual balance only', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      // October, debited on 5 October, not ticked: overdue.
      await onCard(ids, { label: 'Librairie', date: '2026-09-20', amount: -30, debitMonth: '2026-10' });
      // November, ticked on 10 November (after today).
      await onCard(ids, { label: 'Pharmacie', date: '2026-10-20', amount: -20, debitMonth: '2026-11' });
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-11', date: '2026-11-10' });
      // December, ticked on 1 November (by today).
      await onCard(ids, { label: 'Cadeau', date: '2026-10-25', amount: -5, debitMonth: '2026-12' });
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-12', date: '2026-11-01' });
      const projection = await treasuryProjection(TODAY, '2026-10-01', '2026-12-31');
      const debits = projection.items.filter((item) => item.kind === 'CARD_DEBIT');
      expect(debits.map((item) => [item.debitMonth, item.date, item.dueDate, item.overdue, item.debitDoneOn, item.amount])).toEqual([
        ['2026-10', TODAY, '2026-10-05', true, null, -30_00],
        ['2026-11', '2026-11-10', '2026-11-10', false, '2026-11-10', -20_00],
      ]);
      expect(projection.balance).toBe(-5_00);
      // The past curve: the debit ticked on 1 November, that day.
      expect(projection.series.find((point) => !point.forecast && point.date === '2026-10-31')?.balance).toBe(0);
      expect(projection.series.find((point) => !point.forecast && point.date === '2026-11-01')?.balance).toBe(-5_00);
      // The forecast: the overdue one today, the ticked one on its day; never the movements themselves.
      expect(projection.series.find((point) => point.forecast && point.date === TODAY)?.balance).toBe(-35_00);
      expect(projection.series.find((point) => point.forecast && point.date === '2026-11-10')?.balance).toBe(-55_00);
      expect(projection.series.at(-1)?.balance).toBe(-55_00);
    });
  });
});

describe('a forecast on a card realized elsewhere', () => {
  it('into a split: only an entry of the same card and month of debit', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-12', status: 'FORECAST', recurrence: MONTHLY });
      const otherMonth = await onCard(ids, { label: 'Courses', date: '2026-11-15', amount: -50, debitMonth: '2026-11' });
      const offCard = await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, label: 'Retrait', date: '2026-11-15', amount: -50 });
      await expect(realizeForecast(subscription.id, '2026-11-15', { date: '2026-11-15', amount: -10 }, otherMonth.id)).rejects.toThrow(CARD_SPLIT_TARGET);
      await expect(realizeForecast(subscription.id, '2026-11-15', { date: '2026-11-15', amount: -10 }, offCard.id)).rejects.toThrow(CARD_SPLIT_TARGET);
      const sameMonth = await onCard(ids, { label: 'Courses', date: '2026-11-16', amount: -50, debitMonth: '2026-12' });
      await realizeForecast(subscription.id, '2026-11-15', { date: '2026-11-15', amount: -10 }, sameMonth.id);
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-12', toMonth: '2026-12' });
      expect(debit.amount).toBe(-50_00);
    });
  });

  it('from the statement of another account: refused, nothing imported', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const other = await createAccount({ label: 'Épargne', openingBalance: 0, openingDate: '2026-10-01' });
      const gift = await onCard(ids, { label: 'Cadeau', date: '2026-11-10', amount: -25, debitMonth: '2026-11', status: 'FORECAST' });
      await expect(importStatement({ accountId: other.id, mapping: null, rows: [{ date: '2026-11-10', label: 'CB CADEAU', amount: -25, forecastId: gift.id }] })).rejects.toThrow(CARD_OF_OTHER_ACCOUNT);
      expect(await prisma.treasuryEntry.findUnique({ where: { id: gift.id } })).not.toBeNull();
    });
  });
});

describe('the debit of a card in the statement of its bank', () => {
  it('ticks its month « prélèvement effectué » on the day of the operation, creating no movement', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' });
      const before = await prisma.treasuryEntry.count();
      const result = await importStatement({
        accountId: ids.accountId,
        mapping: null,
        rows: [
          { date: '2026-11-06', label: 'PRLV CARTE VISA', amount: -30.5, cardDebit: { cardId: ids.cardId, month: '2026-11' } },
          { date: '2026-11-07', label: 'Boulangerie', amount: -4 },
        ],
      });
      expect(result).toEqual({ created: 1, realized: 0, debited: 1 });
      expect(await prisma.treasuryEntry.count()).toBe(before + 1);
      // Ticked on the day of the operation; it keeps the computed total (the gap shows when pointing).
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-11', toMonth: '2026-11' });
      expect(debit).toMatchObject({ status: 'ACTUAL', doneOn: '2026-11-06', amount: -30_00 });
    });
  });

  it('refuses, importing nothing: a card of another account, a month ticked already', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const other = await createAccount({ label: 'Épargne', openingBalance: 0, openingDate: '2026-10-01' });
      await onCard(ids, { label: 'Librairie', date: '2026-10-20', amount: -30, debitMonth: '2026-11' });
      const before = await prisma.treasuryEntry.count();
      const rows = [
        { date: '2026-11-04', label: 'Boulangerie', amount: -4 },
        { date: '2026-11-06', label: 'PRLV CARTE VISA', amount: -30, cardDebit: { cardId: ids.cardId, month: '2026-11' } },
      ];
      await expect(importStatement({ accountId: other.id, mapping: null, rows })).rejects.toThrow(CARD_DEBIT_OF_OTHER_ACCOUNT);
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-11', date: '2026-11-05' });
      await expect(importStatement({ accountId: ids.accountId, mapping: null, rows })).rejects.toThrow(CARD_DEBIT_DONE_ALREADY);
      expect(await prisma.treasuryEntry.count()).toBe(before);
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-11', toMonth: '2026-11' });
      expect(debit.doneOn).toBe('2026-11-05');
      // Both a forecast and a debit: refused.
      await expect(importStatement({ accountId: ids.accountId, mapping: null, rows: [{ ...rows[1], forecastId: 'x' }] })).rejects.toMatchObject({ extensions: { fields: { 'rows.0.cardDebit': STATEMENT_ROW_ONE_MATCH } } });
    });
  });
});

describe('a month ticked « prélèvement effectué »', () => {
  it('counts its actual movements only: an occurrence still expected is listed, not counted', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-11', status: 'FORECAST', recurrence: MONTHLY });
      const [open] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-12', toMonth: '2026-12' });
      expect(open.amount).toBe(-40_00);
      expect(open.occurrences).toEqual([{ entryId: expect.any(String), occurrence: '2026-12-15', amount: -10_00, counted: true }]);
      await setCardDebitDone({ cardId: ids.cardId, month: '2026-12', date: '2026-12-05' });
      const [done] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-12', toMonth: '2026-12' });
      expect(done.amount).toBe(-30_00);
      expect(done.occurrences).toEqual([{ entryId: expect.any(String), occurrence: '2026-12-15', amount: -10_00, counted: false }]);
      // The balance counts the total ticked.
      expect(await balanceOn(ids.accountId, '2026-12-31')).toBe(-30_00);
    });
  });

  it('lists the drafts when asked, never counted; a month of drafts only, a debit of 0', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      const gift = await onCard(ids, { label: 'Cadeau', date: '2026-11-25', amount: -50, debitMonth: '2026-12', status: 'FORECAST' });
      const trip = await onCard(ids, { label: 'Voyage', date: '2027-02-10', amount: -200, debitMonth: '2027-02', status: 'FORECAST' });
      await prisma.treasuryEntry.updateMany({ where: { id: { in: [gift.id, trip.id] } }, data: { draft: true } });
      const debits = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-11', toMonth: '2027-03', drafts: true });
      expect(debits.map((debit) => [debit.month, debit.amount, debit.occurrences.map((occurrence) => [occurrence.entryId, occurrence.counted])])).toEqual([
        ['2026-12', -30_00, [[gift.id, false]]],
        ['2027-02', 0, [[trip.id, false]]],
      ]);
    });
  });
});

/**
 * Refusal of a month of debit before the month of the movement, under a field.
 * @param {string} field Field.
 * @returns {object} Error expected.
 */
const beforeDate = (field: string) => ({ extensions: { fields: { [field]: DEBIT_MONTH_BEFORE_DATE } } });

describe('the month of debit of a movement on a card', () => {
  it('never comes before the month of its day, in the database too', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      await expect(onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-10' })).rejects.toMatchObject(beforeDate('debitMonth'));
      const book = await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-11' });
      // Its day moved past its month of debit: debited the month of its new day; a month given before it, refused.
      await updateEntry(book.id, { date: '2026-12-02' });
      expect(monthOfDate((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: book.id } })).debitMonth as Date)).toBe('2026-12');
      await expect(updateEntry(book.id, { date: '2027-01-02', debitMonth: '2026-12' })).rejects.toMatchObject(beforeDate('debitMonth'));
      await expect(prisma.treasuryEntry.update({ where: { id: book.id }, data: { debitMonth: new Date('2026-10-01') } })).rejects.toThrow('TreasuryEntry_card_month_not_before_check');
      // An occurrence « modifiée » debited before its month: refused.
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-11', status: 'FORECAST', recurrence: MONTHLY });
      await expect(updateEntry(subscription.id, { exceptions: [{ date: '2027-01-15', kind: 'MOVED', debitMonth: '2026-12' }] })).rejects.toMatchObject(beforeDate('exceptions'));
    });
  });

  it('realized on a day of a later month: debited that month', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-30', amount: -10, debitMonth: '2026-11', status: 'FORECAST', recurrence: MONTHLY });
      const paid = await realizeForecast(subscription.id, '2026-11-30', { date: '2026-12-01', amount: -10 });
      expect(monthOfDate((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: paid.id } })).debitMonth as Date)).toBe('2026-12');
      // Into the split of a movement of the card: that of the month it is debited, the month of the day paid.
      const december = await onCard(ids, { label: 'Courses', date: '2026-12-03', amount: -40, debitMonth: '2026-12' });
      await realizeForecast(subscription.id, '2026-12-30', { date: '2027-01-02', amount: -10 }, december.id).catch((error: unknown) => expect(String(error)).toContain(CARD_SPLIT_TARGET));
      await realizeForecast(subscription.id, '2026-12-30', { date: '2026-12-30', amount: -10 }, december.id);
    });
  });
});

describe('movements on a card put into a split', () => {
  it('grouped: the new movement keeps their card and month, its account and payment method; a mix is refused', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const other = await createAccount({ label: 'Épargne', openingBalance: 0, openingDate: '2026-10-01' });
      const book = await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      const pharmacy = await onCard(ids, { label: 'Pharmacie', date: '2026-11-21', amount: -12, debitMonth: '2026-12' });
      const later = await onCard(ids, { label: 'Cadeau', date: '2026-11-22', amount: -5, debitMonth: '2027-01' });
      const offCard = await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, label: 'Retrait', date: '2026-11-21', amount: -50 });
      const group = { accountId: other.id, date: '2026-11-21', label: 'Achats', amount: -42 };
      await expect(groupEntries({ ...group, entryIds: [book.id, later.id] })).rejects.toThrow(CARD_MIX);
      await expect(groupEntries({ ...group, entryIds: [book.id, offCard.id] })).rejects.toThrow(CARD_MIX);
      await expect(groupEntries({ ...group, entryIds: [book.id, pharmacy.id], date: '2027-01-02' })).rejects.toMatchObject(beforeDate('date'));
      // Copied, on an archived card: refused (a new movement is never given an archived card).
      await setArchived('TREASURY_CARD', [ids.cardId], true);
      await expect(groupEntries({ ...group, entryIds: [book.id, pharmacy.id], copy: true })).rejects.toThrow('Élément archivé');
      // Moved: the card kept, archived or not.
      const grouped = await groupEntries({ ...group, entryIds: [book.id, pharmacy.id] });
      const read = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: grouped.id } });
      expect([read.cardId, monthOfDate(read.debitMonth as Date), read.accountId, read.methodId]).toEqual([ids.cardId, '2026-12', ids.accountId, ids.methodId]);
      const [debit] = await cardDebits({ cardIds: [ids.cardId], fromMonth: '2026-12', toMonth: '2026-12' });
      expect(debit.amount).toBe(-42_00);
    });
  });

  it('moved: into a movement of the same card and month only; a mix is refused', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const book = await onCard(ids, { label: 'Librairie', date: '2026-11-20', amount: -30, debitMonth: '2026-12' });
      const later = await onCard(ids, { label: 'Cadeau', date: '2026-11-22', amount: -5, debitMonth: '2027-01' });
      const otherMonth = await onCard(ids, { label: 'Courses', date: '2026-11-22', amount: -60, debitMonth: '2027-01' });
      const offCard = await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, label: 'Retrait', date: '2026-11-21', amount: -50 });
      const sameMonth = await onCard(ids, { label: 'Marché', date: '2026-11-23', amount: -80, debitMonth: '2026-12' });
      await expect(moveEntriesIntoSplit({ entryIds: [book.id, later.id], targetId: sameMonth.id })).rejects.toThrow(CARD_MIX);
      await expect(moveEntriesIntoSplit({ entryIds: [book.id], targetId: otherMonth.id })).rejects.toThrow(CARD_MOVE_TARGET);
      await expect(moveEntriesIntoSplit({ entryIds: [book.id], targetId: offCard.id })).rejects.toThrow(CARD_MOVE_TARGET);
      await moveEntriesIntoSplit({ entryIds: [book.id], targetId: sameMonth.id });
      expect(await prisma.treasuryEntry.findUnique({ where: { id: book.id } })).toBeNull();
      // Off any card into a movement on a card: allowed (it takes them in its debit).
      await moveEntriesIntoSplit({ entryIds: [offCard.id], targetId: sameMonth.id });
    });
  });
});

describe('lines realizing an occurrence of a forecast on a card, transferred', () => {
  it('go into a movement of the same card and month of debit only, as a realization', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const subscription = await onCard(ids, { label: 'Abonnement', date: '2026-11-15', amount: -10, debitMonth: '2026-12', status: 'FORECAST', recurrence: MONTHLY });
      const shopping = await onCard(ids, { label: 'Courses', date: '2026-11-16', amount: -50, debitMonth: '2026-12' });
      await realizeForecast(subscription.id, '2026-11-15', { date: '2026-11-15', amount: -10 }, shopping.id);
      const [line] = await prisma.treasuryEntryLine.findMany({ where: { entryId: shopping.id, realizedForecastId: subscription.id } });
      const otherMonth = await onCard(ids, { label: 'Marché', date: '2026-11-20', amount: -30, debitMonth: '2027-01' });
      const offCard = await createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId: null, accountId: ids.accountId, label: 'Retrait', date: '2026-11-21', amount: -50 });
      await expect(transferLines({ lineIds: [line.id], targetId: otherMonth.id })).rejects.toMatchObject({ extensions: { fields: { targetId: CARD_SPLIT_TARGET } } });
      await expect(transferLines({ lineIds: [line.id], targetId: offCard.id })).rejects.toMatchObject({ extensions: { fields: { targetId: CARD_SPLIT_TARGET } } });
      await expect(transferLinesToNewEntry({ lineIds: [line.id], accountId: ids.accountId, date: '2026-11-15', label: 'Abonnement' })).rejects.toMatchObject({ extensions: { fields: { cardId: CARD_SPLIT_TARGET } } });
      const moved = await transferLinesToNewEntry({ lineIds: [line.id], accountId: ids.accountId, date: '2026-11-15', label: 'Abonnement', cardId: ids.cardId, debitMonth: '2026-12' });
      expect((await prisma.treasuryEntryLine.findFirstOrThrow({ where: { entryId: moved.id } })).realizedForecastId).toBe(subscription.id);
    });
  });
});

describe('a new movement off any card from lines or entries', () => {
  it('takes the payment method of the entry of the lines, or the one the entries grouped share, when it fits its direction', async () => {
    await inWorkspace(async () => {
      const ids = await cardSetup();
      const cheque = await createPaymentMethod({ label: 'Chèque', incoming: false, outgoing: true });
      const line = { mode: 'AMOUNT' as const, memberId: null, categoryIds: [], contextId: null, label: null };
      /**
       * An actual entry off any card on 10 November.
       * @param {string} label Label.
       * @param {number} amount Signed amount.
       * @param {string | null} methodId Payment method.
       * @param {(typeof line & { value: number })[]} [lines] Its split. Optional. Default = none.
       * @returns {Promise<{ id: string }>} Entry.
       */
      const off = (label: string, amount: number, methodId: string | null, lines: (typeof line & { value: number })[] = []) =>
        createEntry({ ...EMPTY_ENTRY, status: 'ACTUAL', categoryIds: [], methodId, accountId: ids.accountId, label, date: '2026-11-10', amount, lines });
      const shopping = await off('Courses', -100, cheque.id, [{ ...line, value: -30 }, { ...line, value: 20 }]);
      const [out, back] = await prisma.treasuryEntryLine.findMany({ where: { entryId: shopping.id }, orderBy: { position: 'asc' } });
      const paid = await transferLinesToNewEntry({ lineIds: [out.id], accountId: ids.accountId, date: '2026-11-10', label: 'Glace' });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: paid.id } })).methodId).toBe(cheque.id);
      // Money in: a cheque only serves money out.
      const refund = await transferLinesToNewEntry({ lineIds: [back.id], accountId: ids.accountId, date: '2026-11-10', label: 'Avoir' });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: refund.id } })).methodId).toBeNull();
      const group = { accountId: ids.accountId, date: '2026-11-10', label: 'Achats', amount: -20 };
      const [a, b, c] = [await off('A', -10, cheque.id), await off('B', -10, cheque.id), await off('C', -10, ids.methodId)];
      const shared = await groupEntries({ ...group, entryIds: [a.id, b.id], copy: true });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: shared.id } })).methodId).toBe(cheque.id);
      const mixed = await groupEntries({ ...group, entryIds: [a.id, c.id], copy: true });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: mixed.id } })).methodId).toBeNull();
      const incoming = await groupEntries({ ...group, amount: 20, entryIds: [a.id, b.id], copy: true });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: incoming.id } })).methodId).toBeNull();
    });
  });
});
