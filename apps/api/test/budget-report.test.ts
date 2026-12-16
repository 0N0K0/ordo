import { sumOf } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { budgetReport } from '../src/services/treasury/treasury-budgets';
import { entryParts } from '../src/services/treasury/treasury';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/**
 * A budget of December 2026 (that month only) of the app user, everyday spending, for some categories.
 * @param {string} id Budget id.
 * @param {string[]} categories Its categories.
 * @param {number} amount Signed amount.
 * @returns {Record<string, unknown>} Budget row.
 */
const budget = (id: string, categories: string[], amount: number) => ({
  id,
  month: new Date('2026-12-01T00:00:00Z'),
  memberId: null,
  relationId: null,
  contextId: null,
  amount: decimal(amount),
  repeatEvery: null,
  repeatUntil: null,
  archivedAt: null,
  categories: categories.map((categoryId) => ({ categoryId })),
});

/**
 * An actual entry of December 2026, without lines, with some categories.
 * @param {string} id Entry id.
 * @param {string[]} categories Its categories.
 * @param {number} amount Signed amount.
 * @returns {Record<string, unknown>} Entry row.
 */
const entry = (id: string, categories: string[], amount: number) => ({
  id,
  status: 'ACTUAL',
  date: new Date('2026-12-05T00:00:00Z'),
  amount: decimal(amount),
  categories: categories.map((categoryId) => ({ categoryId })),
  contextId: null,
  recurrence: null,
  exceptions: [],
  realizations: [],
  lineRealizations: [],
  lines: [],
});

const ROWS: Record<string, Record<string, unknown>[]> = {
  treasuryBudget: [budget('both', ['A', 'B'], -200), budget('first', ['A'], -500)],
  treasuryEntry: [
    // The exact set of the budget A + B, given in another order: counts in it.
    entry('exact', ['B', 'A'], -60),
    // A superset of A + B: another set, out of budget under its own.
    entry('superset', ['C', 'A', 'B'], -100),
    // A, a subset of A + B: counts in the budget A only. A refund lowers what was spent: money in and out together, net.
    entry('refund', ['A'], 30),
    entry('subset', ['A'], -25),
    // B alone: no budget of that set.
    entry('alone', ['B'], -40),
    // A sub-category of A does not stand for A.
    entry('child', ['A1'], -15),
    entry('none', [], -10),
  ],
};

// The client of the services: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));

fake.client = countingClient(rowsAnswer(ROWS)).client;

describe('budget report: a budget counts the movements of its exact set of categories', () => {
  it('the exact set counts (any order), a superset or a subset is out of budget or in its own budget, a refund lowers the spending', async () => {
    // Today after the range: nothing expected of the invoices.
    const rows = await budgetReport('2026-12', '2026-12', 'me', '2027-01-15');
    const row = (budgeted: boolean, categories: string[]) => rows.find((item) => item.budgeted === budgeted && item.categoryIds.join() === categories.join());
    expect(row(true, ['A', 'B'])).toMatchObject({ budget: -20000, actual: -6000, forecast: 0 });
    expect(row(true, ['A'])).toMatchObject({ budget: -50000, actual: 500 });
    expect(row(false, ['A', 'B', 'C'])).toMatchObject({ budget: 0, actual: -10000 });
    expect(row(false, ['B'])).toMatchObject({ budget: 0, actual: -4000 });
    expect(row(false, ['A1'])).toMatchObject({ actual: -1500 });
    expect(row(false, [])).toMatchObject({ actual: -1000 });
    expect(rows).toHaveLength(6);
    // Budgets first; each part in one row only: the rows add up to the movements.
    expect(rows.slice(0, 2).every((item) => item.budgeted)).toBe(true);
    expect(sumOf(rows, (item) => item.actual)).toBe(-6000 - 10000 + 3000 - 2500 - 4000 - 1500 - 1000);
  });

  it('a whole entry counts in its own context; what the lines of a split one leave, everyday spending', async () => {
    const holidays = { ...budget('holidays', ['A'], -300), contextId: 'holidays' };
    const split = {
      ...entry('split', ['A'], -50),
      contextId: null,
      lines: [{ id: 'line', mode: 'AMOUNT', value: decimal(-20), memberId: null, relationId: null, loan: false, date: null, contextId: 'holidays', categories: [{ categoryId: 'A' }] }],
    };
    ROWS.treasuryBudget.push(holidays);
    const saved = ROWS.treasuryEntry;
    ROWS.treasuryEntry = [{ ...entry('away', ['A'], -40), contextId: 'holidays' }, split];
    try {
      const rows = await budgetReport('2026-12', '2026-12', 'me', '2027-01-15');
      // In the context: the whole entry and the line (-40 - 20); everyday: what the line leaves has no category.
      expect(rows.find((row) => row.budgeted && row.contextId === 'holidays')).toMatchObject({ actual: -6000 });
      expect(rows.find((row) => !row.budgeted && row.contextId === null && row.categoryIds.length === 0)).toMatchObject({ actual: -3000 });
    } finally {
      ROWS.treasuryBudget.pop();
      ROWS.treasuryEntry = saved;
    }
  });

  it('budgets of the same set of categories, given in another order, add up', async () => {
    ROWS.treasuryBudget.push(budget('again', ['B', 'A'], -50));
    try {
      const rows = await budgetReport('2026-12', '2026-12', 'me', '2027-01-15');
      expect(rows.filter((item) => item.budgeted && item.categoryIds.join() === 'A,B')).toEqual([expect.objectContaining({ budget: -25000, actual: -6000 })]);
    } finally {
      ROWS.treasuryBudget.pop();
    }
  });
});

describe('parts of an expected entry by context (projection, charts), as the budgets count it', () => {
  it('not split: its own context; split: each line in its own, what they leave in none', () => {
    expect(entryParts(-100, 'holidays', [])).toEqual([{ amount: -10000, contextId: 'holidays' }]);
    expect(
      entryParts(-100, null, [
        { mode: 'AMOUNT', value: -30, contextId: 'holidays' },
        { mode: 'PERCENT', value: 50, contextId: null },
      ]),
    ).toEqual([
      { amount: -3000, contextId: 'holidays' },
      { amount: -5000, contextId: null },
      { amount: -2000, contextId: null },
    ]);
  });
});
