import { chartReadsPeriod, isTimeDimension, parseChartConfig, SECTION_SOURCES, treasuryOnlyPeriod, type ChartFormValues, type ChartConfig, type ChartSource, type DashboardSection } from '@ordo/shared';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { DIMENSION_LABELS, measureLabel, periodLabel } from './aggregate';

const BUCKET_LABELS: Record<ChartConfig['bucket'], string> = {
  day: 'par jour',
  week: 'par semaine',
  month: 'par mois',
  quarter: 'par trimestre',
  year: 'par an',
};
/** Name of each source of the charts. */
export const SOURCE_LABELS: Record<ChartConfig['source'], string> = {
  tasks: 'Tâches',
  documents: 'Facturation',
  treasury: 'Trésorerie',
};

/**
 * Sources offered for a chart or one of its data sets: the only one of its section, or every one (no invoicing in a
 * personal workspace, unless it is the one already chosen).
 * @param {DashboardSection} section Section of the dashboard.
 * @param {boolean} perso Personal workspace.
 * @param {ChartSource} current Source chosen.
 * @returns {ChartSource[]} Sources.
 */
export function offeredSources(section: DashboardSection, perso: boolean, current: ChartSource): ChartSource[] {
  const only = SECTION_SOURCES[section];
  if (only) return [only];
  return (Object.keys(SOURCE_LABELS) as ChartSource[]).filter((source) => !perso || source !== 'documents' || source === current);
}

/**
 * What a chart shows, in words (subtitle of the charts and exports).
 * @param {ChartConfig} config Configuration.
 * @param {TaskContext} context Task context.
 * @returns {string} Description.
 */
export function describeChart(config: ChartConfig, context: TaskContext): string {
  if (config.type === 'burndown') {
    const sprint = config.sprintId ? context.sprintById.get(config.sprintId) : undefined;
    return `Burndown ${config.measure === 'effort' ? 'de l’effort' : 'des tâches'}${sprint ? ` — ${sprint.label}` : ''}`;
  }
  const parts = [SOURCE_LABELS[config.source], measureLabel(config.source, config.measure), `par ${DIMENSION_LABELS[config.dimension].toLowerCase()}`];
  if (isTimeDimension(config.dimension)) parts.push(`${BUCKET_LABELS[config.bucket]}, ${periodLabel(config.period).toLowerCase()}`);
  // The treasury on another axis counts the movements of its period too: named for it alone in a chart of another source.
  else if (chartReadsPeriod(config)) parts.push(`${treasuryOnlyPeriod(config) ? 'trésorerie : ' : ''}${periodLabel(config.period).toLowerCase()}`);
  if (config.series) parts.push(`séries : ${DIMENSION_LABELS[config.series].toLowerCase()}`);
  if (config.cumulative && isTimeDimension(config.dimension)) parts.push('cumulé');
  if (config.source === 'documents' && config.documents.creditNotesNegative && config.measure !== 'count') parts.push('avoirs déduits');
  if (config.source === 'treasury' && config.treasury.includeForecast) parts.push('prévisionnel inclus');
  if (config.datasets.length) parts.push(`${config.datasets.length + 1} jeux de données`);
  if (config.comparisons.length) parts.push(config.comparisons.map((comparison) => comparison.label).join(', '));
  return parts.join(' · ');
}

/** Values of the chart editor: title, configuration, full width. */
export type ChartValues = Omit<ChartFormValues, 'config'> & { config: ChartConfig };

/**
 * Values of the editor of a chart: its title, its saved configuration as it is (the period the card shows), its width.
 * @param {{ label: string, config: unknown, wide: boolean }} chart Chart.
 * @param {DashboardSection} section Section of its dashboard (the default configuration of a stored one that no longer validates).
 * @returns {ChartValues} Values.
 */
export function chartValues(chart: { label: string; config: unknown; wide: boolean }, section: DashboardSection): ChartValues {
  return { label: chart.label, config: parseChartConfig(chart.config, SECTION_SOURCES[section]), wide: chart.wide };
}
