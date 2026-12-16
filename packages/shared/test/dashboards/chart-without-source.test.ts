import { describe, expect, it } from 'vitest';
import { chartWithoutSource, PRO_CHART_SOURCE } from '../../src';

// A workspace becoming personal takes the invoicing out of its charts (`chartWithoutSource`): a chart of the invoicing
// goes, a chart of another source loses its data sets of the invoicing and what points to them.

describe('chartWithoutSource', () => {
  it('drops a chart whose own source is the one removed', () => {
    expect(chartWithoutSource({ source: 'documents', datasets: [{ id: 'a', source: 'tasks' }] }, PRO_CHART_SOURCE)).toBeNull();
  });

  it('keeps the same configuration when nothing reads the source', () => {
    const config = { source: 'tasks', datasets: [{ id: 'a', source: 'treasury' }], comparisons: [] };
    expect(chartWithoutSource(config, PRO_CHART_SOURCE)).toBe(config);
    const old = { source: 'tasks' };
    expect(chartWithoutSource(old, PRO_CHART_SOURCE)).toBe(old);
    expect(chartWithoutSource(null, PRO_CHART_SOURCE)).toBeNull();
  });

  it('removes its data sets of that source, unstacks those on them and drops the comparisons of them', () => {
    const config = {
      source: 'tasks',
      measure: 'count',
      datasets: [
        { id: 'bills', source: 'documents', stack: null },
        { id: 'more', source: 'tasks', stack: 'bills' },
        { id: 'other', source: 'tasks', stack: 'main' },
      ],
      comparisons: [
        { id: 'share', a: 'bills', b: 'main' },
        { id: 'back', a: 'main', b: 'bills' },
        { id: 'gap', a: 'other', b: 'main' },
      ],
    };
    expect(chartWithoutSource(config, PRO_CHART_SOURCE)).toEqual({
      source: 'tasks',
      measure: 'count',
      datasets: [
        { id: 'more', source: 'tasks', stack: null },
        { id: 'other', source: 'tasks', stack: 'main' },
      ],
      comparisons: [{ id: 'gap', a: 'other', b: 'main' }],
    });
  });

  it('reads an odd stored configuration as the migration does: entries without id or empty kept, no comparisons', () => {
    const config = { source: 'tasks', datasets: [null, { source: 'documents' }, { source: 'tasks' }, { id: 'b', source: 'documents' }], comparisons: [{ id: 'x' }, null] };
    expect(chartWithoutSource(config, PRO_CHART_SOURCE)).toEqual({ source: 'tasks', datasets: [null, { source: 'tasks' }], comparisons: [{ id: 'x' }, null] });
    expect(chartWithoutSource({ source: 'tasks', datasets: [{ id: 'b', source: 'documents' }] }, PRO_CHART_SOURCE)).toEqual({ source: 'tasks', datasets: [], comparisons: [] });
  });
});
