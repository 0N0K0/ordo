import { plural } from '../../../lib/text';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { hasFieldError } from '../../../lib/form';
import * as fmt from '../../../lib/format';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { unarchived } from '../../../lib/archive';
import { BlockSkeleton } from '../../../components/feedback/Skeletons';
import { Paper, Select, SegmentedControl, Switch, Text } from '@mantine/core';
import {
  BUDGET_BUCKETS,
  CHART_BUCKETS,
  chartConfigSchema,
  chartSources,
  chartFormSchema,
  defaultChartConfig,
  chartReadsPeriod,
  isTimeDimension,
  issueMessage,
  SCALE_LABELS,
  SOURCE_GROUP_DIMENSIONS,
  CATEGORY_DETAIL,
  SOURCE_MEASURES,
  SOURCE_TIME_DIMENSIONS,
  type ChartConfig,
  type ChartDimension,
  type ChartSource,
} from '@ordo/shared';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { countLabel, DIMENSION_LABELS, measureLabel, NEW_CHART_LABELS, ROLLING_PERIOD_OPTIONS } from '../lib/aggregate';
import { CalendarPeriodPicker } from './CalendarPeriodPicker';
import { useDashboardMutations, useDashboards, type DashboardChart, type DashboardsScope } from '../api';
import { useChartData } from '../hooks/use-chart-data';
import { chartValues, offeredSources, SOURCE_LABELS, type ChartValues } from '../lib/chart-data';
import { ChartView } from './ChartView';
import { DatasetsEditor } from './DatasetsEditor';
import { SourceFilters } from './SourceFilters';
import { useActiveWorkspace } from '../../workspaces/api';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';

const TYPE_LABELS: Record<ChartConfig['type'], string> = {
  bar: 'Barres',
  stackedBar: 'Barres empilées',
  line: 'Courbes',
  area: 'Aires',
  donut: 'Anneau',
  burndown: 'Burndown de sprint',
};

/** Fields of the configuration set in the group of the records counted (its filters). */
const FILTER_FIELDS = ['filter', 'search', 'includeArchived', 'documents', 'treasury'];

/** Fields of the configuration set in « Jeux de données et comparaisons ». */
const DATASET_FIELDS = ['label', 'datasets', 'comparisons'];

interface ChartEditorProps {
  dashboardId: string;
  /** Chart edited; a new one when absent. */
  chart?: DashboardChart;
  /** Source of a new chart. */
  source: ChartSource;
  /** Chart offered as it is (« Budget et réel »): the title and configuration of a new chart. Optional. */
  proposed?: ChartValues;
  /** Scope of the dashboard: its section (the sources it takes) and project. */
  scope: DashboardsScope;
  context: TaskContext;
  onDone: () => void;
}

/**
 * Chart editor: source (tasks, invoicing, treasury, budgets), kind, axis (a date by day, week, month, quarter or
 * year over a period, or a field), measure, series, running total, sprint of a burndown, width, filters of the
 * records counted, other data sets and their comparisons (percent or difference); with a live preview. A new chart is
 * added by its button; an existing one is saved as it changes, the field changed only (each choice at once, a text
 * on leaving it, a configuration that does not validate is not saved), the chart given back written in the cache;
 * read only on an archived dashboard.
 * Laid out by `DetailLayout`: its title (renamed from its menu) in the header; the source and the preview in the main
 * column; the groups « Graphique » (kind, axis, measure, series, width), the records counted (foldable) and « Jeux de
 * données et comparaisons » (foldable) on the side.
 * @param {ChartEditorProps} props Component props.
 * @returns {JSX.Element} Editor.
 */
