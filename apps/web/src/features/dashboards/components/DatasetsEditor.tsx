import { AddItemButton } from '../../../components/actions/AddItemButton';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { ActionButton } from '../../../components/actions/ActionButton';
import { ActionsRow } from '../../../components/actions/ActionsRow';
import { Accordion, Group, Paper, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import {
  CHART_COMPARISON_KINDS,
  clipText,
  defaultChartConfig,
  isTimeDimension,
  MAIN_DATASET,
  SOURCE_GROUP_DIMENSIONS,
  CATEGORY_DETAIL,
  SOURCE_MEASURES,
  SERIES_TYPES,
  SOURCE_TIME_DIMENSIONS,
  stackIssue,
  type ChartComparison,
  type ChartConfig,
  type ChartDataset,
  type ChartSource,
  type DashboardSection,
} from '@ordo/shared';
import { CopyIcon, PlusIcon } from '@phosphor-icons/react';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { DIMENSION_LABELS, MEASURE_LABELS, measureLabel, SERIES_TYPE_LABELS } from '../lib/aggregate';
import { offeredSources, SOURCE_LABELS } from '../lib/chart-data';
import { SourceFilters } from './SourceFilters';
import { useActiveWorkspace } from '../../workspaces/api';
import { patchedById } from '../../../lib/sets';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { LabelField } from '../../../components/inputs/LabelField';

const COMPARISON_LABELS: Record<ChartComparison['kind'], string> = { ratio: 'Pourcentage (A / B)', difference: 'Différence (A − B)' };

let datasetCount = 0;

/**
 * New id of a data set or comparison.
 * @param {string} prefix Prefix.
 * @returns {string} Id.
 */
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${++datasetCount}`;

interface DatasetsEditorProps {
  config: ChartConfig;
  /** Changes the configuration; `typing`: a text being typed, saved on leaving it (an empty change saves it). */
  change: (changes: Partial<ChartConfig>, typing?: boolean) => void;
  context: TaskContext;
  /** Section of the dashboard: a treasury or accounting one keeps every data set on its source. */
  section: DashboardSection;
}

/**
 * Data sets of a chart and their comparisons: the main data set (the fields above) can be named and duplicated,
 * other data sets have their own source (the one of a treasury or accounting dashboard, not offered), measure, date
 * and filters; a comparison gives the share of a data set
 * in another (percent) or their difference.
 * @param {DatasetsEditorProps} props Component props.
 * @returns {JSX.Element} Editor.
 */
export function DatasetsEditor({ config, change, context, section }: DatasetsEditorProps) {
  // No invoicing in a personal workspace.
  const { perso } = useActiveWorkspace();
  const time = isTimeDimension(config.dimension);
  const mainLabel = config.label || MEASURE_LABELS[config.measure];
  const options = [{ value: MAIN_DATASET, label: mainLabel }, ...config.datasets.map((dataset) => ({ value: dataset.id, label: dataset.label }))];

  /**
   * Changes a data set.
   * @param {number} index Position.
   * @param {Partial<ChartDataset>} changes Changes.
   * @param {boolean} [typing=false] A text being typed. Optional. Default = false.
   * @returns {void}
   */
  const setDataset = (index: number, changes: Partial<ChartDataset>, typing = false) =>
    change({ datasets: config.datasets.map((dataset, position) => (position === index ? { ...dataset, ...changes } : dataset)) }, typing);

  /**
   * Adds a data set: a copy of the main one (to narrow its filter), or a new one of a source.
   * @param {ChartSource | null} source Source of a new data set, null for a copy of the main one.
   * @returns {void}
   */
  const addDataset = (source: ChartSource | null) => {
    const base = source ? defaultChartConfig(source) : config;
    const dateField = time && !SOURCE_TIME_DIMENSIONS[base.source].includes(config.dimension) ? (SOURCE_TIME_DIMENSIONS[base.source][0] as ChartDataset['dateField']) : null;
    const dataset: ChartDataset = {
      id: newId('d'),
      label: source ? `${SOURCE_LABELS[source]} ${config.datasets.length + 2}` : `${mainLabel} (filtré)`,
      source: base.source,
      measure: base.source === 'treasury' && base.measure === 'balance' ? 'amount' : base.measure,
      dateField,
      series: source ? null : config.series,
      type: null,
      stack: null,
      filter: structuredClone(base.filter),
      search: base.search,
      includeArchived: base.includeArchived,
      documents: structuredClone(base.documents),
      treasury: structuredClone(base.treasury),
    };
    change({
      datasets: [...config.datasets, dataset],
      ...(config.type === 'donut' || config.type === 'burndown' ? { type: 'bar' as const } : {}),
      ...(!config.label && { label: mainLabel }),
    });
  };

  /**
   * Stacks a data set on another one (a root), or on none; the data sets stacked on it move to that root.
   * @param {ChartDataset} dataset Data set.
   * @param {string | null} target Data set it stacks on, or null.
   * @returns {void}
   */
  const stackOn = (dataset: ChartDataset, target: string | null) =>
    change({
      datasets: patchedById(
        config.datasets.map((other) => ({ ...other, stack: other.stack === dataset.id && target ? target : other.stack })),
        dataset.id,
        (item) => ({ ...item, stack: target }),
      ),
    });

  /**
   * Removes a data set and the comparisons using it.
   * @param {ChartDataset} dataset Data set.
   * @returns {void}
   */
  const removeDataset = (dataset: ChartDataset) =>
    change({
      // The data sets stacked on it no longer stack.
      datasets: config.datasets.filter((other) => other.id !== dataset.id).map((other) => ({ ...other, stack: other.stack === dataset.id ? null : other.stack })),
      comparisons: config.comparisons.filter((comparison) => comparison.a !== dataset.id && comparison.b !== dataset.id),
    });

  /**
   * Adds a comparison: the last data set against the main one, in percent.
   * @returns {void}
   */
  const addComparison = () => {
    const last = config.datasets.at(-1);
    const a = last?.id ?? MAIN_DATASET;
    const label = (id: string) => options.find((option) => option.value === id)?.label ?? '';
    change({ comparisons: [...config.comparisons, { id: newId('c'), label: clipText(`% ${label(a)} / ${mainLabel}`), kind: 'ratio', a, b: MAIN_DATASET, type: 'line' }] });
  };

  /**
   * Changes a comparison.
   * @param {number} index Position.
   * @param {Partial<ChartComparison>} changes Changes.
   * @param {boolean} [typing=false] A text being typed. Optional. Default = false.
   * @returns {void}
   */
  const setComparison = (index: number, changes: Partial<ChartComparison>, typing = false) =>
    change({ comparisons: config.comparisons.map((comparison, position) => (position === index ? { ...comparison, ...changes } : comparison)) }, typing);

  const several = config.datasets.length > 0;

  return (
    <Stack gap="sm">
      {several && (
        <TextInput
          label="Libellé du jeu principal"
          description="Le jeu défini par les champs et filtres principaux."
          value={config.label}
          placeholder={MEASURE_LABELS[config.measure]}
          onChange={(event) => change({ label: event.currentTarget.value }, true)}
          onBlur={() => change({})}
        />
      )}
      {several && (
        <Accordion variant="separated" multiple chevronPosition="left">
          {config.datasets.map((dataset, index) => {
            const dateOptions = SOURCE_TIME_DIMENSIONS[dataset.source];
            const sources = offeredSources(section, perso, dataset.source);
            return (
              <Accordion.Item key={dataset.id} value={dataset.id}>
                <Group gap={4} wrap="nowrap" pr="xs">
                  <Accordion.Control>
                    <Text size="sm" fw={600}>
                      {dataset.label}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {SOURCE_LABELS[dataset.source]} · {measureLabel(dataset.source, dataset.measure)}
                      {dataset.series ? ` · séries : ${DIMENSION_LABELS[dataset.series].toLowerCase()}` : ''}
                    </Text>
                  </Accordion.Control>
                  <RemoveButton label="Retirer" item={dataset.label} onClick={() => removeDataset(dataset)} />
                </Group>
                <Accordion.Panel>
                  <Stack gap="sm">
                    <LabelField sticky={false} value={dataset.label} onChange={(event) => setDataset(index, { label: event.currentTarget.value }, true)} onBlur={() => change({})} />
                    {sources.length > 1 && (
                    <SegmentedControl
                      fullWidth
                      data={sources.map((value) => ({ value, label: SOURCE_LABELS[value] }))}
                      value={dataset.source}
                      // Another source starts from its defaults.
                      onChange={(value) => {
                        const next = defaultChartConfig(value as ChartSource);
                        setDataset(index, {
                          source: next.source,
                          measure: next.measure,
                          dateField: time && !SOURCE_TIME_DIMENSIONS[next.source].includes(config.dimension) ? (SOURCE_TIME_DIMENSIONS[next.source][0] as ChartDataset['dateField']) : null,
                          series: dataset.series && SOURCE_GROUP_DIMENSIONS[next.source].includes(dataset.series) ? dataset.series : null,
                          filter: next.filter,
                          documents: next.documents,
                          treasury: next.treasury,
                        });
                      }}
                    />
                    )}
                    <SimpleGrid cols={time ? 2 : 1} spacing="sm">
                      <Select
                        label="Mesure"
                        allowDeselect={false}
                        data={SOURCE_MEASURES[dataset.source]
                          .filter((value) => !(dataset.source === 'treasury' && value === 'balance'))
                          .map((value) => ({ value, label: measureLabel(dataset.source, value) }))}
                        value={dataset.measure}
                        onChange={(measure) => measure && setDataset(index, { measure: measure as ChartDataset['measure'] })}
                      />
                      {time && (
                        <Select
                          label="Date"
                          description="Date des éléments sur l’axe."
                          allowDeselect={false}
                          data={dateOptions.map((value) => ({ value, label: DIMENSION_LABELS[value] }))}
                          value={dataset.dateField ?? (dateOptions.includes(config.dimension) ? config.dimension : null)}
                          onChange={(value) => setDataset(index, { dateField: (value as ChartDataset['dateField']) ?? null })}
                        />
                      )}
                    </SimpleGrid>
                    <LabeledField label="Type de graphique">
                      <SegmentedControl
                        size="xs"
                        data={[{ value: 'chart', label: 'Comme le graphique' }, ...SERIES_TYPES.map((value) => ({ value, label: SERIES_TYPE_LABELS[value] }))]}
                        value={dataset.type ?? 'chart'}
                        onChange={(type) => setDataset(index, { type: type === 'chart' ? null : (type as ChartDataset['type']) })}
                      />
                    </LabeledField>
                    <Select
                      label="Empiler sur"
                      description="Barres ou aires, sur le même axe : elles s’empilent sur celles de ce jeu (« Prévu » sur « Réel »)."
                      placeholder="Aucun"
                      clearable
                      // The data sets it may stack on (`stackIssue`): neither itself, nor one stacked already, nor a line…
                      data={options.filter((option) => option.value === dataset.stack || !stackIssue(config, dataset.id, option.value))}
                      value={dataset.stack}
                      onChange={(value) => stackOn(dataset, value)}
                    />
                    <Select
                      label="Séries"
                      placeholder="Aucune (une seule série)"
                      clearable
                      data={SOURCE_GROUP_DIMENSIONS[dataset.source].filter((value) => value !== config.dimension).map((value) => ({ value, label: DIMENSION_LABELS[value] }))}
                      value={dataset.series}
                      onChange={(series) => setDataset(index, { series: (series as ChartDataset['series']) ?? null })}
                    />
                    <SourceFilters
                      source={dataset.source}
                      config={dataset}
                      detail={config.dimension === CATEGORY_DETAIL || dataset.series === CATEGORY_DETAIL}
                      context={context}
                      change={(changes, typing) => setDataset(index, changes, typing)}
                    />
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            );
          })}
        </Accordion>
      )}
      <ActionsRow>
        <ActionButton priority="secondary" size="xs" icon={<CopyIcon aria-hidden />} onClick={() => addDataset(null)}>
          Dupliquer le jeu principal
        </ActionButton>
        <ActionButton priority="secondary" size="xs" icon={<PlusIcon aria-hidden />} onClick={() => addDataset(config.source)}>
          Nouveau jeu
        </ActionButton>
      </ActionsRow>
      <Text size="xs" c="dimmed">
        Dupliquez le jeu principal puis resserrez son filtre (tâches terminées…) pour comparer un sous-ensemble à l’ensemble.
      </Text>

      {several &&
        config.comparisons.map((comparison, index) => (
          <Paper key={comparison.id} withBorder radius="md" p="sm">
            <Stack gap="xs">
              <Group gap="xs" wrap="nowrap" align="flex-end">
                <TextInput
                  label="Comparaison"
                  style={{ flex: 1 }}
                  value={comparison.label}
                  onChange={(event) => setComparison(index, { label: event.currentTarget.value }, true)}
                  onBlur={() => change({})}
                />
                <RemoveButton label="Retirer" size="lg" item={comparison.label} onClick={() => change({ comparisons: config.comparisons.filter((other) => other.id !== comparison.id) })} />
              </Group>
              <SegmentedControl
                size="xs"
                data={CHART_COMPARISON_KINDS.map((value) => ({ value, label: COMPARISON_LABELS[value] }))}
                value={comparison.kind}
                onChange={(kind) => setComparison(index, { kind: kind as ChartComparison['kind'] })}
              />
              <SegmentedControl
                size="xs"
                aria-label="Type de graphique de la comparaison"
                data={SERIES_TYPES.map((value) => ({ value, label: SERIES_TYPE_LABELS[value] }))}
                value={comparison.type}
                onChange={(type) => setComparison(index, { type: type as ChartComparison['type'] })}
              />
              <SimpleGrid cols={2} spacing="xs">
                <Select label="A" allowDeselect={false} data={options} value={comparison.a} onChange={(a) => a && setComparison(index, { a })} />
                <Select label="B" allowDeselect={false} data={options} value={comparison.b} onChange={(b) => b && setComparison(index, { b })} />
              </SimpleGrid>
              <Text size="xs" c="dimmed">
                {comparison.kind === 'ratio' ? 'Part du total de A dans celui de B, en %, sur l’axe de droite.' : 'Total de A moins celui de B, dans l’unité des jeux.'}
              </Text>
            </Stack>
          </Paper>
        ))}
      {several && <AddItemButton onClick={addComparison}>Comparer deux jeux</AddItemButton>}
    </Stack>
  );
}
