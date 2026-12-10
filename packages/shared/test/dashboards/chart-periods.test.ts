import { describe, expect, it } from 'vitest';
import { chartConfigSchema, chartPeriodAt, chartReadsPeriod, chartPeriodPick, movableChartPeriod, sameChartPeriod, shiftChartPeriod, shownRange, treasuryOnlyPeriod } from '../../src/dashboards/dashboards';

/** Wednesday 9 December 2026. */
const TODAY = '2026-12-09';

describe('shiftChartPeriod: a calendar period moves by one month, quarter or year', () => {
  it('the current and previous periods become chosen ones', () => {
    expect(shiftChartPeriod('month:0', -1, TODAY)).toBe('month:2026-11-01');
    expect(shiftChartPeriod('month:0', 1, TODAY)).toBe('month:2027-01-01');
    expect(shiftChartPeriod('month:-1', -1, TODAY)).toBe('month:2026-10-01');
    expect(shiftChartPeriod('quarter:0', -1, TODAY)).toBe('quarter:2026-07-01');
    expect(shiftChartPeriod('year:0', 1, TODAY)).toBe('year:2027-01-01');
  });

  it('a chosen period across the year boundary', () => {
    expect(shiftChartPeriod('month:2026-01-01', -1, TODAY)).toBe('month:2025-12-01');
    expect(shiftChartPeriod('quarter:2026-10-01', 1, TODAY)).toBe('quarter:2027-01-01');
    expect(shiftChartPeriod('year:2026-01-01', -2, TODAY)).toBe('year:2024-01-01');
  });

  it('no step: the period as it is', () => {
    expect(shiftChartPeriod('month:0', 0, TODAY)).toBe('month:0');
    expect(shiftChartPeriod('past:91', 0, TODAY)).toBe('past:91');
  });
});

describe('shiftChartPeriod: a rolling period moves by its own length', () => {
  it('« 3 derniers mois » back: the 91 days before', () => {
    // past:91 is [2026-09-10, 2026-12-10[.
    expect(shiftChartPeriod('past:91', -1, TODAY)).toBe('range:2026-06-11:2026-09-10');
    expect(shiftChartPeriod('past:91', 1, TODAY)).toBe('range:2026-12-10:2027-03-11');
  });

  it('« 3 prochains mois » forth: the 91 days after', () => {
    // next:91 is [2026-12-09, 2027-03-10[.
    expect(shiftChartPeriod('next:91', 1, TODAY)).toBe('range:2027-03-10:2027-06-09');
  });

  it('a moved period moves again by the same length, and back where it was', () => {
    const back = shiftChartPeriod('past:28', -1, TODAY);
    expect(back).toBe('range:2026-10-15:2026-11-12');
    expect(shiftChartPeriod(back, -1, TODAY)).toBe('range:2026-09-17:2026-10-15');
    expect(sameChartPeriod(shiftChartPeriod(back, 1, TODAY), 'past:28', TODAY)).toBe(true);
  });

  it('the whole period does not move', () => {
    expect(shiftChartPeriod('all', -1, TODAY)).toBe('all');
  });
});

describe('chartPeriodAt: the period chosen by one of its days', () => {
  it('the month, quarter or year of the day', () => {
    expect(chartPeriodAt('month:0', '2025-03-17', TODAY)).toBe('month:2025-03-01');
    expect(chartPeriodAt('quarter:-1', '2025-05-17', TODAY)).toBe('quarter:2025-04-01');
    expect(chartPeriodAt('year:0', '2023-08-01', TODAY)).toBe('year:2023-01-01');
  });

  it('a rolling period: the same length, ending on the day', () => {
    expect(chartPeriodAt('past:28', '2026-06-30', TODAY)).toBe('range:2026-06-03:2026-07-01');
    expect(chartPeriodAt('range:2026-06-11:2026-09-10', '2026-03-31', TODAY)).toBe('range:2025-12-31:2026-04-01');
  });

  it('the whole period stays', () => {
    expect(chartPeriodAt('all', '2026-06-30', TODAY)).toBe('all');
  });
});

