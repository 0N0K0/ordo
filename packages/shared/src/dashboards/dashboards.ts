import { z } from 'zod';
import { requiredText, shortTextSchema } from '../core/rules';
import { ACCOUNTING_DOCUMENT_TYPES } from '../accounting/accounting';
import { calendarStart, shiftCalendar, type CalendarScale } from '../dates/periods';
import { addDays, daysBetween } from '../dates/days';
import { filterPeriod } from '../tables/filters';
import { emptyTableFilter, searchTextSchema, tableFilterSchema } from '../tables/table-views';

/** What a chart is drawn from: tasks, accounting documents (quotes, invoices…), treasury movements. */
const CHART_SOURCES = ['tasks', 'documents', 'treasury'] as const;
export type ChartSource = (typeof CHART_SOURCES)[number];

/** Kinds of chart: bars side by side or stacked, lines, areas, donut, and the burndown of a sprint (tasks). */
/** How a series of a mixed chart (a data set, a comparison) is drawn. */
export const SERIES_TYPES = ['bar', 'line', 'area'] as const;
export type SeriesType = (typeof SERIES_TYPES)[number];

const CHART_TYPES = ['bar', 'stackedBar', 'line', 'area', 'donut', 'burndown'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

/** Dates the records can be spread over. */
const CHART_TIME_DIMENSIONS = ['createdAt', 'closedAt', 'startDate', 'endDate', 'issueDate', 'dueDate', 'sentAt', 'acceptedAt', 'date'] as const;
/** Fields the records can be grouped by, on the axis or as series. */
const CHART_GROUP_DIMENSIONS = [
  'sprint',
  'milestone',
  'project',
  'status',
  'statusCategory',
  'priority',
  'type',
  'assignees',
  'tags',
  'state',
  'documentType',
  'trackingStatus',
  'client',
  'payment',
  'documentState',
  'origin',
  'category',
  'categoryDetail',
  'account',
  'direction',
  'entryStatus',
  'member',
  'context',
] as const;
const CHART_DIMENSIONS = [...CHART_TIME_DIMENSIONS, ...CHART_GROUP_DIMENSIONS] as const;
export type ChartDimension = (typeof CHART_DIMENSIONS)[number];
export type ChartGroupDimension = (typeof CHART_GROUP_DIMENSIONS)[number];

/** What is measured: tasks (number, effort, tracked hours), documents (number, amounts), movements (amounts, balance). */
const CHART_MEASURES = ['count', 'effort', 'trackedTime', 'totalNet', 'totalGross', 'paid', 'balance', 'amount', 'income', 'expense'] as const;
export type ChartMeasure = (typeof CHART_MEASURES)[number];

/** Dates, fields and measures of each source. */
export const SOURCE_TIME_DIMENSIONS: Record<ChartSource, readonly ChartDimension[]> = {
  tasks: ['createdAt', 'closedAt', 'startDate', 'endDate'],
  documents: ['issueDate', 'dueDate', 'sentAt', 'acceptedAt'],
  treasury: ['date'],
};
export const SOURCE_GROUP_DIMENSIONS: Record<ChartSource, readonly ChartGroupDimension[]> = {
  tasks: ['sprint', 'milestone', 'project', 'status', 'statusCategory', 'priority', 'type', 'assignees', 'tags', 'state'],
  documents: ['documentType', 'trackingStatus', 'client', 'project', 'payment', 'documentState', 'origin'],
  treasury: ['category', 'categoryDetail', 'member', 'context', 'account', 'direction', 'project', 'entryStatus'],
};
export const SOURCE_MEASURES: Record<ChartSource, readonly ChartMeasure[]> = {
  tasks: ['count', 'effort', 'trackedTime'],
  documents: ['totalNet', 'totalGross', 'paid', 'balance', 'count'],
  treasury: ['amount', 'income', 'expense', 'balance', 'count'],
};

export const CHART_BUCKETS = ['day', 'week', 'month', 'quarter', 'year'] as const;
export type ChartBucket = (typeof CHART_BUCKETS)[number];

/** Period of a time axis: past or coming, or everything. */
export const CHART_PERIODS = ['past:28', 'past:91', 'past:182', 'past:365', 'past:730', 'next:91', 'next:182', 'next:365', 'all'] as const;

/** Calendar period: a month, quarter or year — the current one (0), the previous one (-1), or a chosen one (its first day). */
export const CALENDAR_PERIOD = /^(month|quarter|year):(0|-1|\d{4}-\d{2}-\d{2})$/;
export type ChartPeriod = (typeof CHART_PERIODS)[number] | `${CalendarScale}:${string}`;

/**
 * Period a chart shows when it is moved away from its saved one by the arrows of its card: from a day to the day
 * after the last one ("range:2026-06-12:2026-09-11"). Shown only, never saved (`chartConfigSchema` refuses it).
 */
const SHOWN_RANGE = /^range:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})$/;
export type ShownRange = `range:${string}:${string}`;

