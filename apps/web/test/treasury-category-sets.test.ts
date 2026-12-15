import { chartConfigSchema, DEFAULT_WEEK, sumOf } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { categoryDetailKeys, treasuryChartData } from '../src/features/dashboards/lib/finance-records';
import { budgetName, categorySetItems } from '../src/features/treasury/lib/categories';
import { DIRECTION_PLURALS } from '../src/features/treasury/lib/direction';
import type { ProjectionItem, TreasuryCategory, TreasuryContext, TreasuryEntry, TreasuryProjection } from '../src/features/treasury/api';
import type { TaskContext } from '../src/features/tasks/hooks/use-task-context';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/**
 * A category of the treasury, as its settings give it.
 * @param {string} id Id.
 * @param {string} label Label.
 * @param {string | null} [parentId] Parent. Optional. Default = top level.
 * @returns {TreasuryCategory} Category.
 */
const category = (id: string, label: string, parentId: string | null = null): TreasuryCategory => ({
  id,
  archived: false,
  label,
  color: null,
  iconUrl: null,
  parentId,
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
});

const CATEGORIES = [category('equipment', 'Équipement'), category('home', 'Maison'), category('computing', 'Informatique'), category('screens', 'Écrans', 'computing')];
const PATHS = new Map([
  ['equipment', 'Équipement'],
  ['home', 'Maison'],
  ['computing', 'Informatique'],
  ['screens', 'Informatique › Écrans'],
]);

/**
 * An actual entry of 1 December 2026, without lines, with some categories.
 * @param {string} id Id.
 * @param {number} amount Signed amount.
 * @param {string[]} categoryIds Its categories.
 * @returns {TreasuryEntry} Entry.
 */
const entry = (id: string, amount: number, categoryIds: string[]) =>
  ({
    id,
    archived: false,
    accountId: 'account',
    status: 'ACTUAL',
    date: '2026-12-01',
    amount,
    categoryIds,
    projectId: null,
    lines: [],
    linkedEntries: [],
    linkedByLines: [],
  }) as unknown as TreasuryEntry;

const ENTRIES = [entry('a', -100, ['equipment', 'home', 'computing']), entry('b', -40, ['computing', 'equipment']), entry('c', -25, ['equipment']), entry('d', -10, ['home']), entry('e', 30, ['equipment'])];

/**
 * Slices of a donut of the movements of December 2026 by a field.
 * @param {object} config Configuration given.
 * @returns {{ name: string, value: number }[]} Slices.
 */
const slices = (config: object) =>
  treasuryChartData({
    entries: ENTRIES,
    categories: CATEGORIES,
    members: [],
    relations: [],
    contexts: [],
    projection: null,
    accounts: [],
    config: chartConfigSchema.parse({ source: 'treasury', type: 'donut', measure: 'amount', period: 'month:2026-12-01', ...config }),
    context: {} as TaskContext,
    projects: null,
    today: '2026-12-07',
    week: DEFAULT_WEEK,
  }).slices.map(({ name, value }) => ({ name, value }));