describe('chartPeriodPick: how the period shown is chosen', () => {
  it('by a month or a year from its first day, by its last day for a rolling one', () => {
    expect(chartPeriodPick('quarter:0', TODAY)).toEqual({ scale: 'quarter', day: '2026-10-01' });
    expect(chartPeriodPick('past:91', TODAY)).toEqual({ scale: 'day', day: TODAY });
    expect(chartPeriodPick('range:2026-06-11:2026-09-10', TODAY)).toEqual({ scale: 'day', day: '2026-09-09' });
    expect(chartPeriodPick('all', TODAY)).toBeNull();
  });
});

describe('sameChartPeriod: two periods covering the same days today', () => {
  it('« Ce mois-ci » and the month chosen of today', () => {
    expect(sameChartPeriod('month:0', 'month:2026-12-01', TODAY)).toBe(true);
    expect(sameChartPeriod('month:0', 'month:2026-11-01', TODAY)).toBe(false);
    expect(sameChartPeriod('all', 'all', TODAY)).toBe(true);
    expect(sameChartPeriod('all', 'past:91', TODAY)).toBe(false);
  });
});

/** Sources of a chart: its own, without other data set. */
const only = (source: 'tasks' | 'documents' | 'treasury') => ({ source, datasets: [] });

describe('chartReadsPeriod: which charts count only the records of their period', () => {
  it('a date axis, whatever the source', () => {
    expect(chartReadsPeriod({ type: 'bar', dimension: 'createdAt', ...only('tasks') })).toBe(true);
    expect(chartReadsPeriod({ type: 'bar', dimension: 'issueDate', ...only('documents') })).toBe(true);
  });

  it('the treasury on another axis too (a donut by category), its own source or a data set', () => {
    expect(chartReadsPeriod({ type: 'donut', dimension: 'category', ...only('treasury') })).toBe(true);
    expect(chartReadsPeriod({ type: 'bar', dimension: 'project', source: 'tasks', datasets: [{ source: 'treasury' }] })).toBe(true);
  });

  it('tasks and invoicing on another axis count everything; a burndown follows its sprint', () => {
    expect(chartReadsPeriod({ type: 'bar', dimension: 'status', ...only('tasks') })).toBe(false);
    expect(chartReadsPeriod({ type: 'donut', dimension: 'client', ...only('documents') })).toBe(false);
    expect(chartReadsPeriod({ type: 'burndown', dimension: 'createdAt', ...only('tasks') })).toBe(false);
  });
});

describe('treasuryOnlyPeriod: only the treasury part of a chart follows its period', () => {
  it('another source on another axis, with a treasury data set', () => {
    expect(treasuryOnlyPeriod({ type: 'bar', dimension: 'project', source: 'tasks', datasets: [{ source: 'treasury' }] })).toBe(true);
    expect(treasuryOnlyPeriod({ type: 'donut', dimension: 'category', ...only('treasury') })).toBe(false);
    expect(treasuryOnlyPeriod({ type: 'bar', dimension: 'createdAt', source: 'tasks', datasets: [{ source: 'treasury' }] })).toBe(false);
    expect(treasuryOnlyPeriod({ type: 'bar', dimension: 'status', ...only('tasks') })).toBe(false);
  });
});

describe('movableChartPeriod: which charts move their period from their card', () => {
  it('a chart reading its period, not a burndown, not the whole period', () => {
    expect(movableChartPeriod({ type: 'bar', dimension: 'createdAt', period: 'past:91', ...only('tasks') })).toBe(true);
    expect(movableChartPeriod({ type: 'donut', dimension: 'category', period: 'year:0', ...only('treasury') })).toBe(true);
    expect(movableChartPeriod({ type: 'bar', dimension: 'status', period: 'past:91', ...only('tasks') })).toBe(false);
    expect(movableChartPeriod({ type: 'burndown', dimension: 'createdAt', period: 'past:91', ...only('tasks') })).toBe(false);
    expect(movableChartPeriod({ type: 'line', dimension: 'date', period: 'all', ...only('treasury') })).toBe(false);
    expect(movableChartPeriod({ type: 'donut', dimension: 'category', period: 'all', ...only('treasury') })).toBe(false);
  });
});

describe('a moved period is shown only, never saved', () => {
  it('the configuration refuses a range of days', () => {
    expect(shownRange('range:2026-06-11:2026-09-10')).toEqual(['2026-06-11', '2026-09-10']);
    expect(chartConfigSchema.safeParse({ type: 'bar', dimension: 'createdAt', period: 'range:2026-06-11:2026-09-10' }).success).toBe(false);
  });
});
