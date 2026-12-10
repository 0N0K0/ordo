import { parseDay, sumOf } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { budgetChart, budgetReport } from '../src/services/treasury/treasury-budgets';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/**
 * A budget of the app user, everyday spending, every month from November 2026.
 * @param {string} id Budget id.
 * @param {string[]} categories Its categories.
 * @param {number} amount Signed amount.
 * @returns {Record<string, unknown>} Budget row.
 */
const budget = (id: string, categories: string[], amount: number) => ({
  id,
  month: new Date('2026-11-01T00:00:00Z'),
  memberId: null,
  relationId: null,
  contextId: null,
  amount: decimal(amount),
  repeatEvery: 1,
  repeatUntil: null,
  archivedAt: null,
  categories: categories.map((category) => ({ id: category })),
});

/**
 * An entry without lines, with some categories.
 * @param {string} id Entry id.
 * @param {'ACTUAL' | 'FORECAST'} status Actual or forecast.
 * @param {string} day Its day.
 * @param {string[]} categories Its categories.
 * @param {number} amount Signed amount.
 * @returns {Record<string, unknown>} Entry row.
 */
const entry = (id: string, status: 'ACTUAL' | 'FORECAST', day: string, categories: string[], amount: number) => ({
  id,
  status,
  date: parseDay(day),
  amount: decimal(amount),
  categories: categories.map((category) => ({ id: category })),
  contextId: null,
  recurrence: null,
  exceptions: [],
  realizations: [],
  lineRealizations: [],
  lines: [],
});

const ROWS: Record<string, Record<string, unknown>[]> = {
  treasuryBudget: [budget('food', ['A'], -300), budget('equipment', ['E'], -100), budget('salary', ['S'], 2000)],
  treasuryEntry: [
    entry('food', 'ACTUAL', '2026-12-03', ['A'], -120),
    entry('salary', 'ACTUAL', '2026-12-01', ['S'], 2100),
    // A refund in the spending budget A: lowers the spending, in the direction of its budget.
    entry('refund', 'ACTUAL', '2026-12-06', ['A'], 50),
    // Money in that no budget covers: out of budget, in its own direction.
    entry('gift', 'ACTUAL', '2026-12-07', ['G'], 30),
    // Another set than the budget E: out of budget, counted once in the totals.
    entry('laptop', 'ACTUAL', '2026-12-04', ['E', 'I'], -900),
    // Still expected this month: forecast; in a month gone by: no longer counted.
    entry('coming', 'FORECAST', '2026-12-20', ['A'], -50),
    entry('missed', 'FORECAST', '2026-11-20', ['A'], -70),
  ],
};

// The client of the services: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));

// Nothing expected of the invoices and credit notes.
vi.mock('../src/services/treasury/treasury', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/treasury/treasury')>()),
  treasuryProjection: async () => ({ items: [] }),
}));

fake.client = countingClient(rowsAnswer(ROWS)).client;

describe('budget charts: the report as rows of budgets, out of budget and totals', () => {
  it('a budget row has the direction of its budget; a month gone by has no forecast', async () => {
    const rows = await budgetChart('2026-11', '2026-12', 'me', '2026-12-10');
    const budgetRow = (month: string, category: string) => rows.find((row) => row.kind === 'BUDGET' && row.month === month && row.categoryIds.join() === category);
    expect(budgetRow('2026-12', 'A')).toMatchObject({ direction: 'OUT', budget: -30000, actual: -12000 + 5000, forecast: -5000 });
    expect(budgetRow('2026-11', 'A')).toMatchObject({ direction: 'OUT', budget: -30000, actual: 0, forecast: 0 });
    expect(budgetRow('2026-12', 'S')).toMatchObject({ direction: 'IN', budget: 200000, actual: 210000 });
  });

  it('the report too: a month gone by has its actual movements only, the current one its forecast as well', async () => {
    const rows = await budgetReport('2026-11', '2026-12', 'me', '2026-12-10');
    const food = (month: string) => rows.find((row) => row.budgeted && row.month === month && row.categoryIds.join() === 'A');
    expect(food('2026-11')).toMatchObject({ actual: 0, forecast: 0 });
    expect(food('2026-12')).toMatchObject({ forecast: -5000 });
  });

  it('out of budget by direction, totals counting every budget and every part once', async () => {
    const rows = await budgetChart('2026-11', '2026-12', 'me', '2026-12-10');
    const of = (kind: string, month: string, direction: string) => rows.filter((row) => row.kind === kind && row.month === month && row.direction === direction);
    expect(of('OUTSIDE', '2026-12', 'OUT')).toEqual([expect.objectContaining({ actual: -90000, budget: 0 })]);
    expect(of('OUTSIDE', '2026-12', 'IN')).toEqual([expect.objectContaining({ actual: 3000, budget: 0 })]);
    // The refund stays in « Sorties » (its budget's direction); the gift, out of budget, in « Entrées ».
    expect(of('TOTAL', '2026-12', 'OUT')).toEqual([expect.objectContaining({ budget: -40000, actual: -7000 - 90000, forecast: -5000 })]);
    expect(of('TOTAL', '2026-12', 'IN')).toEqual([expect.objectContaining({ budget: 200000, actual: 210000 + 3000, forecast: 0 })]);
    // The lines add up: a total of a direction is its budgets and what is out of budget in it.
    for (const direction of ['IN', 'OUT']) {
      const parts = [...of('BUDGET', '2026-12', direction), ...of('OUTSIDE', '2026-12', direction)];
      expect(of('TOTAL', '2026-12', direction)[0].actual).toBe(sumOf(parts, (row) => row.actual));
    }
    // November: budgets only, the forecast missed is not counted.
    expect(of('TOTAL', '2026-11', 'OUT')).toEqual([expect.objectContaining({ budget: -40000, actual: 0, forecast: 0 })]);
    expect(of('OUTSIDE', '2026-11', 'OUT')).toEqual([]);
    // Budgets, then out of budget, then totals.
    const kinds = rows.map((row) => row.kind);
    expect(kinds.indexOf('OUTSIDE')).toBeGreaterThan(kinds.lastIndexOf('BUDGET'));
    expect(kinds.indexOf('TOTAL')).toBeGreaterThan(kinds.lastIndexOf('OUTSIDE'));
  });

  it('a whole period starts at the first budget or movement', async () => {
    // The first budget (November 2026) comes before the first entry (December).
    expect(await budgetChart(null, '2026-12', 'me', '2026-12-10')).toEqual(await budgetChart('2026-11', '2026-12', 'me', '2026-12-10'));
  });
});
