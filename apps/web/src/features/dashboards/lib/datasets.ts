import { type ChartComparison, type ChartConfig, isTimeDimension, MAIN_DATASET, PERCENT_MEASURES, round2, type SeriesType, sumOf } from '@ordo/shared';
import { MEASURE_LABELS, type ChartData, type ChartSeries } from './aggregate';
import { paletteColor } from '../../../lib/chart-colors';

/** A data set of a chart, as a configuration of its own. */
interface DatasetPart {
  id: string;
  label: string;
  config: ChartConfig;
  /** How it is drawn, when not like the chart. */
  type: SeriesType | null;
  /** Data set its bars or areas stack on; none: its own. */
  stack: string | null;
}

/**
 * Data sets of a chart: the main one (its own fields), then the others, each as a full configuration on the
 * axis of the chart (its own date on a time axis), each split by its own series.
 * @param {ChartConfig} config Chart configuration.
 * @returns {DatasetPart[]} Data sets.
 */
export function datasetParts(config: ChartConfig): DatasetPart[] {
  const time = isTimeDimension(config.dimension);
  const several = config.datasets.length > 0 || config.comparisons.length > 0;
  const main: DatasetPart = {
    id: MAIN_DATASET,
    label: config.label || MEASURE_LABELS[config.measure],
    config: several ? { ...config, datasets: [], comparisons: [] } : config,
    type: null,
    stack: null,
  };
  return [
    main,
    ...config.datasets.map((dataset) => ({
      id: dataset.id,
      label: dataset.label,
      type: dataset.type,
      stack: dataset.stack,
      config: {
        ...config,
        source: dataset.source,
        measure: dataset.measure,
        dimension: time ? (dataset.dateField ?? config.dimension) : config.dimension,
        filter: dataset.filter,
        search: dataset.search,
        includeArchived: dataset.includeArchived,
        documents: dataset.documents,
        treasury: dataset.treasury,
        series: dataset.series,
        datasets: [],
        comparisons: [],
      },
    })),
  ];
}

/**
 * Value of a comparison of two values: share of a in b (percent), or a − b.
 * @param {ChartComparison['kind']} kind Kind.
 * @param {number | null} a First value.
 * @param {number | null} b Second value.
 * @returns {number | null} Value (null: share of nothing).
 */
function compare(kind: ChartComparison['kind'], a: number | null, b: number | null): number | null {
  if (kind === 'difference') return round2((a ?? 0) - (b ?? 0));
  return b ? round2(((a ?? 0) / b) * 100) : null;
}

/**
 * One chart from several data sets on the same axis: the series of each data set (one per data set without
 * series; rows joined by axis value, in the order of the main data set then the others), and one per
 * comparison, computed on the totals of the data sets (percents on a right axis).
 * @param {{ part: DatasetPart, data: ChartData }[]} results Data of each data set.
 * @param {ChartConfig} config Chart configuration.
 * @returns {ChartData} Data.
 */
export function mergeDatasets(results: { part: DatasetPart; data: ChartData }[], config: ChartConfig): ChartData {
  // Series names are the row keys: unique.
  const used = new Set<string>(['x']);
  const unique = (name: string) => {
    let candidate = name;
    for (let index = 2; used.has(candidate); index++) candidate = `${name} (${index})`;
    used.add(candidate);
    return candidate;
  };
  const chartKind: ChartSeries['type'] = config.type === 'line' ? 'line' : config.type === 'area' ? 'area' : 'bar';
  const order: string[] = [];
  const rows = new Map<string, Record<string, string | number | null>>();
  const series: ChartSeries[] = [];
  /** Total of each data set by axis value, for the comparisons. */
  const totals = new Map<string, Map<string, number>>();
  // Pile of each data set: the root it stacks on, followed up (`stackIssue` keeps one level; a stored chain or loop
  // still ends).
  const stackOf = new Map(results.map(({ part }) => [part.id, part.stack]));
  /**
   * Root of the pile of a data set.
   * @param {string} id Data set.
   * @returns {string | null} Root, null when it stacks on none.
   */
  const rootOf = (id: string): string | null => {
    let root: string | null = null;
    for (let current = stackOf.get(id) ?? null, steps = 0; current && steps <= stackOf.size; current = stackOf.get(current) ?? null, steps++) root = current;
    return root;
  };
  // Data sets others stack on (« Prévu » on « Réel »).
  const stackedOn = new Set(results.flatMap(({ part }) => rootOf(part.id) ?? []));
  for (const { part, data } of results) {
    const split = part.config.series !== null;
    // Each data set has its own type (that of the chart by default); its bars stack in stacked bars, its areas when split.
    const kind = part.type ?? chartKind;
    // Areas split by budget are not stacked: « Global » holds the others.
    const stacked = (kind === 'bar' && config.type === 'stackedBar') || (kind === 'area' && split && part.config.series !== 'budget');
    // On another data set (its own pile), or the pile others stack on, or its own when stacked.
    const stackId = rootOf(part.id) ?? (stackedOn.has(part.id) || stacked ? part.id : null);
    const names = new Map(data.series.map((serie) => [serie.name, unique(split ? `${part.label} · ${serie.name}` : part.label)]));
    // A share (the budget used) is in percent, on the right axis.
    const percent = PERCENT_MEASURES.includes(part.config.measure);
    for (const serie of data.series) {
      series.push({ name: names.get(serie.name)!, color: paletteColor(series.length), type: kind, ...(stackId && { stackId }), ...(percent && { yAxisId: 'right' }) });
    }
    const total = new Map<string, number>();
    for (const row of data.rows) {
      const x = String(row.x);
      if (!rows.has(x)) {
        rows.set(x, { x });
        order.push(x);
      }
      for (const serie of data.series) {
        const value = typeof row[serie.name] === 'number' ? (row[serie.name] as number) : null;
        rows.get(x)![names.get(serie.name)!] = percent ? value : (value ?? 0);
        total.set(x, (total.get(x) ?? 0) + (value ?? 0));
      }
    }
    totals.set(part.id, total);
  }
  // An axis value missing from a data set counts zero there (a share: none).
  for (const row of rows.values()) for (const serie of series) if (row[serie.name] === undefined) row[serie.name] = serie.yAxisId === 'right' ? null : 0;
  for (const [index, comparison] of config.comparisons.entries()) {
    const a = totals.get(comparison.a);
    const b = totals.get(comparison.b);
    if (!a || !b) continue;
    const name = unique(comparison.label);
    for (const [x, row] of rows) row[name] = compare(comparison.kind, a.get(x) ?? 0, b.get(x) ?? 0);
    series.push({
      name,
      color: paletteColor(series.length + index),
      type: comparison.type,
      ...(comparison.type === 'line' && { strokeDasharray: '5 5' }),
      ...(comparison.kind === 'ratio' && { yAxisId: 'right' }),
    });
  }
  return {
    rows: order.map((x) => rows.get(x)!),
    series,
    slices: [],
    taskCount: sumOf(results, ({ data }) => data.taskCount),
    empty: results.every(({ data }) => data.empty),
    mixed: true,
    percentAxis: series.some((serie) => serie.yAxisId === 'right'),
  };
}
