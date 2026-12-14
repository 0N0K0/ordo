import { budgetActualChartConfig, chartConfigSchema, DEFAULT_WEEK, type ChartConfig } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { budgetChartData, GLOBAL_BUDGET, OUTSIDE_BUDGET } from '../src/features/dashboards/lib/budget-records';
import { mergeDatasets, datasetParts } from '../src/features/dashboards/lib/datasets';
import { movementDirection } from '../src/features/dashboards/lib/finance-records';
import { DIRECTION_PLURALS } from '../src/features/treasury/lib/direction';
import { describeChart, periodPartNames } from '../src/features/dashboards/lib/chart-data';
import type { TaskContext } from '../src/features/tasks/hooks/use-task-context';
import type { BudgetChartRow, TreasuryCategory, TreasuryMember } from '../src/features/treasury/api';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** Wednesday 9 December 2026. */
const TODAY = '2026-12-09';

/**
 * A category of the treasury, as its settings give it.
 * @param {string} id Id.
 * @param {string} label Label.
 * @returns {TreasuryCategory} Category.
 */
const category = (id: string, label: string): TreasuryCategory => ({
  id,
  archived: false,
  label,
  color: null,
  iconUrl: null,
  parentId: null,
  position: 0,
  forEvents: false,
  forTasks: false,
  forRoutines: false,
  forProjects: false,
  forLists: false,
  forTreasury: true,
  forShopping: false,
  treasuryEntryCount: 0,
  treasuryLineCount: 0,
  treasuryBudgetCount: 0,
  soleBudgetCount: 0,
});

/**
 * A row of the budget charts of December 2026, of the app user, everyday spending.
 * @param {BudgetChartRow['kind']} kind Kind.
 * @param {BudgetChartRow['direction']} direction Direction.
 * @param {string[]} categoryIds Categories (a budget).
 * @param {number} budget Signed budget.
 * @param {number} actual Signed actual.
 * @param {number} [forecast] Signed forecast. Optional. Default = 0.
 * @returns {BudgetChartRow} Row.
 */
const row = (kind: BudgetChartRow['kind'], direction: BudgetChartRow['direction'], categoryIds: string[], budget: number, actual: number, forecast = 0): BudgetChartRow => ({
  kind,
  month: '2026-12',
  memberId: 'me',
  relationId: null,
  contextId: null,
  categoryIds,
  direction,
  budget,
  actual,
  forecast,
});

const ROWS: BudgetChartRow[] = [
  row('BUDGET', 'OUT', ['food'], -300, -250, -100),
  row('BUDGET', 'IN', ['salary'], 2000, 2100),
  row('OUTSIDE', 'OUT', [], 0, -900),
  // Every budget and every movement once.
  row('TOTAL', 'OUT', [], -300, -1150, -100),
  row('TOTAL', 'IN', [], 2000, 2100),
  // A month out of the period.
  { ...row('TOTAL', 'OUT', [], -300, -50), month: '2025-12' },
];

/**
 * Data of a chart of the budgets over the rows of the test.
 * @param {object} config Configuration (on top of the default budgets chart).
 * @returns {ReturnType<typeof budgetChartData>} Data.
 */
const chart = (config: object) =>
  budgetChartData({
    rows: ROWS,
    categories: [category('food', 'Courses'), category('salary', 'Salaire')],
    members: [{ id: 'me', name: 'Moi', isMe: true } as TreasuryMember],
    relations: [],
    contexts: [],
    config: chartConfigSchema.parse({ source: 'budgets', type: 'bar', dimension: 'date', bucket: 'month', period: 'year:0', measure: 'budget', ...config }),
    today: TODAY,
    week: DEFAULT_WEEK,
  });