export function ChartEditor({ dashboardId, chart, source: newSource, proposed, scope, context, onDone }: ChartEditorProps) {
  // No invoicing in a personal workspace.
  const { perso } = useActiveWorkspace();
  const { data: dashboards } = useDashboards(scope);
  const dashboard = dashboards?.find((item) => item.id === dashboardId);
  const current = chart && (dashboard?.charts.find((item) => item.id === chart.id) ?? chart);
  const readOnly = Boolean(dashboard?.archived);
  const { createChart, updateChart } = useDashboardMutations();
  // Renamed from its menu, in the side panel: the default title follows the source until it is renamed.
  const base = useAppForm<ChartValues>({
    initialValues: chart ? chartValues(chart, scope.section) : (proposed ?? { label: NEW_CHART_LABELS[newSource], config: defaultChartConfig(newSource), wide: false }),
    schema: chartFormSchema,
  });
  const { form, saving, commit } = useFieldSave(base, {
    // The field changed only (its configuration as validated).
    save: chart ? ({ config, ...changes }) => updateChart.mutateAsync({ id: chart.id, input: { ...changes, ...(config !== undefined && { config: chartConfigSchema.parse(config) }) } }) : null,
    schema: chartFormSchema,
    saved: current && chartValues(current, scope.section),
    // The configuration holds texts too: saved on leaving them (see `change`).
    onBlur: ['config'],
    readOnly,
  });
  const { label: title, config, wide } = form.values;
  const { data, isPending } = useChartData(config, scope, context);
  /**
   * Changes the configuration: saved at once, or on leaving the text being typed.
   * @param {Partial<ChartConfig>} changes Changes (none: what was typed is saved, the text being left).
   * @param {boolean} [typing=false] A text being typed. Optional. Default = false.
   * @returns {void}
   */
  const change = (changes: Partial<ChartConfig>, typing = false) => {
    form.setFieldValue('config', { ...form.getValues().config, ...changes });
    if (!typing) commit(['config']);
  };
  const source = config.source;
  const sources = offeredSources(scope.section, perso, source);
  const burndown = config.type === 'burndown';
  const time = isTimeDimension(config.dimension);
  // A date axis, or the treasury on any axis: only the records of the period count.
  const readsPeriod = chartReadsPeriod(config);
  // The balance of the treasury: its cash at each date, not a sum of movements.
  const treasuryBalance = source === 'treasury' && config.measure === 'balance';
  // The budgets are of a month: by month, quarter or year only; read from the API, filtered by direction only.
  const budgets = source === 'budgets';
  const buckets = chartSources(config).includes('budgets') ? BUDGET_BUCKETS : CHART_BUCKETS;
  const validation = chartConfigSchema.safeParse(config);
  // Archived sprints are no longer offered, but the one of the chart stays.
  const sprints = unarchived(scope.projectId ? context.sprintsFor(scope.projectId, config.sprintId ? [config.sprintId] : []) : context.sprints, config.sprintId);

  /**
   * Adds the new chart.
   * @returns {void}
   */
  const add = () => {
    if (!validation.success) return;
    createChart.mutate({ dashboardId, input: { label: title, config: validation.data, wide } }, formCallbacks(null, 'Graphique ajouté.', onDone));
  };

  const dimensionData = [
    {
      group: 'Dates',
      items: SOURCE_TIME_DIMENSIONS[source].map((value) => ({
        value,
        label: DIMENSION_LABELS[value],
      })),
    },
    {
      group: 'Champs',
      items: SOURCE_GROUP_DIMENSIONS[source].map((value) => ({
        value,
        label: DIMENSION_LABELS[value],
      })),
    },
  ];
  const several = config.datasets.length > 0 || config.comparisons.length > 0;
  const typeData = Object.entries(TYPE_LABELS)
    .filter(([value]) => value !== 'burndown' || source === 'tasks')
    // The budgets compare as bars, lines or areas.
    .filter(([value]) => !budgets || value !== 'donut')
    // Several data sets: bars, lines or areas.
    .filter(([value]) => !several || (value !== 'donut' && value !== 'burndown'))
    .map(([value, label]) => ({ value, label }));

  // What the main data set counts, by source.
  const counted = budgets ? 'budgets comptés' : source === 'tasks' ? 'tâches comptées' : source === 'documents' ? 'documents comptés' : 'mouvements comptés';
  const filtersTitle = fmt.capitalize(`${several ? 'Jeu principal — ' : ''}${counted}`);
  // Errors of the configuration by path (« datasets.0.measure »): a folded group holding one unfolds.
  const configErrors: Record<string, string> = validation.success ? {} : Object.fromEntries(validation.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
  return (
    <DetailLayout
      stickyMain
      title={title}
      readOnly={readOnly}
      saving={chart && !readOnly ? saving : undefined}
      main={
        <>
          {sources.length > 1 && (
            <SegmentedControl
              fullWidth
              data={sources.map((value) => ({ value, label: SOURCE_LABELS[value] }))}
              value={source}
              // Another source starts from its own defaults (axes and measures differ).
              onChange={(value) => {
                const next = defaultChartConfig(value as ChartSource);
                // The default title follows the source until it is changed (saved with it).
                base.setValues({
                  // A burndown is of tasks only, a donut not of the budgets: the default type of the source then.
                  config: { ...next, type: config.type === 'burndown' || (value === 'budgets' && config.type === 'donut') ? next.type : config.type },
                  ...(title === NEW_CHART_LABELS[source] && { label: NEW_CHART_LABELS[value as ChartSource] }),
                });
                commit(['config', 'label']);
              }}
            />
          )}
          <Paper withBorder radius="md" p="md">
            {isPending || !data ? <BlockSkeleton height={12} /> : <ChartView config={config} data={data} height={288} />}
          </Paper>
          {data && (
            <Text size="xs" c="dimmed">
              {countLabel(config, data.taskCount)} {plural(data.taskCount, 'compté')}
              {source === 'tasks' && config.measure === 'effort' && ' · l’effort d’une tâche parente est celui de ses sous-tâches'}
              {source === 'tasks' && (config.dimension === 'assignees' || config.series === 'assignees') ? ' · une tâche à plusieurs assignés compte pour chacun' : ''}
            </Text>
          )}
          {!validation.success && <ErrorAlert p="xs">{issueMessage(validation.error)}</ErrorAlert>}
        </>
      }
      side={
        <>
          <PanelGroup title="Graphique">
            <Select
              label="Type"
              allowDeselect={false}
              data={typeData}
              value={config.type}
              onChange={(type) => {
                if (!type) return;
                const next = type as ChartConfig['type'];
                change({
                  type: next,
                  // A donut has no series; a burndown follows a sprint by number or effort.
                  ...(next === 'donut' && { series: null, cumulative: false }),
                  ...(next === 'burndown' && {
                    measure: config.measure === 'effort' ? 'effort' : 'count',
                    sprintId: config.sprintId ?? sprints[sprints.length - 1]?.id ?? null,
                  }),
                });
              }}
            />
            {burndown ? (
              <>
                <Select
                  label="Sprint"
                  required
                  searchable
                  placeholder={sprints.length ? 'Choisissez le sprint' : 'Aucun sprint : créez-en dans l’onglet Sprints d’un projet'}
                  data={sprints.map((sprint) => ({
                    value: sprint.id,
                    label: `${sprint.label} — ${context.projectById.get(sprint.projectId)?.label ?? ''}`,
                  }))}
                  value={config.sprintId}
                  onChange={(sprintId) => change({ sprintId })}
                  error={!config.sprintId ? 'Choisissez le sprint.' : undefined}
                />
                <LabeledField label="Reste à faire">
                  <SegmentedControl
                    data={[
                      { value: 'count', label: 'Tâches' },
                      { value: 'effort', label: 'Effort' },
                    ]}
                    value={config.measure === 'effort' ? 'effort' : 'count'}
                    onChange={(measure) => change({ measure: measure as ChartConfig['measure'] })}
                  />
                </LabeledField>
              </>
            ) : (
              <>
                <Select
                  label={config.type === 'donut' ? 'Parts' : 'Axe'}
                  allowDeselect={false}
                  data={dimensionData}
                  value={config.dimension}
                  onChange={(dimension) =>
                    dimension &&
                    change({
                      dimension: dimension as ChartDimension,
                      ...(config.series === dimension && { series: null }),
                      // The series of a data set cannot be its axis either.
                      datasets: config.datasets.map((dataset) => (dataset.series === dimension ? { ...dataset, series: null } : dataset)),
                    })
                  }
                />
                <Select
                  label="Mesure"
                  allowDeselect={false}
                  data={SOURCE_MEASURES[source].map((value) => ({
                    value,
                    label: measureLabel(source, value),
                  }))}
                  value={config.measure}
                  onChange={(measure) => measure && change({ measure: measure as ChartConfig['measure'] })}
                />
                {time && (
                  <Select
                    label="Regrouper par"
                    allowDeselect={false}
                    data={buckets.map((value) => ({
                      value,
                      label: SCALE_LABELS[value],
                    }))}
                    value={config.bucket}
                    onChange={(bucket) => bucket && change({ bucket: bucket as ChartConfig['bucket'] })}
                  />
                )}
                {readsPeriod &&
                  (source !== 'tasks' ? (
                    <CalendarPeriodPicker value={config.period} onChange={(period) => change({ period })} />
                  ) : (
                    <Select
                      label="Période"
                      allowDeselect={false}
                      data={ROLLING_PERIOD_OPTIONS}
                      value={config.period}
                      onChange={(period) => period && change({ period: period as ChartConfig['period'] })}
                    />
                  ))}
                {config.type !== 'donut' && !treasuryBalance && (
                  <Select
                    label={several ? 'Séries du jeu principal' : 'Séries'}
                    placeholder="Aucune (une seule série)"
                    clearable
                    data={SOURCE_GROUP_DIMENSIONS[source]
                      .filter((value) => value !== config.dimension)
                      .map((value) => ({
                        value,
                        label: DIMENSION_LABELS[value],
                      }))}
                    value={config.series}
                    onChange={(series) =>
                      change({
                        series: (series as ChartConfig['series']) ?? null,
                      })
                    }
                  />
                )}
                {time && config.type !== 'donut' && !treasuryBalance && (
                  <Switch label="Cumulé (total depuis le début de la période)" checked={config.cumulative} onChange={(event) => change({ cumulative: event.currentTarget.checked })} />
                )}
              </>
            )}
            <Switch label="Pleine largeur" checked={wide} onChange={(event) => form.setFieldValue('wide', event.currentTarget.checked)} />
          </PanelGroup>
          <PanelGroup title={filtersTitle} collapsible invalid={hasFieldError(configErrors, FILTER_FIELDS)}>
            {budgets ? (
              <>
                <Text size="xs" c="dimmed">
                  Budgets, mouvements réels et prévus comme dans l’onglet « Budgets » ; un mois passé n’a que son réel. Par budget : chaque budget, « Hors budget » et « Global » (tous les
                  budgets et tous les mouvements). Écart = réel + prévu − budget.{scope.projectId && ' Tableau de bord d’un projet : les budgets restent ceux de tout l’espace.'}
                </Text>
                <SourceFilters source={source} config={config} context={context} change={change} />
              </>
            ) : (
              <>
                <SourceFilters source={source} config={config} detail={config.dimension === CATEGORY_DETAIL || config.series === CATEGORY_DETAIL} context={context} change={change} />
                {scope.projectId && source !== 'tasks' && (
                  <Text size="xs" c="dimmed">
                    Tableau de bord d’un projet : seuls les {source === 'documents' ? 'documents' : 'mouvements'} rattachés au projet ou à ses sous-projets comptent
                    {source === 'treasury' && ' (le solde reste celui de tous les comptes)'}.
                  </Text>
                )}
              </>
            )}
          </PanelGroup>
          {!burndown && config.type !== 'donut' && !treasuryBalance && (
            <PanelGroup title="Jeux de données et comparaisons" collapsible summary={config.datasets.length + config.comparisons.length} invalid={hasFieldError(configErrors, DATASET_FIELDS)}>
              <DatasetsEditor config={config} change={change} context={context} section={scope.section} />
            </PanelGroup>
          )}
        </>
      }
      // A new chart: its buttons under the settings and the preview, at the bottom of the panel.
      footer={!chart && <FormActions onCancel={onDone} submitLabel="Ajouter le graphique" onSubmit={add} loading={createChart.isPending} />}
    />
  );
}
