import { describe, expect, it } from 'vitest';
import {
  budgetActualChartConfig,
  chartConfigSchema,
  chartReadsPeriod,
  chartSources,
  defaultChartConfig,
  parseChartConfig,
  periodOnlySources,
  SECTION_SOURCES,
  sectionChartIssue,
  treasuryOnlyPeriod,
} from '../../src/dashboards/dashboards';

/** Treasury chart with a tasks data set. */
const mixed = { source: 'treasury' as const, datasets: [{ source: 'tasks' as const }, { source: 'treasury' as const }] };

describe('chartSources: the source of a chart and those of its data sets', () => {
  it('gives each source once', () => {
    expect(chartSources(mixed)).toEqual(['treasury', 'tasks']);
    expect(chartSources({ source: 'documents', datasets: [] })).toEqual(['documents']);
  });
});

describe('sectionChartIssue: the sources a section of dashboards shows', () => {
  it('the general section takes every source', () => {
    expect(sectionChartIssue('GENERAL', mixed)).toBeNull();
    expect(sectionChartIssue('GENERAL', defaultChartConfig('documents'))).toBeNull();
  });

  it('the treasury section takes only treasury and budgets charts, their data sets included', () => {
    expect(sectionChartIssue('TREASURY', defaultChartConfig('treasury'))).toBeNull();
    expect(sectionChartIssue('TREASURY', defaultChartConfig('budgets'))).toBeNull();
    expect(sectionChartIssue('TREASURY', { source: 'treasury', datasets: [{ source: 'budgets' }] })).toBeNull();
    expect(sectionChartIssue('TREASURY', defaultChartConfig('tasks'))).toBe('Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie ou de budgets.');
    expect(sectionChartIssue('TREASURY', mixed)).toBe('Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie ou de budgets.');
  });

  it('the accounting section takes only invoicing charts', () => {
    expect(sectionChartIssue('ACCOUNTING', defaultChartConfig('documents'))).toBeNull();
    expect(sectionChartIssue('ACCOUNTING', defaultChartConfig('treasury'))).toBe('Un tableau de bord de la facturation ne montre que des graphiques de facturation.');
    expect(sectionChartIssue('ACCOUNTING', defaultChartConfig('budgets'))).toBe('Un tableau de bord de la facturation ne montre que des graphiques de facturation.');
  });
});

describe('parseChartConfig: a stored configuration', () => {
  it('is read with the defaults of the schema, or as the default tasks chart when it no longer validates', () => {
    expect(parseChartConfig(defaultChartConfig('treasury')).source).toBe('treasury');
    expect(parseChartConfig({ source: 'treasury', type: 'burndown' })).toEqual(defaultChartConfig());
  });

  it('of a treasury or accounting dashboard, as the default chart of the source of its section', () => {
    expect(parseChartConfig({ source: 'treasury', type: 'burndown' }, SECTION_SOURCES.TREASURY)).toEqual(defaultChartConfig('treasury'));
    expect(parseChartConfig({ type: 'nope' }, SECTION_SOURCES.ACCOUNTING)).toEqual(defaultChartConfig('documents'));
    expect(parseChartConfig({ type: 'nope' }, SECTION_SOURCES.GENERAL)).toEqual(defaultChartConfig('tasks'));
  });
});

