import { describe, expect, it } from 'vitest';
import { chartSources, defaultChartConfig, parseChartConfig, SECTION_SOURCES, sectionChartIssue } from '../../src/dashboards/dashboards';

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

  it('the treasury section takes only treasury charts, their data sets included', () => {
    expect(sectionChartIssue('TREASURY', defaultChartConfig('treasury'))).toBeNull();
    expect(sectionChartIssue('TREASURY', defaultChartConfig('tasks'))).toBe('Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie.');
    expect(sectionChartIssue('TREASURY', mixed)).toBe('Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie.');
  });

  it('the accounting section takes only invoicing charts', () => {
    expect(sectionChartIssue('ACCOUNTING', defaultChartConfig('documents'))).toBeNull();
    expect(sectionChartIssue('ACCOUNTING', defaultChartConfig('treasury'))).toBe('Un tableau de bord de la facturation ne montre que des graphiques de facturation.');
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