/**
 * First day and day after the last one of a calendar period, or null when the period is not one.
 * @param {string} period Period ("month:0", "quarter:-1", "year:2026-01-01"…).
 * @param {string} today Today in Paris.
 * @returns {[string, string] | null} Range.
 */
export function calendarRange(period: string, today: string): [string, string] | null {
  const match = CALENDAR_PERIOD.exec(period);
  if (!match) return null;
  const scale = match[1] as CalendarScale;
  const start = match[2] === '0' ? calendarStart(scale, today) : match[2] === '-1' ? shiftCalendar(scale, calendarStart(scale, today), -1) : calendarStart(scale, match[2]);
  return [start, shiftCalendar(scale, start, 1)];
}

/**
 * First day and day after the last one of a period shown away from its saved one, or null when the period is not one.
 * @param {string} period Period ("range:2026-06-12:2026-09-11").
 * @returns {[string, string] | null} Range.
 */
export function shownRange(period: string): [string, string] | null {
  const match = SHOWN_RANGE.exec(period);
  return match ? [match[1], match[2]] : null;
}

/**
 * Days of a period of a chart: calendar, rolling, or shown away from its saved one; null for everything (`all`).
 * @param {string} period Period.
 * @param {string} today Today in Paris.
 * @returns {[string, string] | null} First day and day after the last one.
 */
function chartPeriodDays(period: string, today: string): [string, string] | null {
  if (period === 'all') return null;
  return calendarRange(period, today) ?? shownRange(period) ?? filterPeriod(period, today);
}

/** What tells whether a chart reads a period: its type, its axis, its sources (its own and those of its data sets). */
type PeriodReader = { type: ChartType; dimension: ChartDimension; source: ChartSource; datasets: readonly { source: ChartSource }[] };

/**
 * Whether a chart counts only the records of its period: on a date axis, or of the treasury on any axis (its movements
 * are read over the period); not a burndown (it follows a sprint). Tasks and invoicing on another axis count everything.
 * @param {PeriodReader} config Configuration of the chart.
 * @returns {boolean} True when it reads its period.
 */
export function chartReadsPeriod(config: PeriodReader): boolean {
  if (config.type === 'burndown') return false;
  return isTimeDimension(config.dimension) || chartSources(config).includes('treasury');
}

/**
 * Whether only the treasury part of a chart reads its period: a chart of another source, not on a date axis, with a
 * treasury data set (the tasks and invoicing parts count everything).
 * @param {PeriodReader} config Configuration of the chart.
 * @returns {boolean} True when only its treasury part follows its period.
 */
export function treasuryOnlyPeriod(config: PeriodReader): boolean {
  return chartReadsPeriod(config) && !isTimeDimension(config.dimension) && config.source !== 'treasury';
}

/**
 * Whether the period of a chart can be moved from its card (previous, next, chosen): a chart that reads its period
 * (`chartReadsPeriod`), but not over the whole period.
 * @param {PeriodReader & { period: string }} config Configuration of the chart.
 * @returns {boolean} True when it can be moved.
 */
export function movableChartPeriod(config: PeriodReader & { period: string }): boolean {
  return config.period !== 'all' && chartReadsPeriod(config);
}

/**
 * Period of a chart moved by some steps: a calendar month, quarter or year by as many of them, a rolling period
 * (« 3 derniers mois ») by its own length (the 3 months before), a period already moved by its length too.
 * The whole period (`all`) stays.
 * @param {ChartConfig['period']} period Period shown.
 * @param {number} delta Steps to move (negative: back).
 * @param {string} today Today in Paris.
 * @returns {ChartConfig['period']} Period moved: a chosen calendar period, or a range of days.
 */