describe('budgets charts: their axes, buckets and kinds', () => {
  /**
   * Messages of a configuration refused by the schema.
   * @param {object} config Configuration.
   * @returns {string[]} Messages (none: valid).
   */
  const issues = (config: object) => {
    const result = chartConfigSchema.safeParse(config);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('by month, quarter or year only, on a date axis; never a donut', () => {
    const budgets = defaultChartConfig('budgets');
    expect(issues(budgets)).toEqual([]);
    expect(issues({ ...budgets, bucket: 'week' })).toEqual(['Les budgets se regroupent par mois, trimestre ou année.']);
    expect(issues({ ...budgets, dimension: 'budget', bucket: 'week' })).toEqual([]);
    expect(issues({ ...budgets, type: 'donut', dimension: 'budget' })).toEqual(['Les budgets se comparent en barres, courbes ou aires.']);
    expect(issues({ ...budgets, dimension: 'category' })).toEqual(['Axe indisponible pour cette source.']);
    expect(issues({ ...budgets, measure: 'amount' })).toEqual(['Mesure indisponible pour cette source.']);
  });

  it('split by budget, bars never stack (« Global » holds the others)', () => {
    const message = 'Les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets.';
    expect(issues({ ...defaultChartConfig('budgets'), type: 'stackedBar', series: 'budget' })).toEqual([message]);
    expect(issues({ ...defaultChartConfig('budgets'), type: 'stackedBar', series: 'direction' })).toEqual([]);
    expect(issues({ ...defaultChartConfig('budgets'), type: 'stackedBar', datasets: [{ id: 'd1', label: 'Réel', source: 'budgets', measure: 'actual', series: 'budget' }] })).toEqual([message]);
    expect(issues({ ...defaultChartConfig('budgets'), type: 'area', series: 'budget' })).toEqual([]);
  });

  it('only the budgets part follows the period: named', () => {
    const tasks = { ...defaultChartConfig('tasks'), dimension: 'status' as const };
    expect(periodOnlySources({ ...tasks, datasets: [{ source: 'budgets' as const }] })).toEqual(['budgets']);
    expect(periodOnlySources({ ...tasks, datasets: [{ source: 'budgets' as const }, { source: 'treasury' as const }] })).toEqual(['treasury', 'budgets']);
    expect(periodOnlySources({ ...defaultChartConfig('budgets'), dimension: 'budget' })).toEqual([]);
  });

  it('a data set stacks on the main one or another data set, never on itself nor on an unknown one', () => {
    const budgets = defaultChartConfig('budgets');
    const dataset = (stack: string) => ({ id: 'd1', label: 'Prévu', source: 'budgets', measure: 'forecast', stack });
    expect(issues({ ...budgets, datasets: [dataset('main')] })).toEqual([]);
    expect(issues({ ...budgets, datasets: [dataset('d1')] })).toEqual(['« Prévu » : jeu à empiler introuvable.']);
    expect(issues({ ...budgets, datasets: [dataset('nope')] })).toEqual(['« Prévu » : jeu à empiler introuvable.']);
  });

  it('a pile has one root: no stack on a data set stacked already (no chain, no cycle)', () => {
    const budgets = defaultChartConfig('budgets');
    const set = (id: string, stack: string | null, fields: object = {}) => ({ id, label: id, source: 'budgets', measure: 'forecast', stack, ...fields });
    expect(issues({ ...budgets, datasets: [set('a', 'main'), set('b', 'a')] })).toEqual(['« b » : empilez sur un jeu qui n’est pas lui-même empilé.']);
    expect(issues({ ...budgets, datasets: [set('a', 'b'), set('b', 'a')] })).toEqual([
      '« a » : empilez sur un jeu qui n’est pas lui-même empilé.',
      '« b » : empilez sur un jeu qui n’est pas lui-même empilé.',
    ]);
    expect(issues({ ...budgets, datasets: [set('a', null), set('b', 'a'), set('c', 'a')] })).toEqual([]);
  });

  it('bars or areas on the same axis only, never split by budget', () => {
    const budgets = defaultChartConfig('budgets');
    const set = (id: string, stack: string | null, fields: object = {}) => ({ id, label: id, source: 'budgets', measure: 'forecast', stack, ...fields });
    expect(issues({ ...budgets, datasets: [set('a', 'main', { type: 'line' })] })).toEqual(['« a » : seules des barres ou des aires s’empilent.']);
    expect(issues({ ...budgets, type: 'line', datasets: [set('a', 'main', { type: 'bar' })] })).toEqual(['« a » : seules des barres ou des aires s’empilent.']);
    expect(issues({ ...budgets, datasets: [set('a', 'main', { measure: 'used' })] })).toEqual(['« a » : empilez sur un jeu du même axe (montants ou pourcentages).']);
    expect(issues({ ...budgets, series: 'budget', datasets: [set('a', 'main')] })).toEqual(['« a » : les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets.']);
    expect(issues({ ...budgets, datasets: [set('a', null), set('b', 'a', { series: 'budget' })] })).toEqual(['« b » : les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets.']);
  });

  it('a data set of the budgets on a date axis by week is refused', () => {
    const treasury = { ...defaultChartConfig('treasury'), bucket: 'week' };
    expect(issues({ ...treasury, datasets: [{ id: 'd1', label: 'Budgets', source: 'budgets', measure: 'budget' }] })).toEqual(['« Budgets » : les budgets se regroupent par mois, trimestre ou année.']);
  });

  it('read their period on any axis, as the treasury', () => {
    expect(chartReadsPeriod({ ...defaultChartConfig('budgets'), dimension: 'budget' })).toBe(true);
    const tasks = { ...defaultChartConfig('tasks'), dimension: 'status' as const, datasets: [{ source: 'budgets' as const }] };
    expect(treasuryOnlyPeriod(tasks)).toBe(true);
    expect(treasuryOnlyPeriod({ ...defaultChartConfig('budgets'), dimension: 'budget' })).toBe(false);
  });

  it('« Budget et réel »: by direction, budget and actual as bars, the forecast stacked on the actual, the gap as lines', () => {
    const config = budgetActualChartConfig();
    expect(issues(config)).toEqual([]);
    expect(config).toMatchObject({ source: 'budgets', measure: 'budget', series: 'direction', dimension: 'date', bucket: 'month', period: 'year:0' });
    expect(config.datasets.map((dataset) => [dataset.measure, dataset.treasury.direction, dataset.stack, dataset.series, dataset.type])).toEqual([
      ['actual', 'in', null, null, null],
      ['forecast', 'in', 'actualIn', null, null],
      ['actual', 'out', null, null, null],
      ['forecast', 'out', 'actualOut', null, null],
      ['gap', 'all', null, 'direction', 'line'],
    ]);
    expect(sectionChartIssue('TREASURY', config)).toBeNull();
  });
});
