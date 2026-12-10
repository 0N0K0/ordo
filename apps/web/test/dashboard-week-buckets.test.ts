import { addDays, chartConfigSchema, DEFAULT_WEEK, type WeekSpan } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { aggregate, bucketLabel, bucketOf, none, periodRange, type ChartRecord } from '../src/features/dashboards/lib/aggregate';

// The weeks of a chart are those of the workspace, given to the computation (`docs/web/features/resources/dashboards.md`).

/** A workspace whose weeks run from Sunday to Saturday. */
const SUNDAY_WEEK: WeekSpan = { start: 7, end: 6 };

/** Wednesday 9 December 2026. */
const TODAY = '2026-12-09';

/**
 * A task created on a day, counted once.
 * @param {string} day Day of creation.
 * @returns {ChartRecord} Record.
 */
const createdOn = (day: string): ChartRecord => ({ day: () => day, keys: () => none('—'), value: () => 1 });

describe('semaines d’un graphique, du dimanche au samedi', () => {
  it('starts a week bucket on the Sunday of the workspace', () => {
    expect(bucketOf(TODAY, 'week', SUNDAY_WEEK)).toBe('2026-12-06');
    expect(bucketOf('2026-12-05', 'week', SUNDAY_WEEK)).toBe('2026-11-29');
    expect(bucketOf(TODAY, 'week', DEFAULT_WEEK)).toBe('2026-12-07');
  });

  it('keeps the 12 last months whatever the week', () => {
    const range: [string, string] = [addDays(TODAY, -364), addDays(TODAY, 1)];
    expect(periodRange('past:365', TODAY, SUNDAY_WEEK)).toEqual(range);
    expect(periodRange('past:365', TODAY, DEFAULT_WEEK)).toEqual(range);
  });

  it('groups the 12 last months by weeks from Sunday', () => {
    const config = chartConfigSchema.parse({ source: 'tasks', type: 'bar', measure: 'count', dimension: 'createdAt', bucket: 'week', period: 'past:365' });
    const data = aggregate(['2026-12-05', '2026-12-06', TODAY].map(createdOn), config, TODAY, SUNDAY_WEEK);
    const serie = data.series[0].name;
    // Every week of the period, the first from the Sunday of its first day, the last the one of today.
    expect(data.rows[0].x).toBe(bucketLabel(bucketOf(addDays(TODAY, -364), 'week', SUNDAY_WEEK), 'week'));
    expect(data.rows.slice(-2)).toEqual([
      { x: bucketLabel('2026-11-29', 'week'), [serie]: 1 },
      { x: bucketLabel('2026-12-06', 'week'), [serie]: 2 },
    ]);
  });
});
