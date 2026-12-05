import { SignedAmount } from '../../../components/money/SignedAmount';
import { useCategoryCreators } from '../hooks/use-settings-items';
import { useActiveWorkspace } from '../../workspaces/api';
import { openFormPanel } from '../../../components/panels/panels';
import { memberOrRelation, memberOrRelationKey, memberRelationOptions, personKey, ME_KEY } from '../../../components/people/people-keys';
import { ActionButton } from '../../../components/actions/ActionButton';
import { itemSelectProps } from '../../../components/items/item-look';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';

import { Badge, Fieldset, Group, Progress, SegmentedControl, Select, SimpleGrid, Stack, Text, Tooltip, NumberInput } from '@mantine/core';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { MonthField } from '../../../components/inputs/MonthField';
import { EVERYDAY_CONTEXT, joinedKey, treasuryBudgetSchema } from '@ordo/shared';
import { ChartPieSliceIcon, PencilSimpleIcon, PlusIcon, WarningIcon } from '@phosphor-icons/react';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { archiveEntry, unarchived, useSetArchived } from '../../../lib/archive';
import { useState, type ReactNode } from 'react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableNumber, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { parisToday, monthOfDay } from '../../../lib/dates';
import { useAppForm, useFieldSave, formCallbacks } from '../../../lib/form';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { ON_ERROR } from '../../../lib/notify';
import { treasuryKey, useTreasuryBudgetMutations, useTreasuryBudgets, useTreasurySettings, type TreasuryBudget } from '../api';
import { categoryOptions } from '../lib/categories';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { DirectionBadge } from './DirectionBadge';
import { monthCellText, repeatLabel, useBudgetColumns, type KeyRow } from '../hooks/use-budget-columns';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { Comments } from '../../comments/components/Comments';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { archiveItemsAction, deleteItemsAction, duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { useQueryClient } from '@tanstack/react-query';
import { cachedItem, useCachedItem } from '../../../lib/mutation';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { FormActions } from '../../../components/dialogs/FormActions';
import { meName, relationNoun } from '../../../components/people/people-options';
import { dateRangeProps, followBounds, formRange } from '../../../components/inputs/date-range';
import { directedAmountText, directedValue, DIRECTION_COLORS, DIRECTION_PLURALS } from '../lib/direction';

/** Repetitions of a budget: that month only, every X months, or every year (12 months). */
const REPEAT_MODES = [
  { value: 'ONCE', label: 'Ce mois seulement' },
  { value: 'MONTHS', label: 'Tous les X mois' },
  { value: 'YEAR', label: 'Tous les ans' },
];

/**
 * Month in words.
 * @param {string} month YYYY-MM.
 * @returns {string} "août 2026".
 */
const monthLabel = (month: string) => fmt.month(month);

/**
 * Month of a budget, picked in place (or cleared, when it may be empty).
 * @param {{ value: string | null, label: string, nullable?: boolean, minMonth?: string, onSave: (month: string | null) => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
function MonthCell({ value, label, nullable = false, minMonth, onSave }: { value: string | null; label: string; nullable?: boolean; minMonth?: string; onSave: (month: string | null) => void }) {
  return (
    <MonthField
      variant="unstyled"
      size="xs"
      aria-label={label}
      placeholder={nullable ? 'Sans fin' : '—'}
      clearable={nullable}
      minDate={minMonth ? `${minMonth}-01` : undefined}
      value={value ? `${value}-01` : null}
      // « Novembre 2026 », as the month of the other cells.
      styles={{ input: { textTransform: 'capitalize' } }}
      popoverProps={{ withinPortal: true }}
      onChange={(next) => {
        const month = next ? monthOfDay(next) : null;
        if ((month || nullable) && month !== value) onSave(month);
      }}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

/** Repetitions offered in a cell (months between two of its months; ONCE: that month only). */
const REPEAT_CHOICES = [
  { value: 'ONCE', label: 'Ce mois seulement' },
  { value: '1', label: 'Tous les mois' },
  { value: '2', label: 'Tous les 2 mois' },
  { value: '3', label: 'Tous les 3 mois' },
  { value: '6', label: 'Tous les 6 mois' },
  { value: '12', label: 'Tous les ans' },
];

interface BudgetValues extends Record<string, unknown> {
  month: string;
  memberId: string | null;
  relationId: string | null;
  contextId: string | null;
  categoryId: string;
  amount: number;
  repeatEvery: number | null;
  repeatUntil: string | null;
}

/**
 * Key of a row of the reports: for whom, context, category.
 * @param {{ memberId?: string | null, relationId?: string | null, contextId?: string | null, categoryId?: string | null }} row Row.
 * @returns {string} Key.
 */
const budgetKeyOf = (row: { memberId?: string | null; relationId?: string | null; contextId?: string | null; categoryId?: string | null }): string =>
  joinedKey(row.memberId, row.relationId, row.contextId, row.categoryId);

/**
 * Values of a budget saved, for its form or a change of one field.
 * @param {TreasuryBudget} budget Budget.
 * @returns {BudgetValues} Values.
 */
const budgetValues = (budget: TreasuryBudget): BudgetValues => ({
  month: budget.month,
  memberId: budget.memberId ?? null,
  relationId: budget.relationId ?? null,
  contextId: budget.contextId ?? null,
  categoryId: budget.categoryId,
  amount: budget.amount,
  repeatEvery: budget.repeatEvery ?? null,
  repeatUntil: budget.repeatUntil ?? null,
});

/**
 * Changes of a budget as saved: « Moi » is no member at all (none); a budget of a single month ends with it.
 * @param {Partial<BudgetValues>} changes Fields changed.
 * @param {string | undefined} meId Contributor of the app user.
 * @returns {Partial<BudgetValues>} Changes saved.
 */
const budgetChanges = (changes: Partial<BudgetValues>, meId: string | undefined): Partial<BudgetValues> => ({
  ...changes,
  ...(changes.memberId !== undefined && { memberId: changes.memberId === meId ? null : changes.memberId }),
  ...(changes.repeatEvery === null && { repeatUntil: null }),
});

/**
 * Budgets of the data of a treasury query (those of the budgets of some months).
 * @param {unknown} data Data of a query.
 * @returns {readonly TreasuryBudget[] | undefined} Budgets, none for another query.
 */
const budgetsOf = (data: unknown) => (data && typeof data === 'object' && 'treasuryBudgets' in data ? (data as TreasuryBudgetsData).treasuryBudgets : undefined);

/** Data of the query of the budgets. */
type TreasuryBudgetsData = { treasuryBudgets: TreasuryBudget[] };

/**
 * Budget form: money out or in, month, member (none: me), context (none: everyday), category of that direction,
 * amount, repetition. A new budget is a form with « Créer »; an existing one, its panel, saves each field as soon as it
 * changes, that field only (the amount and the number of months on leaving them, `useFieldSave`), the one of the cache
 * followed; archived, it is read only.
 * @param {{ budget?: TreasuryBudget, defaults?: Partial<BudgetValues>, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Form.
 */
function BudgetForm({ budget, defaults, onDone }: { budget?: TreasuryBudget; defaults?: Partial<BudgetValues>; onDone: () => void }) {
  const { data: settings } = useTreasurySettings();
  const { create, update } = useTreasuryBudgetMutations();
  const { perso } = useActiveWorkspace();
  const members = settings?.treasuryMembers ?? [];
  const categories = settings?.treasuryCategories ?? [];
  const base = useAppForm<BudgetValues>({
    initialValues: {
      month: budget?.month ?? monthOfDay(parisToday()),
      memberId: budget?.memberId ?? null,
      relationId: budget?.relationId ?? null,
      contextId: budget?.contextId ?? null,
      categoryId: budget?.categoryId ?? '',
      amount: budget?.amount ?? 0,
      // A new budget comes back every month; one of a single month stays so.
      repeatEvery: budget ? budget.repeatEvery : 1,
      repeatUntil: budget?.repeatUntil ?? null,
      ...defaults,
    },
    schema: treasuryBudgetSchema,
  });
  const me = members.find((member) => member.isMe);
  const cached = useCachedItem(treasuryKey, budgetsOf, (item: TreasuryBudget) => item.id === budget?.id);
  const current = budget && (cached ?? budget);
  const readOnly = Boolean(current?.archived);
  const { form, saving, commit } = useFieldSave(base, {
    save: budget ? (changes) => update.mutateAsync({ id: budget.id, input: budgetChanges(changes, me?.id) }) : null,
    schema: treasuryBudgetSchema,
    saved: current && budgetValues(current),
    onBlur: ['amount', 'repeatEvery'],
    readOnly,
  });
  const values = form.values;
  const months = dateRangeProps(formRange(form, 'month', 'repeatUntil'), { month: true });
  // Money out or in: the direction of the category, unless chosen first (none chosen: money out).
  const [chosenDirection, setDirection] = useState<'OUT' | 'IN' | null>(null);
  // Kept apart from the months: « every 12 months » chosen as such stays so while edited.
  const [repeatMode, setRepeatMode] = useState(() => {
    const every = budget ? budget.repeatEvery : 1;
    return !every ? 'ONCE' : every === 12 ? 'YEAR' : 'MONTHS';
  });
  const direction = chosenDirection ?? (categories.find((category) => category.id === values.categoryId)?.direction as 'OUT' | 'IN' | undefined) ?? 'OUT';
  const createCategory = useCategoryCreators(categories);

  return (
    <Stack gap="lg">
      {/* A new budget only: an existing one is saved field by field (Enter saves the amount typed). */}
      <form noValidate onSubmit={form.onSubmit((input) => create.mutate(budgetChanges(input, me?.id) as BudgetValues, formCallbacks(form, 'Budget créé.', onDone)))}>
        <Fieldset variant="unstyled" disabled={readOnly} p={0} m={0}>
          <Stack gap="sm">
            {budget && !readOnly && <SaveStatus saving={saving} />}
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <MonthField label={values.repeatEvery ? 'À partir de' : 'Mois'} required {...months.start} />
              <AmountInput label={direction === 'OUT' ? 'Sorties prévues' : 'Entrées prévues'} required min={0} prefix={direction === 'OUT' ? '− ' : '+ '} {...form.getInputProps('amount')} />
            </SimpleGrid>
            <SegmentedControl
              fullWidth
              aria-label="Sens du budget"
              data={[
                { value: 'OUT', label: DIRECTION_PLURALS.OUT },
                { value: 'IN', label: DIRECTION_PLURALS.IN },
              ]}
              value={direction}
              onChange={(value) => {
                setDirection(value as 'OUT' | 'IN');
                // A category of the other direction no longer fits.
                if (categories.find((category) => category.id === values.categoryId)?.direction !== value) form.setFieldValue('categoryId', '');
              }}
            />
            <CreatableSelect
              label="Catégorie"
              required
              searchable
              onCreate={createCategory[direction]}
              {...treeSelectProps(categoryOptions(categories, direction, undefined, budget?.categoryId))}
              nothingFoundMessage={direction === 'OUT' ? 'Aucune catégorie de sortie' : 'Aucune catégorie d’entrée'}
              description="Le budget couvre aussi ses sous-catégories qui n’ont pas le leur."
              {...form.getInputProps('categoryId')}
            />
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <Select
                label="Bénéficiaire"
                placeholder={meName(me)}
                clearable
                searchable
                data={memberRelationOptions(members, unarchived(settings?.treasuryRelations ?? [], budget?.relationId), { perso, withMe: false })}
                value={memberOrRelationKey(values)}
                onChange={(key) => form.setValues(memberOrRelation(key))}
                error={form.errors.memberId}
              />
              <Select
                label="Contexte"
                placeholder={EVERYDAY_CONTEXT}
                clearable
                {...itemSelectProps(settings?.treasuryContexts ?? [], form.values.contextId, undefined, budget?.contextId)}
                {...form.getInputProps('contextId')}
              />
            </SimpleGrid>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <Select
                label="Répétition"
                allowDeselect={false}
                data={REPEAT_MODES}
                value={repeatMode}
                onChange={(mode) => {
                  setRepeatMode(mode ?? 'ONCE');
                  form.setFieldValue('repeatEvery', mode === 'YEAR' ? 12 : mode === 'MONTHS' ? (values.repeatEvery && values.repeatEvery !== 12 ? values.repeatEvery : 1) : null);
                  commit(['repeatEvery']);
                }}
              />
              {repeatMode === 'MONTHS' && (
                <NumberInput
                  label="Tous les"
                  suffix=" mois"
                  min={1}
                  max={24}
                  allowDecimal={false}
                  value={values.repeatEvery ?? 1}
                  onChange={(value) => form.setFieldValue('repeatEvery', Math.min(24, Math.max(1, Number(value) || 1)))}
                  onBlur={() => commit(['repeatEvery'])}
                  error={form.errors.repeatEvery}
                />
              )}
              {values.repeatEvery && <MonthField label="Jusqu’à" placeholder="Sans fin" clearable {...months.end} />}
            </SimpleGrid>
            {!budget && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
          </Stack>
        </Fieldset>
      </form>
      {budget && <Comments target="BUDGET" id={budget.id} readOnly={readOnly} />}
    </Stack>
  );
}

// A budget changed, or the values of a new one.
type Dialog = { budget?: TreasuryBudget; defaults?: Partial<BudgetValues> };

/** No budget yet. */
const NO_BUDGETS: TreasuryBudget[] = [];

/**
 * Budgets: those of a month compared with its actual and forecast movements (what is spent, or received, and what
 * is left), what is out of budget (no budget for its member, context and category), and the budgets defined.
 * A movement without lines is mine, a budget without member is mine; a budget covers the sub-categories of its
 * category that have none of their own. Archived budgets are hidden unless the view includes them, read only, and do not
 * count (their movements are out of budget).
 * @returns {JSX.Element} Panel.
 */
export function BudgetsPanel() {
  const { perso } = useActiveWorkspace();
  const [month, setMonth] = useState(() => monthOfDay(parisToday()));
  const { data, isPending } = useTreasuryBudgets(month, month);
  const { data: settings } = useTreasurySettings();
  const { remove, create, update } = useTreasuryBudgetMutations();
  const queryClient = useQueryClient();
  /**
   * « Supprimer » of budgets, on a row as on a selection.
   * @param {TreasuryBudget[]} rows Budgets.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const deleteBudgets = (rows: TreasuryBudget[], clear?: () => void) =>
    deleteItemsAction(rows, {
      noun: 'budget',
      the: 'le budget',
      risks: (subject, one, budgets) => {
        const repeated = budgets.some((budget) => budget.repeatEvery);
        return `${subject}${repeated ? ` et ${one ? 'toutes ses' : 'leurs'} répétitions` : ''} ${one && !repeated ? 'sera supprimé' : 'seront supprimés'} définitivement. ${one ? 'Ses' : 'Leurs'} mouvements seront hors budget s’il n’y en a pas d’autre.`;
      },
      remove: (budget) => remove.mutateAsync(budget.id),
      clear,
    });
  const setArchived = useSetArchived('TREASURY_BUDGET', [treasuryKey]);

  /**
   * Saves the fields of a budget changed in their cells, those only (its repetitions follow, as from its form).
   * @param {TreasuryBudget} budget Budget.
   * @param {Partial<BudgetValues>} change Change.
   * @returns {void}
   */
  const saveBudget = (budget: TreasuryBudget, change: Partial<BudgetValues>) => update.mutate({ id: budget.id, input: budgetChanges(change, undefined) }, ON_ERROR);
  const categories = settings?.treasuryCategories ?? [];
  const { reportColumns, outsideColumns, definedColumns, paths, directionOf, memberName, me, contextName, relationName, used, whoKey, whoChoices, outsideText } = useBudgetColumns(data?.treasuryBudgets ?? NO_BUDGETS);
  const rows = data?.treasuryBudgetReport ?? [];
  const budgeted = rows.filter((row) => row.budgeted);
  const outside = rows.filter((row) => !row.budgeted);
  /**
   * Opens the form of a new or changed budget.
   * @param {Dialog} dialog Budget changed, or the values of a new one.
   * @returns {void}
   */
  const openBudget = (dialog: Dialog) =>
    openFormPanel(dialog.budget ? 'Modifier le budget' : 'Nouveau budget', (close) => <BudgetForm budget={dialog.budget} defaults={dialog.defaults} onDone={close} />);

  // Archived relations, offered only where they are the value already.
  const archivedWho = new Set((settings?.treasuryRelations ?? []).filter((relation) => relation.archived).map((relation) => personKey('relation', relation.id)));
  /**
   * Cells of the key of a budget (or of a report row): for whom, context, category.
   * @param {KeyRow} row Budget or row.
   * @returns {Record<string, ReactNode>} Cells, by column.
   */
  const keyContent = (row: KeyRow): Record<string, ReactNode> => ({
    who: (
      <>
        {row.relationId ? (
          <Group gap={6} wrap="nowrap">
            {relationName.get(row.relationId) ?? ''}
            <Badge size="xs" variant="light" color="grape">
              {relationNoun(perso)}
            </Badge>
          </Group>
        ) : row.memberId ? (
          (memberName.get(row.memberId) ?? 'Ancien membre')
        ) : (
          meName(me)
        )}
      </>
    ),
    context: row.contextId ? (contextName.get(row.contextId) ?? '') : EVERYDAY_CONTEXT,
    category: (
      <>
        {row.categoryId ? (
          // The direction of a budget is that of its category.
          <Group gap={6} wrap="nowrap">
            {paths.get(row.categoryId) ?? ''}
            <DirectionBadge direction={directionOf.get(row.categoryId)} />
          </Group>
        ) : (
          <Text c="dimmed">Sans catégorie</Text>
        )}
      </>
    ),
  });
  const reportView = useDataView({
    tableKey: 'treasury-budget-report',
    title: `Budgets de ${monthLabel(month)}`,
    rows: budgeted,
    columns: reportColumns,
  });
  const outsideView = useDataView({
    tableKey: 'treasury-budget-outside',
    title: `Hors budget de ${monthLabel(month)}`,
    rows: outside,
    columns: outsideColumns,
  });
  const definedView = useDataView({
    tableKey: 'treasury-budgets',
    getKey: (budget: TreasuryBudget) => budget.id,
    title: 'Budgets',
    rows: data?.treasuryBudgets ?? [],
    archived: (budget) => budget.archived,
    columns: definedColumns,
  });

  // Archived budgets are read only.
  const cellLabelOf = bulkCellLabels(definedView, (budget: TreasuryBudget) => (budget.categoryId ? (paths.get(budget.categoryId) ?? 'Budget') : 'Sans catégorie'));
  const bulk = bulkSaver<TreasuryBudget, Partial<BudgetValues>>(definedView, (budget, change) => !budget.archived && Object.keys(change).length > 0 && saveBudget(budget, change));

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <MonthField aria-label="Mois" value={`${month}-01`} onChange={(value) => value && setMonth(monthOfDay(value))} w={200} />
        <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openBudget({ defaults: { month } })} disabled={!categories.length}>
          Nouveau budget
        </ActionButton>
      </Group>

      <SettingsSection title={`Budgets de ${monthLabel(month)}`}>
        {isPending && !data ? (
          <TableSkeleton rows={3} />
        ) : budgeted.length === 0 ? (
          <EmptyState compact icon={<ChartPieSliceIcon aria-hidden />} message={categories.length ? 'Aucun budget ce mois-ci.' : 'Créez d’abord des catégories (Paramètres).'} />
        ) : (
          <DataTable
            view={reportView}
            verticalSpacing={6}
            getKey={budgetKeyOf}
            cells={(row) => {
              const actual = used(row, 'actual');
              const forecast = used(row, 'forecast');
              const left = row.budget - actual - forecast;
              const ratio = row.budget ? ((actual + forecast) / row.budget) * 100 : 0;
              const actualRatio = row.budget ? (actual / row.budget) * 100 : 0;
              // Money in beyond its budget is good news; money out beyond it is not.
              const direction = row.categoryId !== null ? directionOf.get(row.categoryId) : undefined;
              const income = direction === 'IN';
              const over = left < 0;
              const barColor = income ? (ratio >= 100 ? 'green' : 'blue') : ratio > 100 ? 'red' : ratio > 80 ? 'orange' : 'blue';
              return {
                ...keyContent(row),
                budget: <SignedAmount inherit value={directedValue(direction, row.budget)} />,
                actual: <SignedAmount inherit value={directedValue(direction, actual)} />,
                forecast: forecast ? (
                  <SignedAmount inherit value={directedValue(direction, forecast)} />
                ) : (
                  <Text span inherit c="dimmed">
                    —
                  </Text>
                ),
                // What is left, in the direction of the category; an overrun the other way (and by the bar).
                left: <SignedAmount inherit value={directedValue(direction, left)} />,
                progress: (
                  <>
                    <Tooltip label={`${fmt.percent(ratio, 0)} (réel ${fmt.percent(actualRatio, 0)})${over ? (income ? ' · au-delà du budget' : ' · budget dépassé') : ''}`}>
                      <Progress.Root size="md" aria-label={`${income ? 'Reçu' : 'Utilisé'} à ${fmt.percent(ratio, 0)}`}>
                        <Progress.Section value={Math.min(100, actualRatio)} color={barColor} />
                        <Progress.Section value={Math.max(0, Math.min(100, ratio) - Math.min(100, actualRatio))} color={`${barColor}.3`} />
                      </Progress.Root>
                    </Tooltip>
                  </>
                ),
              };
            }}
          />
        )}
      </SettingsSection>

      {outside.length > 0 && (
        <SettingsSection
          title={
            <>
              <WarningIcon aria-hidden color="var(--mantine-color-orange-6)" style={{ verticalAlign: 'middle', marginRight: 'var(--mantine-spacing-xs)' }} />
              Hors budget
            </>
          }
          description="Mouvements sans budget pour leur membre, contexte et catégorie ce mois-ci."
        >
          <DataTable
            view={outsideView}
            verticalSpacing={6}
            getKey={budgetKeyOf}
            cells={(row) => ({
              ...keyContent(row),
              actual: outsideText(row, 'actual'),
              forecast: (
                <Text span inherit c="dimmed">
                  {row.forecast ? outsideText(row, 'forecast') : '—'}
                </Text>
              ),
            })}
            actions={(row) => (
              <RowActions
                about="ces mouvements"
                primary={
                  row.categoryId && {
                    label: 'Créer le budget',
                    icon: <PlusIcon aria-hidden />,
                    onClick: () =>
                      openBudget({
                        defaults: {
                          month,
                          memberId: row.memberId === me?.id ? null : (row.memberId ?? null),
                          relationId: row.relationId ?? null,
                          contextId: row.contextId ?? null,
                          categoryId: row.categoryId ?? '',
                          amount: Math.abs(row.actual + row.forecast),
                        },
                      }),
                  }
                }
                items={[]}
              />
            )}
          />
        </SettingsSection>
      )}

      <SettingsSection title="Budgets définis">
        {(data?.treasuryBudgets ?? []).length === 0 ? (
          <EmptyState compact message="Aucun budget." />
        ) : (
          <DataTable
            view={definedView}
            selectionLabel={(count) => selectedLabel(count, ['budget', 'budgets'], false)}
            isArchived={(budget) => budget.archived}
            selectionActions={(rows, clear) => [archiveItemsAction(rows, setArchived, { noun: 'budget', clear }), deleteBudgets(rows, clear)]}
            verticalSpacing={4}
            getKey={(budget) => budget.id}
            cells={(budget) =>
              budget.archived
                ? {
                    // Read only.
                    ...keyContent(budget),
                    month: (
                      <Group gap={4} wrap="nowrap">
                        <Text size="sm">{monthCellText(budget.month)}</Text>
                        <ArchivedBadge size="xs" />
                      </Group>
                    ),
                    amount: directedAmountText(directionOf.get(budget.categoryId), budget.amount),
                    repeat: repeatLabel(budget.repeatEvery ?? null),
                    until: budget.repeatEvery ? (budget.repeatUntil ? monthCellText(budget.repeatUntil) : 'Sans fin') : monthCellText(budget.month),
                  }
                : {
                    month: (
                      <MonthCell
                        value={budget.month}
                        label={cellLabelOf('month', budget, 'Premier mois')}
                        // A first month set after the last one moves the last one to it.
                        onSave={(month) => month && bulk('month')(budget, (row) => ({ month, repeatUntil: followBounds([row.month, row.repeatUntil ?? null], 'start', month)[1] }))}
                      />
                    ),
                    repeat: (
                      <EditableSelect
                        value={budget.repeatEvery ? String(budget.repeatEvery) : 'ONCE'}
                        label={cellLabelOf('repeat', budget, 'Répétition')}
                        data={[
                          ...REPEAT_CHOICES,
                          ...(budget.repeatEvery && !REPEAT_CHOICES.some((choice) => choice.value === String(budget.repeatEvery))
                            ? [{ value: String(budget.repeatEvery), label: repeatLabel(budget.repeatEvery) }]
                            : []),
                        ]}
                        onSave={(every) => every && bulk('repeat')(budget, { repeatEvery: every === 'ONCE' ? null : Number(every) })}
                      />
                    ),
                    until: budget.repeatEvery ? (
                      <MonthCell
                        value={budget.repeatUntil ?? null}
                        label={cellLabelOf('until', budget, 'Dernier mois')}
                        nullable
                        minMonth={budget.month}
                        onSave={(repeatUntil) =>
                          bulk('until')(budget, (row) => (row.repeatEvery ? { repeatUntil, month: followBounds([row.month, row.repeatUntil ?? null], 'end', repeatUntil)[0] ?? row.month } : {}))
                        }
                      />
                    ) : (
                      <Text size="sm" c="dimmed">
                        {monthCellText(budget.month)}
                      </Text>
                    ),
                    ...keyContent(budget),
                    who: (
                      <EditableSelect
                        value={whoKey(budget)}
                        label={cellLabelOf('who', budget, 'Bénéficiaire')}
                        nullable
                        data={whoChoices.filter((choice) => choice.value !== ME_KEY && (!archivedWho.has(choice.value) || choice.value === whoKey(budget)))}
                        onSave={(key) => bulk('who')(budget, memberOrRelation(key))}
                      />
                    ),
                    context: (
                      <EditableSelect
                        value={budget.contextId ?? null}
                        label={cellLabelOf('context', budget, 'Contexte')}
                        nullable
                        data={unarchived(settings?.treasuryContexts ?? [], budget.contextId).map((item) => ({ value: item.id, label: item.label }))}
                        onSave={(contextId) => bulk('context')(budget, { contextId })}
                      />
                    ),
                    category: (
                      <EditableSelect
                        value={budget.categoryId}
                        label={cellLabelOf('category', budget, 'Catégorie')}
                        {...treeSelectProps([...categoryOptions(categories, 'OUT', undefined, budget.categoryId), ...categoryOptions(categories, 'IN', undefined, budget.categoryId)])}
                        onSave={(categoryId) => categoryId && bulk('category')(budget, { categoryId })}
                      />
                    ),
                    // Money out budgeted below zero, money in above: the amount is typed positive.
                    amount: (
                      <Text span inherit c={DIRECTION_COLORS[directionOf.get(budget.categoryId) ?? 'OUT']}>
                        <EditableNumber
                          amount
                          value={budget.amount}
                          label={cellLabelOf('amount', budget, 'Montant')}
                          validate={(amount) => (amount > 0 ? null : 'Montant positif attendu.')}
                          onSave={(amount) => amount !== null && bulk('amount')(budget, { amount })}
                        />
                      </Text>
                    ),
                  }
            }
            actions={(budget) => {
              const archiveItem = archiveEntry({ archived: budget.archived, type: 'Budget', label: paths.get(budget.categoryId) ?? '' }, setArchived, budget.id);
              return (
                <RowActions
                  about="le budget"
                  primary={budget.archived ? undefined : { label: 'Modifier (et ses répétitions)', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openBudget({ budget }) }}
                  items={[
                    // A new budget with its values, saved at once, then its form opens.
                    !budget.archived &&
                      rowMenuEntry(
                        duplicateRowsAction([budget], {
                          duplicate: (source) => create.mutateAsync(budgetValues(source)),
                          done: 'Budget dupliqué.',
                          open: (id) => {
                            const copy = cachedItem(queryClient, treasuryKey, id, (budgets: { treasuryBudgets?: TreasuryBudget[] }) => budgets?.treasuryBudgets);
                            if (copy) openBudget({ budget: copy });
                          },
                        }),
                      ),
                    archiveItem,
                    rowMenuEntry(deleteBudgets([budget])),
                  ]}
                />
              );
            }}
          />
        )}
      </SettingsSection>
    </Stack>
  );
}
