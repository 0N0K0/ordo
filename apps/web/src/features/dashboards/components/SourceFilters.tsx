import { LabeledField } from '../../../components/inputs/LabeledField';
import { SegmentedControl, Select, Stack, Switch, TextInput } from '@mantine/core';
import { ACCOUNTING_DOCUMENT_TYPES, type ChartConfig } from '@ordo/shared';
import { DOCUMENT_TYPE_LABELS } from '../../accounting/lib/labels';
import { useDocumentStatuses } from '../../accounting/api/tracking';
import { useTreasuryAccounts, useTreasurySettings } from '../../treasury/api';
import { useProjectTree } from '../../projects/api';
import { clientItems } from '../../projects/lib/tree';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { categoryOptions } from '../../treasury/lib/categories';
import { TaskFilterBuilder } from '../../tasks/components/TaskFilterBuilder';
import { unarchived } from '../../../lib/archive';
import { listSelectProps } from '../../../components/items/item-look';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { DIRECTION_PLURALS } from '../../treasury/lib/direction';

/** Filters of the records of a chart (or of one of its data sets), whatever its source. */
type SourceFilterFields = Pick<ChartConfig, 'search' | 'filter' | 'includeArchived' | 'documents' | 'treasury'>;

/** Change of the filters of a chart (or of one of its data sets); `typing`: a text being typed (saved on leaving it). */
type SourceFilterChange = (changes: Partial<SourceFilterFields>, typing?: boolean) => void;

/**
 * Filters of a document chart: types, clients, tracking statuses, drafts, imported documents, credit notes.
 * @param {{ config: Pick<ChartConfig, 'documents' | 'treasury'>, change: SourceFilterChange }} props Configuration and update.
 * @returns {JSX.Element} Filters.
 */
function DocumentFilters({ config, change }: { config: Pick<ChartConfig, 'documents' | 'treasury'>; change: SourceFilterChange }) {
  const { data: workspace } = useProjectTree();
  const { data: statuses } = useDocumentStatuses();
  const filter = config.documents;
  const set = (changes: Partial<ChartConfig['documents']>) => change({ documents: { ...filter, ...changes } });
  return (
    <Stack gap="sm">
      <BatchMultiSelect
        label="Types de documents"
        placeholder="Tous"
        data={ACCOUNTING_DOCUMENT_TYPES.map((value) => ({ value, label: DOCUMENT_TYPE_LABELS[value] }))}
        value={filter.types}
        onChange={(types) => set({ types: types as ChartConfig['documents']['types'] })}
      />
      <BatchMultiSelect
        label="Clients"
        placeholder="Tous"
        searchable
        // Each with its avatar; archived ones are no longer offered, but those chosen stay.
        {...listSelectProps(clientItems(workspace?.clients ?? []), undefined, filter.clientIds)}
        value={filter.clientIds}
        onChange={(clientIds) => set({ clientIds })}
      />
      <BatchMultiSelect
        label="Statuts de suivi"
        placeholder="Tous"
        data={unarchived(statuses ?? [], filter.statusIds).map((status) => ({
          value: status.id,
          label: `${status.label} (${status.scope === 'QUOTE' ? 'devis' : 'factures'})`,
        }))}
        value={filter.statusIds}
        onChange={(statusIds) => set({ statusIds })}
      />
      <Switch label="Avoirs en négatif (chiffre d’affaires net)" checked={filter.creditNotesNegative} onChange={(event) => set({ creditNotesNegative: event.currentTarget.checked })} />
      <Switch label="Inclure les documents importés" checked={filter.includeImported} onChange={(event) => set({ includeImported: event.currentTarget.checked })} />
      <Switch label="Inclure les brouillons" checked={filter.includeDrafts} onChange={(event) => set({ includeDrafts: event.currentTarget.checked })} />
    </Stack>
  );
}

/**
 * Filters of a treasury chart: accounts, categories (a category keeps the movements of its sub-categories), the
 * category detailed (when the axis or the series detail one), money in or out, expected movements.
 * @param {{ config: Pick<ChartConfig, 'documents' | 'treasury'>, detail: boolean, change: SourceFilterChange }} props Configuration, whether a
 *   category is detailed, and update.
 * @returns {JSX.Element} Filters.
 */