export function shiftChartPeriod(period: ChartConfig['period'], delta: number, today: string): ChartConfig['period'] {
  const days = chartPeriodDays(period, today);
  if (!days || delta === 0) return period;
  const calendar = CALENDAR_PERIOD.exec(period);
  if (calendar) {
    const scale = calendar[1] as CalendarScale;
    return `${scale}:${shiftCalendar(scale, days[0], delta)}`;
  }
  const step = delta * daysBetween(days[0], days[1]);
  return `range:${addDays(days[0], step)}:${addDays(days[1], step)}`;
}

/**
 * Period of a chart chosen by one of its days: the calendar month, quarter or year of that day, or a period of the
 * same length as the one shown ending on that day. The whole period (`all`) stays.
 * @param {ChartConfig['period']} period Period shown.
 * @param {string} day Day chosen.
 * @param {string} today Today in Paris.
 * @returns {ChartConfig['period']} Period chosen.
 */
export function chartPeriodAt(period: ChartConfig['period'], day: string, today: string): ChartConfig['period'] {
  const days = chartPeriodDays(period, today);
  if (!days) return period;
  const calendar = CALENDAR_PERIOD.exec(period);
  if (calendar) {
    const scale = calendar[1] as CalendarScale;
    return `${scale}:${calendarStart(scale, day)}`;
  }
  return `range:${addDays(day, 1 - daysBetween(days[0], days[1]))}:${addDays(day, 1)}`;
}

/**
 * How the period shown by a chart is chosen: by a month or a year (a quarter by one of its months) for a calendar
 * period, from its first day; by its last day for a rolling period. Null for the whole period.
 * @param {ChartConfig['period']} period Period shown.
 * @param {string} today Today in Paris.
 * @returns {{ scale: CalendarScale | 'day', day: string } | null} Scale of the picker and the day it shows.
 */
export function chartPeriodPick(period: ChartConfig['period'], today: string): { scale: CalendarScale | 'day'; day: string } | null {
  const days = chartPeriodDays(period, today);
  if (!days) return null;
  const calendar = CALENDAR_PERIOD.exec(period);
  return calendar ? { scale: calendar[1] as CalendarScale, day: days[0] } : { scale: 'day', day: addDays(days[1], -1) };
}

/**
 * Whether two periods of a chart cover the same days today (« Ce mois-ci » and the month chosen of today).
 * @param {string} a Period.
 * @param {string} b Period.
 * @param {string} today Today in Paris.
 * @returns {boolean} True for the same days.
 */
export function sameChartPeriod(a: string, b: string, today: string): boolean {
  const first = chartPeriodDays(a, today);
  const second = chartPeriodDays(b, today);
  return first === null || second === null ? first === second : first[0] === second[0] && first[1] === second[1];
}

/**
 * Whether a dimension is a date.
 * @param {ChartDimension} dimension Dimension.
 * @returns {boolean} True for a date.
 */
export function isTimeDimension(dimension: ChartDimension): boolean {
  return (CHART_TIME_DIMENSIONS as readonly string[]).includes(dimension);
}

/** Documents counted by a chart. */
export const documentChartFilterSchema = z.object({
  /** Types counted; empty: every type. */
  types: z.array(z.enum(ACCOUNTING_DOCUMENT_TYPES)).default([]),
  clientIds: z.array(z.string()).default([]),
  /** Tracking statuses; empty: every status. */
  statusIds: z.array(z.string()).default([]),
  includeDrafts: z.boolean().default(false),
  /** Documents issued before Ordo. */
  includeImported: z.boolean().default(true),
  /** Credit notes lower the amounts (net revenue). */
  creditNotesNegative: z.boolean().default(true),
});
export type DocumentChartFilter = z.infer<typeof documentChartFilterSchema>;

