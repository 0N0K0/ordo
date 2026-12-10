import { chartConfigSchema, DEFAULT_WEEK, shiftChartPeriod } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { aggregate, none, periodLabel, periodRange, type ChartRecord } from '../src/features/dashboards/lib/aggregate';
import { datasetParts } from '../src/features/dashboards/lib/datasets';
import { chartValues, describeChart } from '../src/features/dashboards/lib/chart-data';
import type { TaskContext } from '../src/features/tasks/hooks/use-task-context';

// A chart moved from its card shows another period, its saved one unchanged (`docs/business-rules/resources/dashboards.md`).

/** Wednesday 9 December 2026. */
const TODAY = '2026-12-09';

/**
 * A task created on a day, counted once.
 * @param {string} day Day of creation.
 * @returns {ChartRecord} Record.
 */
const createdOn = (day: string): ChartRecord => ({ day: () => day, keys: () => none('—'), value: () => 1 });

describe('période affichée d’un graphique déplacé', () => {
  it('counts only the days of the period moved to', () => {
    const saved = chartConfigSchema.parse({ source: 'tasks', type: 'bar', measure: 'count', dimension: 'createdAt', bucket: 'month', period: 'past:91' });
    const shown = { ...saved, period: shiftChartPeriod(saved.period, -1, TODAY) };
    expect(periodRange(shown.period, TODAY, DEFAULT_WEEK)).toEqual(['2026-06-11', '2026-09-10']);
    const records = ['2026-06-10', '2026-06-11', '2026-09-09', '2026-09-10'].map(createdOn);
    expect(aggregate(records, shown, TODAY, DEFAULT_WEEK).taskCount).toBe(2);
    expect(aggregate(records, saved, TODAY, DEFAULT_WEEK).taskCount).toBe(1);
  });

  it('names the period moved to, in the subtitle too', () => {
    expect(periodLabel('range:2026-06-11:2026-09-10')).toBe('Du 11 juin au 9 sept. 2026');
    expect(periodLabel(shiftChartPeriod('month:0', -1, TODAY))).toBe('Novembre 2026');
    const config = chartConfigSchema.parse({ source: 'treasury', type: 'bar', measure: 'amount', dimension: 'date', bucket: 'month', period: 'quarter:2026-07-01' });
    expect(describeChart(config, {} as TaskContext)).toContain('par mois, t3 2026');
  });

  it('a treasury chart without a date axis names its period; a task chart counts everything', () => {
    const donut = chartConfigSchema.parse({ source: 'treasury', type: 'donut', measure: 'expense', dimension: 'category', period: 'year:2025-01-01' });
    expect(describeChart(donut, {} as TaskContext)).toContain(' · 2025');
    const byStatus = chartConfigSchema.parse({ source: 'tasks', type: 'bar', measure: 'count', dimension: 'status', period: 'past:91' });
    expect(describeChart(byStatus, {} as TaskContext)).not.toContain('3 derniers mois');
  });

  it('a chart of tasks with a treasury data set, not on a date axis, names the period of the treasury alone', () => {
    const mixed = chartConfigSchema.parse({
      source: 'tasks',
      type: 'bar',
      measure: 'count',
      dimension: 'project',
      period: 'past:91',
      datasets: [{ id: 'spent', label: 'Achats', source: 'treasury', measure: 'expense' }],
    });
    expect(describeChart(mixed, {} as TaskContext)).toContain('Tâches · Nombre · par projet · trésorerie : 3 derniers mois');
  });

  it('the other data sets of the chart follow the period shown', () => {
    const config = chartConfigSchema.parse({
      source: 'tasks',
      type: 'bar',
      measure: 'count',
      dimension: 'createdAt',
      period: 'past:91',
      datasets: [{ id: 'closed', label: 'Fermées', source: 'tasks', measure: 'count', dateField: 'closedAt' }],
    });
    const shown = { ...config, period: shiftChartPeriod(config.period, -1, TODAY) };
    expect(datasetParts(shown).map((part) => part.config.period)).toEqual([shown.period, shown.period]);
  });
});

describe('chartValues: the editor shows the period the card shows', () => {
  it('keeps a rolling period of a treasury or invoicing chart, never turned into the current year', () => {
    const treasury = { label: 'Achats', wide: false, config: { source: 'treasury', type: 'donut', measure: 'expense', dimension: 'category', period: 'past:91' } };
    expect(chartValues(treasury, 'TREASURY').config.period).toBe('past:91');
    const documents = { label: 'CA', wide: true, config: { source: 'documents', type: 'bar', measure: 'totalNet', dimension: 'issueDate', bucket: 'month' } };
    // The default period of the schema, as the card reads it.
    expect(chartValues(documents, 'ACCOUNTING').config.period).toBe('past:91');
  });

  it('keeps a calendar period and the title and width', () => {
    const values = chartValues({ label: 'Mensuel', wide: true, config: { source: 'treasury', type: 'bar', measure: 'amount', dimension: 'date', period: 'quarter:-1' } }, 'TREASURY');
    expect(values).toMatchObject({ label: 'Mensuel', wide: true, config: { period: 'quarter:-1' } });
  });
});