describe('categories of the treasury as sets', () => {
  it('names a budget by the sorted paths of its categories, « Budget » without any known', () => {
    expect(budgetName(PATHS, ['screens', 'equipment', 'screens'])).toBe('Équipement + Informatique › Écrans');
    expect(budgetName(PATHS, ['unknown'])).toBe('Budget');
    expect(budgetName(PATHS, [])).toBe('Budget');
  });

  it('lists a set by full path, each once, sorted', () => {
    expect(categorySetItems(PATHS, ['screens', 'equipment', 'screens', 'unknown'])).toEqual([
      { id: 'equipment', label: 'Équipement' },
      { id: 'screens', label: 'Informatique › Écrans' },
    ]);
  });

  it('details a category: one value per combination of the other ones, « seul » without any', () => {
    expect(categoryDetailKeys(['equipment', 'home', 'computing'], 'equipment', PATHS)[0].label).toBe('Informatique + Maison');
    expect(categoryDetailKeys(['computing', 'home', 'equipment'], 'equipment', PATHS)[0].key).toBe(categoryDetailKeys(['home', 'computing', 'equipment'], 'equipment', PATHS)[0].key);
    expect(categoryDetailKeys(['equipment'], 'equipment', PATHS)[0].label).toBe('Équipement seul');
  });

  it('a category counts every movement having it in full, signed', () => {
    expect(slices({ dimension: 'category' })).toEqual(
      expect.arrayContaining([
        { name: 'Équipement', value: -135 },
        { name: 'Maison', value: -110 },
        { name: 'Informatique', value: -140 },
      ]),
    );
  });

  it('the detail of a category adds up to its total, the movements without it left out', () => {
    const detail = slices({ dimension: 'categoryDetail', treasury: { detailCategoryId: 'equipment' } });
    expect(detail).toEqual(
      expect.arrayContaining([
        { name: 'Informatique + Maison', value: -100 },
        { name: 'Informatique', value: -40 },
        { name: 'Équipement seul', value: 5 },
      ]),
    );
    expect(sumOf(detail, (slice) => slice.value)).toBe(-135);
  });

  it('a filter keeps the movements having a category chosen or one of its sub-categories', () => {
    const filtered = treasuryChartData({
      entries: [entry('f', -60, ['screens']), entry('g', -5, ['home'])],
      categories: CATEGORIES,
      members: [],
      relations: [],
      contexts: [],
      projection: null,
      accounts: [],
      config: chartConfigSchema.parse({ source: 'treasury', type: 'donut', dimension: 'category', measure: 'amount', period: 'month:2026-12-01', treasury: { categories: ['computing'] } }),
      context: {} as TaskContext,
      projects: null,
      today: '2026-12-07',
      week: DEFAULT_WEEK,
    });
    expect(filtered.slices.map((slice) => slice.name)).toEqual(['Informatique › Écrans']);
  });

  it('a whole entry counts in its own context; without one, in « Quotidien »', () => {
    const holidays = { id: 'holidays', label: 'Vacances', color: 'blue', position: 0 } as TreasuryContext;
    const data = treasuryChartData({
      entries: [{ ...entry('h', -80, []), contextId: 'holidays' } as TreasuryEntry, entry('q', -20, [])],
      categories: CATEGORIES,
      members: [],
      relations: [],
      contexts: [holidays],
      projection: null,
      accounts: [],
      config: chartConfigSchema.parse({ source: 'treasury', type: 'donut', dimension: 'context', measure: 'amount', period: 'month:2026-12-01' }),
      context: {} as TaskContext,
      projects: null,
      today: '2026-12-07',
      week: DEFAULT_WEEK,
    });
    expect(data.slices.map(({ name, value }) => ({ name, value }))).toEqual(
      expect.arrayContaining([
        { name: 'Vacances', value: -80 },
        { name: 'Quotidien', value: -20 },
      ]),
    );
  });

  it('an expected movement counts by context as the budgets do: a forecast in its own, a split one by its lines', () => {
    const item = (parts: { amount: number; contextId: string | null }[]) => ({ date: '2026-12-10', kind: 'FORECAST', accountId: null, amount: -100, parts }) as unknown as ProjectionItem;
    const data = treasuryChartData({
      entries: [],
      categories: CATEGORIES,
      members: [],
      relations: [],
      contexts: [{ id: 'holidays', label: 'Vacances', color: 'blue', position: 0 } as TreasuryContext],
      projection: { items: [item([{ amount: -100, contextId: 'holidays' }]), item([{ amount: -30, contextId: 'holidays' }, { amount: -70, contextId: null }])], series: [], balance: 0 } as unknown as TreasuryProjection,
      accounts: [],
      config: chartConfigSchema.parse({ source: 'treasury', type: 'donut', dimension: 'context', measure: 'amount', period: 'month:2026-12-01', treasury: { includeForecast: true } }),
      context: {} as TaskContext,
      projects: null,
      today: '2026-12-07',
      week: DEFAULT_WEEK,
    });
    expect(data.slices.map(({ name, value }) => ({ name, value }))).toEqual(
      expect.arrayContaining([
        { name: 'Vacances', value: -130 },
        { name: 'Quotidien', value: -70 },
      ]),
    );
  });

  it('detailing a category needs one', () => {
    expect(chartConfigSchema.safeParse({ source: 'treasury', type: 'donut', dimension: 'categoryDetail', measure: 'amount' }).success).toBe(false);
  });
});

describe('linked movements in the treasury charts', () => {
  // −50 € and +50 € linked; a split entry of −20 € whose only line is of 0 €.
  const linked = [
    { ...entry('out', -50, []), linkedEntries: [{ id: 'in' }] },
    { ...entry('in', 50, []), linkedEntries: [{ id: 'out' }] },
    {
      ...entry('split', -20, []),
      lines: [{ id: 'nil', mode: 'AMOUNT', value: 0, date: null, categoryIds: [], linkedLines: [], linkedEntries: [] }],
    },
  ] as unknown as TreasuryEntry[];

  /**
   * Slices of a donut of December 2026 by direction.
   * @param {'amount' | 'count'} measure Measure.
   * @returns {{ name: string, value: number }[]} Slices.
   */
  const byDirection = (measure: 'amount' | 'count') =>
    treasuryChartData({
      entries: linked,
      categories: CATEGORIES,
      members: [],
      relations: [],
      contexts: [],
      projection: null,
      accounts: [],
      config: chartConfigSchema.parse({ source: 'treasury', type: 'donut', measure, dimension: 'direction', period: 'month:2026-12-01' }),
      context: {} as TaskContext,
      projects: null,
      today: '2026-12-07',
      week: DEFAULT_WEEK,
    }).slices.map(({ name, value }) => ({ name, value }));

  it('amounts: linked money in and out offset each other, a movement fully offset left out', () => {
    expect(byDirection('amount')).toEqual([{ name: DIRECTION_PLURALS.OUT, value: -20 }]);
  });

  it('number: nothing offset, every movement counts but a part of 0 €', () => {
    expect(byDirection('count')).toEqual(
      expect.arrayContaining([
        { name: DIRECTION_PLURALS.IN, value: 1 },
        { name: DIRECTION_PLURALS.OUT, value: 2 },
      ]),
    );
    expect(byDirection('count')).toHaveLength(2);
  });
});