/** Movements counted by a chart. */
const treasuryChartFilterSchema = z.object({
  accountIds: z.array(z.string()).default([]),
  /** Ids of categories: a movement having one of them, or one of their sub-categories, is counted; empty: every one. */
  categories: z.array(z.string()).default([]),
  /**
   * Category detailed by the field « Détail d’une catégorie » (axis or series): only the movements having it are
   * counted, one value per combination of their other categories.
   */
  detailCategoryId: z.string().nullable().default(null),
  direction: z.enum(['all', 'in', 'out']).default('all'),
  /** Expected movements too (forecasts, invoices due, coming recurring invoices). */
  includeForecast: z.boolean().default(false),
});
export type TreasuryChartFilter = z.infer<typeof treasuryChartFilterSchema>;

/** Field of the treasury charts detailing a category: one value per combination of the other categories of a movement. */
export const CATEGORY_DETAIL = 'categoryDetail' satisfies ChartGroupDimension;

/** Refusal of a chart detailing a category without saying which. */
const DETAIL_CATEGORY_MISSING = 'Choisissez la catégorie à détailler.';

/** Id of the main data set of a chart (its own source, measure and filters). */
export const MAIN_DATASET = 'main';

/** Most characters of the id of a data set or a comparison of a chart (a key). */
const DATASET_ID_MAX = 40;

/** Records a data set counts (tasks: same filters as the task views; documents; treasury entries). */
const chartFilterFields = {
  /** Tasks counted: the same filter as the views of the task table. */
  filter: tableFilterSchema.default(emptyTableFilter),
  search: searchTextSchema,
  includeArchived: z.boolean().default(false),
  documents: documentChartFilterSchema.default(() => documentChartFilterSchema.parse({})),
  treasury: treasuryChartFilterSchema.default(() => treasuryChartFilterSchema.parse({})),
};

/** Additional data set of a chart: its own source, measure and filters, on the axis of the chart. */
const chartDatasetSchema = z.object({
  id: z.string().min(1).max(DATASET_ID_MAX),
  label: requiredText('Nommez le jeu de données.'),
  source: z.enum(CHART_SOURCES),
  measure: z.enum(CHART_MEASURES),
  /** Date of the records on a time axis (the dates differ between sources); the axis date when null. */
  dateField: z.enum(CHART_TIME_DIMENSIONS).nullable().default(null),
  /** Its own series: one per value of this field, or none. */
  series: z.enum(CHART_GROUP_DIMENSIONS).nullable().default(null),
  /** How it is drawn; the type of the chart when null. */
  type: z.enum(SERIES_TYPES).nullable().default(null),
  ...chartFilterFields,
});
export type ChartDataset = z.infer<typeof chartDatasetSchema>;

/** Comparison of two data sets (their totals, whatever their series): the share of one in another (percent), or their difference. */
export const CHART_COMPARISON_KINDS = ['ratio', 'difference'] as const;
const chartComparisonSchema = z.object({
  id: z.string().min(1).max(DATASET_ID_MAX),
  label: requiredText('Nommez la comparaison.'),
  kind: z.enum(CHART_COMPARISON_KINDS),
  /** Data sets compared (MAIN_DATASET or the id of another one): a / b, or a − b. */
  a: z.string().min(1),
  b: z.string().min(1),
  /** How it is drawn. */
  type: z.enum(SERIES_TYPES).default('line'),
});
export type ChartComparison = z.infer<typeof chartComparisonSchema>;

