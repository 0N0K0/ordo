import { DEFAULT_RECURRENCE, formatOptionalDay, parseDay, ruleApart } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, realizeForecast, treasuryProjection, updateEntry } from '../src/services/treasury/treasury';
import { budgetReport } from '../src/services/treasury/treasury-budgets';
import { importStatement } from '../src/services/treasury/treasury-import';
import { createCategory } from '../src/services/categories/categories';
import { fromDecimal } from '../src/services/core/decimal';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A split forecast realized part by part (`docs/business-rules/finances/treasury.md`, « Réaliser une prévision »):
// « Loyer + charges », −900 € a month = Loyer −800 € + Charges −100 €.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/** Every month, from the first day of the forecast: its rhythm alone, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence;

/**
 * An account, the categories « Loyer » and « Charges », a card withdrawal, and the forecast (repeated or simple).
 * @param {boolean} repeated The forecast repeats every month.
 * @param {string} [tag] Added to the labels of the account and the categories, to set up several in one workspace. Optional. Default = none.
 * @returns {Promise<object>} Ids.
 */
async function rent(repeated: boolean, tag = '') {
  const accountId = (await createAccount({ label: `Compte courant${tag}`, openingBalance: 0, openingDate: '2026-10-01' })).id;
  const rentCategory = (await createCategory({ label: `Loyer${tag}`, parentId: null, forTreasury: true })).id;
  const charges = (await createCategory({ label: `Charges${tag}`, parentId: null, forTreasury: true })).id;
  const card = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-30', label: 'Prélèvement carte', amount: -1000, categoryIds: [], methodId: null });
  const forecast = await createEntry({
    ...EMPTY_ENTRY,
    accountId,
    status: 'FORECAST',
    date: '2026-11-05',
    label: 'Loyer + charges',
    amount: -900,
    categoryIds: [],
    methodId: null,
    recurrence: repeated ? MONTHLY : null,
    lines: [
      { label: 'Loyer', mode: 'AMOUNT', value: -800, memberId: null, categoryIds: [rentCategory], contextId: null },
      { label: 'Charges', mode: 'PERCENT', value: 10, memberId: null, categoryIds: [charges], contextId: null },
    ],
  });
  const [rentLine, chargesLine] = await prisma.treasuryEntryLine.findMany({ where: { entryId: forecast.id }, orderBy: BY_POSITION_ONLY, select: { id: true } });
  return { accountId, rentCategory, charges, card, forecast, rentLine: rentLine.id, chargesLine: chargesLine.id };
}

/**
 * Amount (cents) of the forecast still expected on 5 November 2026, none when realized.
 * @param {string} forecastId Forecast.
 * @returns {Promise<number | undefined>} Cents.
 */
const expectedOn = async (forecastId: string) => (await treasuryProjection('2026-11-02', '2026-11-01', '2026-11-30')).items.find((item) => item.entryId === forecastId)?.amount;