function TreasuryFilters({ config, detail, change }: { config: Pick<ChartConfig, 'documents' | 'treasury'>; detail: boolean; change: SourceFilterChange }) {
  const { data: accounts } = useTreasuryAccounts();
  const { data: settings } = useTreasurySettings();
  const all = settings?.treasuryCategories ?? [];
  const filter = config.treasury;
  const set = (changes: Partial<ChartConfig['treasury']>) => change({ treasury: { ...filter, ...changes } });
  return (
    <Stack gap="sm">
      <BatchMultiSelect
        label="Comptes"
        placeholder="Tous"
        {...listSelectProps(accounts ?? [], undefined, filter.accountIds)}
        value={filter.accountIds}
        onChange={(accountIds) => set({ accountIds })}
      />
      {/* In tree order; archived categories are no longer offered, but those chosen stay. */}
      <BatchMultiSelect
        label="Catégories"
        placeholder="Toutes"
        searchable
        {...treeSelectProps(categoryOptions(all, undefined, filter.categories))}
        value={filter.categories}
        onChange={(selected) => set({ categories: selected })}
      />
      {detail && (
        <Select
          label="Catégorie à détailler"
          description="Une part par combinaison de ses autres catégories (« Maison + Informatique », « … seul »)."
          required
          searchable
          {...treeSelectProps(categoryOptions(all, undefined, filter.detailCategoryId))}
          value={filter.detailCategoryId}
          onChange={(detailCategoryId) => set({ detailCategoryId })}
          error={filter.detailCategoryId ? undefined : 'Choisissez la catégorie à détailler.'}
        />
      )}
      <DirectionFilter label="Mouvements" config={config} change={change} />
      <Switch
        label="Inclure le prévisionnel (prévisions, factures à encaisser, factures récurrentes à venir)"
        checked={filter.includeForecast}
        onChange={(event) => set({ includeForecast: event.currentTarget.checked })}
      />
    </Stack>
  );
}

/**
 * Direction counted by a treasury or budgets chart: every one, money in or money out only.
 * @param {{ label: string, config: Pick<ChartConfig, 'treasury'>, change: SourceFilterChange }} props Name of the field, configuration and update.
 * @returns {JSX.Element} Field.
 */
function DirectionFilter({ label, config, change }: { label: string; config: Pick<ChartConfig, 'treasury'>; change: SourceFilterChange }) {
  return (
    <LabeledField label={label}>
      <SegmentedControl
        data={[
          { value: 'all', label: 'Tous' },
          { value: 'in', label: DIRECTION_PLURALS.IN },
          { value: 'out', label: DIRECTION_PLURALS.OUT },
        ]}
        value={config.treasury.direction}
        onChange={(direction) => change({ treasury: { ...config.treasury, direction: direction as ChartConfig['treasury']['direction'] } })}
      />
    </LabeledField>
  );
}

/**
 * Filters of the records a chart (or one of its data sets) counts, by its source: search, task filter and archived tasks
 * (tasks), the document filters (billing) or the movement filters (treasury, with the category detailed when the
 * axis or the series is « Détail d’une catégorie »), the direction for the budgets.
 * @param {{ source: ChartConfig['source'], config: SourceFilterFields, detail?: boolean, context: TaskContext, change: SourceFilterChange }} props
 *   Source, filters, whether a category is detailed (optional, default false), task context and update.
 * @returns {JSX.Element | null} Filters.
 */
export function SourceFilters({
  source,
  config,
  detail = false,
  context,
  change,
}: {
  source: ChartConfig['source'];
  config: SourceFilterFields;
  detail?: boolean;
  context: TaskContext;
  change: SourceFilterChange;
}) {
  if (source === 'documents') return <DocumentFilters config={config} change={change} />;
  if (source === 'treasury') return <TreasuryFilters config={config} detail={detail} change={change} />;
  // The budgets: those of the report, for the whole workspace, of a direction or both.
  if (source === 'budgets') return <DirectionFilter label="Budgets" config={config} change={change} />;
  return (
    <>
      {/* Typed, saved on leaving it (an empty change). */}
      <TextInput label="Recherche" placeholder="Libellé, description" value={config.search} onChange={(event) => change({ search: event.currentTarget.value }, true)} onBlur={() => change({})} />
      <TaskFilterBuilder filter={config.filter} context={context} onChange={(filter) => change({ filter })} />
      <Switch label="Inclure les tâches archivées" checked={config.includeArchived} onChange={(event) => change({ includeArchived: event.currentTarget.checked })} />
    </>
  );
}