export const chartConfigSchema = z
  .object({
    source: z.enum(CHART_SOURCES).default('tasks'),
    type: z.enum(CHART_TYPES),
    /** Axis (categories of a donut). */
    dimension: z.enum(CHART_DIMENSIONS),
    bucket: z.enum(CHART_BUCKETS).default('week'),
    /** Rolling period (tasks), or a calendar month, quarter or year (invoicing, treasury). */
    // Its type also holds the range shown by a chart moved from its card (`ShownRange`), which never validates.
    period: z.union([z.enum(CHART_PERIODS), z.string().regex(CALENDAR_PERIOD) as unknown as z.ZodType<`${CalendarScale}:${string}` | ShownRange>]).default('past:91'),
    measure: z.enum(CHART_MEASURES).default('count'),
    /** Series: one line, bar or area per value of this field. */
    series: z.enum(CHART_GROUP_DIMENSIONS).nullable().default(null),
    /** Running total along a time axis. */
    cumulative: z.boolean().default(false),
    /** Burndown: the sprint followed. */
    sprintId: z.string().nullable().default(null),
    ...chartFilterFields,
    /** Label of the main data set (shown when there are several). */
    label: shortTextSchema.default(''),
    /** Other data sets, drawn on the same axis. */
    datasets: z.array(chartDatasetSchema).max(8, '8 jeux de données supplémentaires maximum.').default([]),
    /** Comparisons of data sets (ratio in percent on a right axis, or difference). */
    comparisons: z.array(chartComparisonSchema).max(8, '8 comparaisons maximum.').default([]),
  })
  .superRefine((config, context) => {
    const source = config.source;
    const issue = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message });
    if (![...SOURCE_TIME_DIMENSIONS[source], ...SOURCE_GROUP_DIMENSIONS[source]].includes(config.dimension)) issue('dimension', 'Axe indisponible pour cette source.');
    if (!SOURCE_MEASURES[source].includes(config.measure)) issue('measure', 'Mesure indisponible pour cette source.');
    if (config.series && !SOURCE_GROUP_DIMENSIONS[source].includes(config.series)) issue('series', 'Séries indisponibles pour cette source.');
    if (config.type === 'burndown' && source !== 'tasks') issue('type', 'Le burndown suit un sprint de tâches.');
    if (config.type === 'burndown' && !config.sprintId) issue('sprintId', 'Choisissez le sprint.');
    if (config.series && config.series === config.dimension) issue('series', 'Choisissez un autre champ que l’axe.');
    const detailed = (series: ChartGroupDimension | null) => config.dimension === CATEGORY_DETAIL || series === CATEGORY_DETAIL;
    if (source === 'treasury' && detailed(config.series) && !config.treasury.detailCategoryId) issue('treasury', DETAIL_CATEGORY_MISSING);
    if (source === 'treasury' && config.measure === 'balance' && !isTimeDimension(config.dimension)) {
      issue('measure', 'Le solde se suit dans le temps : choisissez la date comme axe.');
    }
    if (config.datasets.length || config.comparisons.length) {
      if (config.type === 'donut' || config.type === 'burndown') issue('type', 'Plusieurs jeux de données se comparent en barres, courbes ou aires.');
    }
    const ids = new Set([MAIN_DATASET]);
    const time = isTimeDimension(config.dimension);
    config.datasets.forEach((dataset, index) => {
      const path = (field: string) => ['datasets', index, field];
      if (ids.has(dataset.id)) context.addIssue({ code: 'custom', path: path('id'), message: 'Jeu de données en double.' });
      ids.add(dataset.id);
      if (!SOURCE_MEASURES[dataset.source].includes(dataset.measure))
        context.addIssue({ code: 'custom', path: path('measure'), message: `« ${dataset.label} » : mesure indisponible pour sa source.` });
      if (dataset.source === 'treasury' && dataset.measure === 'balance') context.addIssue({ code: 'custom', path: path('measure'), message: `« ${dataset.label} » : le solde ne se compare pas.` });
      if (dataset.source === 'treasury' && detailed(dataset.series) && !dataset.treasury.detailCategoryId) {
        context.addIssue({ code: 'custom', path: path('treasury'), message: `« ${dataset.label} » : ${DETAIL_CATEGORY_MISSING.toLowerCase()}` });
      }
      if (dataset.series && (!SOURCE_GROUP_DIMENSIONS[dataset.source].includes(dataset.series) || dataset.series === config.dimension)) {
        context.addIssue({ code: 'custom', path: path('series'), message: `« ${dataset.label} » : séries indisponibles.` });
      }
      if (time) {
        const field = dataset.dateField ?? config.dimension;
        if (!SOURCE_TIME_DIMENSIONS[dataset.source].includes(field)) context.addIssue({ code: 'custom', path: path('dateField'), message: `« ${dataset.label} » : choisissez sa date.` });
      } else if (!SOURCE_GROUP_DIMENSIONS[dataset.source].includes(config.dimension as ChartGroupDimension)) {
        context.addIssue({ code: 'custom', path: path('source'), message: `« ${dataset.label} » : l’axe n’existe pas pour sa source.` });
      }
    });
    config.comparisons.forEach((comparison, index) => {
      if (!ids.has(comparison.a) || !ids.has(comparison.b)) context.addIssue({ code: 'custom', path: ['comparisons', index, 'a'], message: `« ${comparison.label} » : jeu de données introuvable.` });
      if (comparison.a === comparison.b) context.addIssue({ code: 'custom', path: ['comparisons', index, 'b'], message: `« ${comparison.label} » : comparez deux jeux différents.` });
    });
  });
