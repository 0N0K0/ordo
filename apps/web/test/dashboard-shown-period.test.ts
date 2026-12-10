import { chartConfigSchema, DEFAULT_WEEK, shiftChartPeriod } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { aggregate, none, periodLabel, periodRange, type ChartRecord } from '../src/features/dashboards/lib/aggregate';
import { datasetParts } from '../src/features/dashboards/lib/datasets';
import { describeChart } from '../src/features/dashboards/lib/chart-data';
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