describe('budgets charts: amounts read naturally, « Hors budget » and « Global » apart', () => {
  it('by month: the totals only, net (money out negative), months of the period only', () => {
    const data = chart({ measure: 'gap' });
    expect(data.rows).toHaveLength(12);
    // (actual + forecast) − budget: (−1 250 + 300) + (2 100 − 2 000).
    expect(data.rows.at(-1)).toEqual({ x: expect.any(String), Écart: -850 });
    expect(data.taskCount).toBe(2);
  });

  it('by direction: money out positive like money in', () => {
    const data = chart({ dimension: 'direction', measure: 'actual' });
    expect(data.rows).toEqual([
      { x: DIRECTION_PLURALS.IN, Réel: 2100 },
      { x: DIRECTION_PLURALS.OUT, Réel: 1150 },
    ]);
  });

  it('by budget: each budget positive, then « Hors budget » and « Global » net', () => {
    const data = chart({ dimension: 'budget', measure: 'actual' });
    expect(data.rows).toEqual([
      { x: 'Courses', Réel: 250 },
      { x: 'Salaire', Réel: 2100 },
      { x: OUTSIDE_BUDGET, Réel: -900 },
      { x: GLOBAL_BUDGET, Réel: 950 },
    ]);
  });

  it('budgets of the same set for two people: two values, named by their beneficiary', () => {
    const lea = { ...row('BUDGET', 'OUT', ['food'], -100, -40), memberId: 'lea' };
    const data = budgetChartData({
      rows: [...ROWS, lea],
      categories: [category('food', 'Courses'), category('salary', 'Salaire')],
      members: [{ id: 'me', name: 'Moi', isMe: true } as TreasuryMember, { id: 'lea', name: 'Léa', isMe: false } as TreasuryMember],
      relations: [],
      contexts: [],
      config: chartConfigSchema.parse({ source: 'budgets', type: 'bar', dimension: 'budget', period: 'year:0', measure: 'budget' }),
      today: TODAY,
      week: DEFAULT_WEEK,
    });
    expect(data.rows.slice(0, 3)).toEqual([
      { x: 'Courses · Léa', Budget: 100 },
      { x: 'Courses · Moi', Budget: 300 },
      { x: 'Salaire', Budget: 2000 },
    ]);
  });

  it('a stored chain of piles is drawn on its root', () => {
    // Refused by the schema now, it may be stored from before: drawn on the root of the pile.
    const base = chartConfigSchema.parse({ source: 'budgets', type: 'bar', dimension: 'date', bucket: 'month', period: 'year:0', measure: 'budget' });
    const set = (id: string, stack: string | null) => ({ ...base, id, label: id, source: 'budgets' as const, measure: 'actual' as const, dateField: null, type: null, stack });
    const config: ChartConfig = { ...base, datasets: [set('a', null), set('b', 'a'), set('c', 'b')] };
    const parts = datasetParts(config);
    const data = mergeDatasets(
      parts.map((part) => ({ part, data: budgetChartData({ rows: ROWS, categories: [], members: [], relations: [], contexts: [], config: part.config, today: TODAY, week: DEFAULT_WEEK }) })),
      config,
    );
    expect(data.series.map((serie) => [serie.name, serie.stackId])).toEqual([
      ['Budget', undefined],
      ['a', 'a'],
      ['b', 'a'],
      ['c', 'a'],
    ]);
  });

  it('a 0 € movement counts in « Entrées » in the treasury charts', () => {
    expect(movementDirection(0)).toBe('IN');
    expect(movementDirection(-1)).toBe('OUT');
    expect(movementDirection(1)).toBe('IN');
  });

  it('areas split by budget are not stacked in a chart of several data sets', () => {
    const config = chartConfigSchema.parse({ ...budgetActualChartConfig(), type: 'area', series: 'budget', datasets: [{ id: 'd1', label: 'Réel', source: 'budgets', measure: 'actual', series: 'budget' }] });
    const parts = datasetParts(config);
    const data = mergeDatasets(
      parts.map((part) => ({ part, data: budgetChartData({ rows: ROWS, categories: [], members: [], relations: [], contexts: [], config: part.config, today: TODAY, week: DEFAULT_WEEK }) })),
      config,
    );
    expect(data.series.every((serie) => serie.stackId === undefined)).toBe(true);
  });

  it('a chart whose budgets part alone follows the period names it', () => {
    // Its words only: the budgets share no field with the tasks (such a chart is refused by its schema).
    const tasks = chartConfigSchema.parse({ source: 'tasks', type: 'bar', dimension: 'status', period: 'year:0', measure: 'count' });
    const config: ChartConfig = { ...tasks, datasets: [{ ...tasks, id: 'd1', label: 'Budgets', source: 'budgets', measure: 'budget', dateField: null, type: null, stack: null }] };
    expect(periodPartNames(config)).toEqual({ name: 'budgets', of: 'des budgets' });
    expect(describeChart(config, {} as TaskContext)).toContain('budgets : cette année');
  });

  it('share used: of the sums of each value, not a sum of shares', () => {
    const data = chart({ dimension: 'direction', measure: 'used' });
    // Out: (1 150 + 100) / 300; in: 2 100 / 2 000.
    expect(data.rows).toEqual([
      { x: DIRECTION_PLURALS.IN, 'Consommé (%)': 105 },
      { x: DIRECTION_PLURALS.OUT, 'Consommé (%)': 416.67 },
    ]);
  });

  it('« Budget et réel »: each direction, the forecast stacked on the actual, the gap matching the bars', () => {
    const config: ChartConfig = budgetActualChartConfig();
    const parts = datasetParts(config);
    const results = parts.map((part) => ({
      part,
      data: budgetChartData({ rows: ROWS, categories: [], members: [], relations: [], contexts: [], config: part.config, today: TODAY, week: DEFAULT_WEEK }),
    }));
    const data = mergeDatasets(results, config);
    expect(data.series.map((serie) => [serie.name, serie.type, serie.stackId])).toEqual([
      ['Budget · Entrées', 'bar', undefined],
      ['Budget · Sorties', 'bar', undefined],
      ['Réel · Entrées', 'bar', 'actualIn'],
      ['Prévu · Entrées', 'bar', 'actualIn'],
      ['Réel · Sorties', 'bar', 'actualOut'],
      ['Prévu · Sorties', 'bar', 'actualOut'],
      ['Écart · Entrées', 'line', undefined],
      ['Écart · Sorties', 'line', undefined],
    ]);
    // Écart = réel + prévu − budget, of each direction, money out positive.
    expect(data.rows.at(-1)).toEqual({
      x: expect.any(String),
      'Budget · Entrées': 2000,
      'Budget · Sorties': 300,
      'Réel · Entrées': 2100,
      'Prévu · Entrées': 0,
      'Réel · Sorties': 1150,
      'Prévu · Sorties': 100,
      'Écart · Entrées': 100,
      'Écart · Sorties': 950,
    });
  });
});