describe('réaliser une prévision décomposée part par part', () => {
  it('a part realized: the rest still expected (amount, budget categories); every part: realized; its line removed: expected again', async () => {
    await runInWorkspace(workspace, async () => {
      const { card, forecast, rentLine, charges, rentCategory } = await rent(true);
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -800 }, card.id, { lineIds: [rentLine], rest: false });
      expect(await expectedOn(forecast.id)).toBe(-10000);
      const report = await budgetReport('2026-11', '2026-11', null, '2026-11-02');
      const forecastOf = (category: string) => report.find((row) => row.categoryIds.includes(category))?.forecast ?? 0;
      expect([forecastOf(rentCategory), forecastOf(charges)]).toEqual([0, -9000]);
      const cardLine = await prisma.treasuryEntryLine.findFirstOrThrow({ where: { entryId: card.id }, select: { id: true, realizedPart: true, realizedLineId: true } });
      expect(cardLine).toMatchObject({ realizedPart: 'LINE', realizedLineId: rentLine });
      // The rest (Charges, and the −10 € left), as a new entry: nothing expected any more.
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-10', amount: -100 });
      expect(await expectedOn(forecast.id)).toBeUndefined();
      await prisma.treasuryEntryLine.delete({ where: { id: cardLine.id } });
      expect(await expectedOn(forecast.id)).toBe(-80000);
    });
  });

  it('a simple forecast realized in part keeps the rest: its line removed, its amount reduced, its percentages made amounts', async () => {
    await runInWorkspace(workspace, async () => {
      const { forecast, rentLine } = await rent(false);
      const actual = await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -800 }, null, { lineIds: [rentLine], rest: false });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: actual.id } })).label).toBe('Loyer');
      const left = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: forecast.id }, select: { amount: true, lines: { select: { label: true, mode: true, value: true } } } });
      expect([fromDecimal(left.amount), left.lines.map((line) => [line.label, line.mode, fromDecimal(line.value)])]).toEqual([-100, [['Charges', 'AMOUNT', -90]]]);
    });
  });

  it('the import of a statement realizes every part still expected at once', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId, card, forecast, rentLine } = await rent(true);
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -800 }, card.id, { lineIds: [rentLine], rest: false });
      await importStatement({ accountId, mapping: null, rows: [{ date: '2026-11-06', label: 'CHARGES', amount: -100, forecastId: forecast.id, occurrence: '2026-11-05' }] });
      expect(await expectedOn(forecast.id)).toBeUndefined();
    });
  });

  it('a line of the forecast deleted since its part was realized: its amount is not expected again', async () => {
    await runInWorkspace(workspace, async () => {
      const { card, forecast, rentLine, chargesLine } = await rent(true);
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -800 }, card.id, { lineIds: [rentLine], rest: false });
      const charges = await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: chargesLine }, select: { label: true, categories: { select: { categoryId: true } } } });
      await updateEntry(forecast.id, {
        lines: [{ id: chargesLine, label: charges.label, mode: 'PERCENT', value: 10, memberId: null, categoryIds: charges.categories.map((item) => item.categoryId), contextId: null }],
      });
      expect(await expectedOn(forecast.id)).toBe(-10000);
    });
  });

  it('every part realized into a split: a line each, carrying its part; one removed, that part only is expected again', async () => {
    await runInWorkspace(workspace, async () => {
      const { card, forecast } = await rent(true);
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -900 }, card.id);
      const lines = await prisma.treasuryEntryLine.findMany({ where: { entryId: card.id }, orderBy: BY_POSITION_ONLY, select: { id: true, realizedPart: true } });
      expect(lines.map((line) => line.realizedPart)).toEqual(['LINE', 'LINE', 'REST']);
      expect(await expectedOn(forecast.id)).toBeUndefined();
      await prisma.treasuryEntryLine.delete({ where: { id: lines[0].id } });
      expect(await expectedOn(forecast.id)).toBe(-80000);
    });
  });

  it('a line of the forecast of its own day: the line realizing it takes the day realized, not that one', async () => {
    await runInWorkspace(workspace, async () => {
      const { card, forecast, rentLine } = await rent(true);
      await prisma.treasuryEntryLine.update({ where: { id: rentLine }, data: { date: parseDay('2027-01-15') } });
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-04', amount: -800 }, card.id, { lineIds: [rentLine], rest: false });
      const [line] = await prisma.treasuryEntryLine.findMany({ where: { entryId: card.id }, select: { date: true } });
      expect(formatOptionalDay(line.date)).toBe('2026-11-04');
    });
  });

  it('a simple forecast whose lines are linked to each other: realized (into an entry, a split, by an import), the link joins the new lines', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId, card, forecast, rentLine, chargesLine } = await rent(false);
      await prisma.treasuryEntryLine.update({ where: { id: rentLine }, data: { links: { create: { toId: chargesLine } } } });
      /**
       * Lines of an entry linked to another line of it.
       * @param {string} entryId Entry.
       * @returns {Promise<number>} Count.
       */
      const linkedOf = async (entryId: string) => prisma.treasuryEntryLine.count({ where: { entryId, links: { some: { to: { entryId } } } } });
      const actual = await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -900 });
      expect(await linkedOf(actual.id)).toBe(1);
      const again = await rent(false, ' 2');
      await prisma.treasuryEntryLine.update({ where: { id: again.rentLine }, data: { links: { create: { toId: again.chargesLine } } } });
      await realizeForecast(again.forecast.id, '2026-11-05', { date: '2026-11-05', amount: -900 }, card.id);
      expect(await linkedOf(card.id)).toBe(1);
      const third = await rent(false, ' 3');
      await prisma.treasuryEntryLine.update({ where: { id: third.rentLine }, data: { links: { create: { toId: third.chargesLine } } } });
      await importStatement({ accountId, mapping: null, rows: [{ date: '2026-11-06', label: 'LOYER', amount: -900, forecastId: third.forecast.id, occurrence: '2026-11-05' }] });
      expect(await prisma.treasuryEntry.count({ where: { id: third.forecast.id } })).toBe(0);
    });
  });

  it('a simple forecast whose parts left sum to nothing is deleted, not left at 0 €', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const forecast = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-11-05',
        label: 'Avance',
        amount: -100,
        categoryIds: [],
        methodId: null,
        lines: [
          { label: 'Achat', mode: 'AMOUNT', value: -100, memberId: null, categoryIds: [], contextId: null },
          { label: 'Remboursé', mode: 'AMOUNT', value: 50, memberId: null, categoryIds: [], contextId: null },
          { label: 'Avancé', mode: 'AMOUNT', value: -50, memberId: null, categoryIds: [], contextId: null },
        ],
      });
      const [purchase] = await prisma.treasuryEntryLine.findMany({ where: { entryId: forecast.id }, orderBy: BY_POSITION_ONLY, select: { id: true } });
      await realizeForecast(forecast.id, '2026-11-05', { date: '2026-11-05', amount: -100 }, null, { lineIds: [purchase.id], rest: false });
      expect(await prisma.treasuryEntry.count({ where: { id: forecast.id } })).toBe(0);
    });
  });

  it('another amount than expected: amounts kept, the difference not split (new entry), or a line of its own (into an entry); with what the lines leave realized, to it', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      /**
       * A simple forecast of −900 € split by amounts.
       * @param {{ label: string, value: number }[]} lines Its lines.
       * @returns {Promise<{ id: string }>} Forecast.
       */
      const planned = (lines: { label: string; value: number }[]) =>
        createEntry({
          ...EMPTY_ENTRY,
          accountId,
          status: 'FORECAST',
          date: '2026-11-05',
          label: 'Loyer + charges',
          amount: -900,
          categoryIds: [],
          methodId: null,
          lines: lines.map((line) => ({ ...line, mode: 'AMOUNT' as const, memberId: null, categoryIds: [], contextId: null })),
        });
      const values = async (entryId: string) =>
        (await prisma.treasuryEntryLine.findMany({ where: { entryId }, orderBy: BY_POSITION_ONLY, select: { label: true, value: true } })).map((line) => [line.label, fromDecimal(line.value)]);
      const both = await planned([
        { label: 'Loyer', value: -800 },
        { label: 'Charges', value: -100 },
      ]);
      const paid = await realizeForecast(both.id, '2026-11-05', { date: '2026-11-05', amount: -950 });
      expect([fromDecimal(paid.amount), await values(paid.id)]).toEqual([
        -950,
        [
          ['Loyer', -800],
          ['Charges', -100],
        ],
      ]);
      const withRest = await planned([{ label: 'Loyer', value: -800 }]);
      const paidRest = await realizeForecast(withRest.id, '2026-11-05', { date: '2026-11-05', amount: -950 });
      expect(await values(paidRest.id)).toEqual([
        ['Loyer', -800],
        ['Loyer + charges', -150],
      ]);
      const card = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-30', label: 'Prélèvement carte', amount: -1000, categoryIds: [], methodId: null });
      const intoCard = await planned([
        { label: 'Loyer', value: -800 },
        { label: 'Charges', value: -100 },
      ]);
      await realizeForecast(intoCard.id, '2026-11-05', { date: '2026-11-05', amount: -950 }, card.id);
      expect((await values(card.id)).map(([label, value]) => [label, value])).toEqual([
        ['Loyer', -800],
        ['Charges', -100],
        ['Loyer + charges', -50],
      ]);
      const realizedGap = await prisma.treasuryEntryLine.findFirstOrThrow({ where: { entryId: card.id, label: 'Loyer + charges' }, select: { realizedForecastId: true, categories: { select: { categoryId: true } } } });
      expect(realizedGap).toEqual({ realizedForecastId: null, categories: [] });
    });
  });

  it('what the lines leave realized with nothing left for it: settled, by the last line realized; that line deleted, expected again', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      /**
       * A forecast of −900 € with one line, Loyer −800 €: −100 € left.
       * @param {boolean} repeated Every month.
       * @returns {Promise<{ id: string }>} Forecast.
       */
      const planned = (repeated: boolean) =>
        createEntry({
          ...EMPTY_ENTRY,
          accountId,
          status: 'FORECAST',
          date: '2026-11-05',
          label: 'Loyer + charges',
          amount: -900,
          categoryIds: [],
          methodId: null,
          recurrence: repeated ? MONTHLY : null,
          lines: [{ label: 'Loyer', mode: 'AMOUNT', value: -800, memberId: null, categoryIds: [], contextId: null }],
        });
      const monthly = await planned(true);
      const paid = await realizeForecast(monthly.id, '2026-11-05', { date: '2026-11-05', amount: -800 });
      expect(await expectedOn(monthly.id)).toBeUndefined();
      const carrier = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: paid.id }, select: { realizedPart: true, realizedWithRest: true, lines: { select: { id: true } } } });
      expect(carrier).toEqual({ realizedPart: 'LINE', realizedWithRest: true, lines: [] });
      await prisma.treasuryEntry.delete({ where: { id: paid.id } });
      expect(await expectedOn(monthly.id)).toBe(-90000);
      // By an import, all parts still expected at once.
      await importStatement({ accountId, mapping: null, rows: [{ date: '2026-11-06', label: 'LOYER', amount: -800, forecastId: monthly.id, occurrence: '2026-11-05' }] });
      expect(await expectedOn(monthly.id)).toBeUndefined();
      // A simple one: deleted, all its parts realized.
      const once = await planned(false);
      await realizeForecast(once.id, '2026-11-05', { date: '2026-11-05', amount: -800 });
      expect(await prisma.treasuryEntry.count({ where: { id: once.id } })).toBe(0);
    });
  });
});