export type ChartConfig = z.infer<typeof chartConfigSchema>;

/**
 * Where a dashboard is shown: the general dashboards (page « Tableaux de bord » and the projects), the tab
 * « Tableau de bord » of the treasury page, or the one of the accounting documents page.
 */
export const DASHBOARD_SECTIONS = ['GENERAL', 'TREASURY', 'ACCOUNTING'] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];

/** Only source of the charts of a section (their data sets too); null: every source. */
export const SECTION_SOURCES: Record<DashboardSection, ChartSource | null> = { GENERAL: null, TREASURY: 'treasury', ACCOUNTING: 'documents' };

/** Refusal of a chart whose source a section does not show. */
const SECTION_SOURCE_MESSAGES: Record<DashboardSection, string> = {
  GENERAL: '',
  TREASURY: 'Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie.',
  ACCOUNTING: 'Un tableau de bord de la facturation ne montre que des graphiques de facturation.',
};

/**
 * Sources of a chart: its own and those of its data sets.
 * @param {{ source: ChartSource, datasets: { source: ChartSource }[] }} config Configuration of the chart.
 * @returns {ChartSource[]} Sources, each once.
 */
export function chartSources(config: { source: ChartSource; datasets: readonly { source: ChartSource }[] }): ChartSource[] {
  return [...new Set([config.source, ...config.datasets.map((dataset) => dataset.source)])];
}

/**
 * Why a section refuses a chart: one of its sources (its own or that of a data set) is not the source of the section.
 * @param {DashboardSection} section Section of the dashboard.
 * @param {{ source: ChartSource, datasets: { source: ChartSource }[] }} config Configuration of the chart.
 * @returns {string | null} Message, null when the section takes it.
 */
export function sectionChartIssue(section: DashboardSection, config: { source: ChartSource; datasets: readonly { source: ChartSource }[] }): string | null {
  const only = SECTION_SOURCES[section];
  return only && chartSources(config).some((source) => source !== only) ? SECTION_SOURCE_MESSAGES[section] : null;
}

export const chartLabelSchema = requiredText();
export const dashboardLabelSchema = requiredText();

/** Chart of a dashboard as its editor holds it: title, configuration, full width. */
export const chartFormSchema = z.object({
  label: chartLabelSchema,
  config: chartConfigSchema,
  wide: z.boolean(),
});
export type ChartFormValues = z.input<typeof chartFormSchema>;

/**
 * Configuration of a new chart of a source: tasks created per week, invoiced revenue per month, or money in
 * and out per month.
 * @param {ChartSource} [source] Source. Optional. Default = tasks.
 * @returns {ChartConfig} Configuration.
 */
export function defaultChartConfig(source: ChartSource = 'tasks'): ChartConfig {
  if (source === 'documents') {
    return chartConfigSchema.parse({
      source,
      type: 'bar',
      dimension: 'issueDate',
      bucket: 'month',
      period: 'year:0',
      measure: 'totalNet',
      documents: { types: ['INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] },
    });
  }
  if (source === 'treasury') return chartConfigSchema.parse({ source, type: 'bar', dimension: 'date', bucket: 'month', period: 'year:0', measure: 'amount', series: 'direction' });
  return chartConfigSchema.parse({ type: 'bar', dimension: 'createdAt', filter: emptyTableFilter() });
}

/**
 * Stored configuration of a chart, or the default one of a source when it no longer validates: that of the section
 * of its dashboard (`SECTION_SOURCES`), tasks for a general one.
 * @param {unknown} config Stored configuration.
 * @param {ChartSource | null} [fallback] Source of the configuration read when it no longer validates (null: tasks). Optional. Default = tasks.
 * @returns {ChartConfig} Configuration.
 */
export function parseChartConfig(config: unknown, fallback: ChartSource | null = null): ChartConfig {
  const result = chartConfigSchema.safeParse(config);
  return result.success ? result.data : defaultChartConfig(fallback ?? 'tasks');
}
