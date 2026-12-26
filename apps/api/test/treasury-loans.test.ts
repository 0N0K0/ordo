import { DEFAULT_RECURRENCE, parseDay, ruleApart } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { relationLoans } from '../src/services/treasury/treasury-loans';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** « Tous les mois » on the 5th. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' as const });

/**
 * A realization of a part of an occurrence, as read with a forecast.
 * @param {string} day Day of the rule realized.
 * @param {'WHOLE' | 'LINE' | 'REST'} part Part realized.
 * @param {string | null} [lineId] Line of the forecast realized (part `LINE`). Optional. Default = none.
 * @returns {Record<string, unknown>} Realization.
 */
const realized = (day: string, part: 'WHOLE' | 'LINE' | 'REST', lineId: string | null = null) => ({
  realizedDate: parseDay(day),
  realizedPart: part,
  realizedLineId: lineId,
  realizedExpected: null,
  realizedWithRest: false,
});

/**
 * A line of a forecast.
 * @param {string} id Line id.
 * @param {number} value Signed amount.
 * @param {string | null} relationId Its relation.
 * @param {boolean} loan Marked as a loan.
 * @returns {Record<string, unknown>} Line.
 */
const forecastLine = (id: string, value: number, relationId: string | null, loan: boolean) => ({ id, label: id, mode: 'AMOUNT', value: decimal(value), loan, relationId });

/**
 * A forecast with lines.
 * @param {string} id Forecast id.
 * @param {string} date First day.
 * @param {number} amount Signed amount.
 * @param {object} [more] Its rule, realizations and lines. Optional.
 * @returns {Record<string, unknown>} Forecast row.
 */
const forecast = (id: string, date: string, amount: number, more: { recurrence?: unknown; realizations?: unknown[]; lineRealizations?: unknown[]; lines?: unknown[] } = {}) => ({
  id,
  label: id,
  date: parseDay(date),
  amount: decimal(amount),
  recurrence: more.recurrence ?? null,
  exceptions: [],
  realizations: more.realizations ?? [],
  lineRealizations: more.lineRealizations ?? [],
  lines: more.lines ?? [],
});

/**
 * A loan line of an actual entry.
 * @param {string} id Line id.
 * @param {number} value Signed amount.
 * @param {string} relationId Its relation.
 * @param {string} date Day of its entry.
 * @returns {Record<string, unknown>} Line row.
 */
const actualLine = (id: string, value: number, relationId: string, date: string) => ({
  id,
  label: null,
  mode: 'AMOUNT',
  value: decimal(value),
  date: null,
  relationId,
  entry: { id: `entry-${id}`, label: 'Virement', date: parseDay(date), amount: decimal(value) },
});

const ROWS: Record<string, Record<string, unknown>[]> = { treasuryEntryLine: [], treasuryEntry: [] };

// The client of the services: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));

fake.client = countingClient(rowsAnswer(ROWS)).client;

/**
 * Loans read with some rows, from 15 December 2026 until the end of February 2027.
 * @param {Record<string, unknown>[]} actual Actual loan lines.
 * @param {Record<string, unknown>[]} forecasts Forecasts.
 * @returns {ReturnType<typeof relationLoans>} Loans.
 */
const loansWith = (actual: Record<string, unknown>[], forecasts: Record<string, unknown>[]) => {
  ROWS.treasuryEntryLine = actual;
  ROWS.treasuryEntry = forecasts;
  return relationLoans('2026-12-15', '2027-02-28');
};

describe('loans: actual and forecast lines', () => {
  it('a simple forecast counts in the forecast balance, signs as the actual ones; three balances', async () => {
    const [mum] = await loansWith(
      // Lent 100 € (out), then 30 € repaid back (in).
      [actualLine('lent', -100, 'mum', '2026-11-02'), actualLine('back', 30, 'mum', '2026-12-01')],
      // 50 € more repaid back expected, a line not a loan left out.
      [forecast('repay', '2027-01-10', 60, { lines: [forecastLine('part', 50, 'mum', true), forecastLine('gift', 10, 'mum', false)] })],
    );
    expect(mum).toMatchObject({ relationId: 'mum', balance: 70, forecastBalance: -50, totalBalance: 20, out: 100, in: 80 });
    expect(mum.items.map(({ status, date, amount }) => ({ status, date, amount }))).toEqual([
      { status: 'ACTUAL', date: '2026-11-02', amount: -100 },
      { status: 'ACTUAL', date: '2026-12-01', amount: 30 },
      { status: 'FORECAST', date: '2027-01-10', amount: 50 },
    ]);
  });

  it('a repeated forecast: each occurrence expected until the end of the forecast, overdue ones included, the realized ones left out', async () => {
    const [son] = await loansWith(
      [],
      [
        forecast('allowance', '2026-11-05', -20, {
          recurrence: MONTHLY.recurrence,
          // November realized by an actual entry: it counts as actual only.
          realizations: [realized('2026-11-05', 'WHOLE')],
          lines: [forecastLine('loan', -20, 'son', true)],
        }),
      ],
    );
    // 5 December overdue (before today), then January and February; March is after the end.
    expect(son.items.map((item) => item.date)).toEqual(['2026-12-05', '2027-01-05', '2027-02-05']);
    expect(son).toMatchObject({ balance: 0, forecastBalance: 60, totalBalance: 60, out: 60, in: 0 });
  });

  it('a forecast realized in part: its loan lines not realized only', async () => {
    const [mum] = await loansWith(
      [],
      [
        forecast('split', '2027-01-10', -80, {
          lineRealizations: [realized('2027-01-10', 'LINE', 'done')],
          lines: [forecastLine('done', -50, 'mum', true), forecastLine('left', -30, 'mum', true)],
        }),
      ],
    );
    expect(mum.items).toEqual([expect.objectContaining({ lineId: 'left', status: 'FORECAST', amount: -30 })]);
    expect(mum).toMatchObject({ forecastBalance: 30, totalBalance: 30 });
  });

  it('relations by their total balance, largest first', async () => {
    const loans = await loansWith(
      [actualLine('small', -10, 'a', '2026-12-01'), actualLine('big', -40, 'b', '2026-12-01')],
      [forecast('more', '2027-01-10', -50, { lines: [forecastLine('more', -50, 'a', true)] })],
    );
    expect(loans.map((item) => [item.relationId, item.totalBalance])).toEqual([
      ['a', 60],
      ['b', 40],
    ]);
  });
});
