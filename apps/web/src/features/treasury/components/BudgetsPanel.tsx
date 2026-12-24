import { draftTitle } from '../../../lib/drafts';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { signedText } from '../../../components/money/signed-text';
import { StackedLines } from '../../../components/data-table/cells/StackedValues';
import { useCategoryCreator } from '../hooks/use-settings-items';
import { useActiveWorkspace } from '../../workspaces/api';
import { openFormPanel } from '../../../components/panels/panels';
import { memberOrRelation, memberOrRelationKey, memberRelationOptions, personKey, ME_KEY } from '../../../components/people/people-keys';
import { ActionButton } from '../../../components/actions/ActionButton';
import { itemSelectProps } from '../../../components/items/item-look';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';

import { Badge, Group, Progress, SegmentedControl, Select, Stack, Text, Tooltip } from '@mantine/core';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { MonthField } from '../../../components/inputs/MonthField';
import { AMOUNT_NOT_ZERO, categorySetKey, directionOf, EVERYDAY_CONTEXT, joinedKey, toCents, treasuryBudgetSchema, type TreasuryBudgetInput } from '@ordo/shared';
import { ChartPieSliceIcon, PencilSimpleIcon, PlusIcon, WarningIcon } from '@phosphor-icons/react';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { countOf } from '../../../lib/text';
import { DraftButton } from '../../../components/actions/DraftButton';
import { draftRowsAction, newDraftEntry } from '../../../components/actions/draft-entries';
import { useSetDraft } from '../../../hooks/use-set-draft';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useState, type ReactNode } from 'react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableMultiSelect, EditableNumber, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { parisToday, monthOfDay } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { ON_ERROR } from '../../../components/feedback/notify';
import { treasuryKey, useTreasuryBudgetMutations, useTreasuryBudgets, useTreasurySettings, type TreasuryBudget } from '../api';
import { budgetName, categoryOptions, categoryPaths, categorySetItems, categorySetPaths } from '../lib/categories';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { repeatLabel, useBudgetColumns, type KeyRow } from '../hooks/use-budget-columns';
import { monthText } from '../../../components/data-table/table/month-column';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { Comments } from '../../comments/components/Comments';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { archiveItemsAction, deleteItemsAction, duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { useCachedItem } from '../../../api/mutation';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { FormActions } from '../../../components/dialogs/FormActions';
import { meName, relationNoun } from '../../../components/people/people-options';
import { dateRangeProps, followBounds, formRange } from '../../../components/inputs/date-range';
import { DIRECTION_PLURALS } from '../lib/direction';
import { CountInput } from '../../../components/inputs/CountInput';
import { AMOUNT_START_FOOTER, BUDGET_OUTSIDE_START_FOOTER, BUDGET_REPORT_START_FOOTER } from '../lib/start-footers';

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
  /** At least one. */
  categoryIds: string[];
  /** Money out allowed, or money in expected: the sign of the amount saved. */
  direction: 'IN' | 'OUT';
  /** Positive as typed; signed by the direction when saved. */
  amount: number;
  repeatEvery: number | null;
  repeatUntil: string | null;
}

/**
 * Key of a row of the reports: for whom, context, set of categories.
 * @param {KeyRow} row Row.
 * @returns {string} Key.
 */
const budgetKeyOf = (row: KeyRow): string => joinedKey(row.memberId, row.relationId, row.contextId, categorySetKey(row.categoryIds));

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
  categoryIds: budget.categoryIds,
  direction: directionOf(budget.amount),
  amount: Math.abs(budget.amount),
  repeatEvery: budget.repeatEvery ?? null,
  repeatUntil: budget.repeatUntil ?? null,
});

/**
 * Changes of a budget as saved: « Moi » is no member at all (none); a budget of a single month ends with it; its amount
 * signed by its direction (sent when either changes: the values of the budget give both); the direction itself is no
 * field of the budget.
 * @param {Partial<BudgetValues>} changes Fields changed.
 * @param {string | undefined} meId Contributor of the app user.
 * @param {BudgetValues} [values] Values of the budget once changed (an amount changed in a cell, signed already, without). Optional.
 * @returns {Partial<TreasuryBudgetInput>} Changes saved.
 */
const budgetChanges = (changes: Partial<BudgetValues>, meId: string | undefined, values?: BudgetValues): Partial<TreasuryBudgetInput> => {
  const fields = Object.fromEntries(Object.entries(changes).filter(([field]) => field !== 'direction')) as Partial<TreasuryBudgetInput>;
  return {
    ...fields,
    ...(values && (changes.amount !== undefined || changes.direction !== undefined) && { amount: (values.direction === 'OUT' ? -1 : 1) * values.amount }),
    ...(changes.memberId !== undefined && { memberId: changes.memberId === meId ? null : changes.memberId }),
    ...(changes.repeatEvery === null && { repeatUntil: null }),
  };
};

/**
 * A whole budget as saved (a new one, a copy): its values signed by their direction (`budgetChanges`).
 * @param {BudgetValues} values Values.
 * @param {string | undefined} meId Contributor of the app user.
 * @returns {TreasuryBudgetInput} Budget.
 */
const budgetInput = (values: BudgetValues, meId: string | undefined): TreasuryBudgetInput => budgetChanges(values, meId, values) as TreasuryBudgetInput;

/**
 * Budgets of the data of a treasury query (those of the budgets of some months).
 * @param {unknown} data Data of a query.
 * @returns {readonly TreasuryBudget[] | undefined} Budgets, none for another query.
 */
const budgetsOf = (data: unknown) => (data && typeof data === 'object' && 'treasuryBudgets' in data ? (data as TreasuryBudgetsData).treasuryBudgets : undefined);

/** Data of the query of the budgets. */
type TreasuryBudgetsData = { treasuryBudgets: TreasuryBudget[] };

/**
 * Budget form: money out or in (the sign of its amount), month, member (none: me), context (none: everyday),
 * categories (at least one), amount, repetition. A new budget is a form with « Créer »; an existing one, its panel, saves each field as soon as it
 * changes, that field only (the amount and the number of months on leaving them, `useFieldSave`), the one of the cache
 * followed; archived, it is read only. Laid out by `DetailLayout`: its name in the header (fixed, the paths of its
 * categories as they are chosen); its direction, amount and categories in the main column, then its comments; the groups
 * « Bénéficiaires » (member or relation), « Classement » (context) and « Périodes » (month, repetition) on the side.
 * @param {{ budget?: TreasuryBudget, defaults?: Partial<BudgetValues>, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Form.
 */
function BudgetForm({ budget, defaults, draft = false, onDone }: { budget?: TreasuryBudget; defaults?: Partial<BudgetValues>; draft?: boolean; onDone: () => void }) {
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
      categoryIds: budget?.categoryIds ?? [],
      direction: budget ? directionOf(budget.amount) : 'OUT',
      amount: Math.abs(budget?.amount ?? 0),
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
    save: budget ? (changes) => update.mutateAsync({ id: budget.id, input: budgetChanges(changes, me?.id, { ...base.getValues(), ...changes }) }) : null,
    schema: treasuryBudgetSchema,
    saved: current && budgetValues(current),
    onBlur: ['amount', 'repeatEvery'],
    readOnly,
  });
  const values = form.values;
  const months = dateRangeProps(formRange(form, 'month', 'repeatUntil'), { month: true });
  // Kept apart from the months: « every 12 months » chosen as such stays so while edited.
  const [repeatMode, setRepeatMode] = useState(() => {
    const every = budget ? budget.repeatEvery : 1;
    return !every ? 'ONCE' : every === 12 ? 'YEAR' : 'MONTHS';
  });
  const direction = values.direction;
  const createCategory = useCategoryCreator(categories);

  return (
    // A new budget only: an existing one is saved field by field (Enter saves the amount typed).
    <form noValidate onSubmit={form.onSubmit((input) => create.mutate({ ...budgetInput(input, me?.id), draft }, formCallbacks(form, 'Budget créé.', onDone)))}>
      <DetailLayout
        status={current && <DraftButton kind="TREASURY_BUDGET" item={{ id: current.id, label: budgetName(categoryPaths(categories), current.categoryIds), draft: current.draft }} type="Budget" readOnly={readOnly} />}
        title={budgetName(categoryPaths(categories), values.categoryIds)}
        readOnly={readOnly}
        saving={budget && !readOnly ? saving : undefined}
        main={
          <>
            <SegmentedControl
              fullWidth
              aria-label="Sens du budget"
              data={[
                { value: 'OUT', label: DIRECTION_PLURALS.OUT },
                { value: 'IN', label: DIRECTION_PLURALS.IN },
              ]}
              value={direction}
              // The amount changes its sign (saved at once, the amount only); without an amount yet, nothing is sent (the
              // amount typed then is signed by it).
              onChange={(value) => {
                form.setFieldValue('direction', value as 'OUT' | 'IN');
                if (values.amount) commit(['direction']);
              }}
            />
            {/* Typed positive, saved signed by the direction. */}
            <AmountInput label={direction === 'OUT' ? 'Sorties prévues' : 'Entrées prévues'} required min={0} prefix={direction === 'OUT' ? '− ' : '+ '} {...form.getInputProps('amount')} />
            <BatchMultiSelect
              label="Catégories"
              required
              searchable
              onCreate={createCategory}
              {...treeSelectProps(categoryOptions(categories, undefined, budget?.categoryIds))}
              nothingFoundMessage="Aucune catégorie : tapez un libellé pour la créer"
              description="Le budget compte les mouvements qui ont exactement ces catégories (ni plus, ni moins) ; pas ceux de leurs sous-catégories."
              {...form.getInputProps('categoryIds')}
            />
          </>
        }
        comments={
          budget && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target="BUDGET" id={budget.id} title={null} readOnly={readOnly} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.beneficiaries}>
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
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.ranking}>
              <Select
                label="Contexte"
                placeholder={EVERYDAY_CONTEXT}
                clearable
                {...itemSelectProps(settings?.treasuryContexts ?? [], form.values.contextId, undefined, budget?.contextId)}
                {...form.getInputProps('contextId')}
              />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.periods}>
              <MonthField label={values.repeatEvery ? 'À partir de' : 'Mois'} required {...months.start} />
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
                <CountInput
                  label="Tous les"
                  suffix=" mois"
                  min={1}
                  max={24}
                  value={values.repeatEvery ?? 1}
                  onChange={(value) => form.setFieldValue('repeatEvery', value)}
                  onBlur={() => commit(['repeatEvery'])}
                  error={form.errors.repeatEvery}
                />
              )}
              {values.repeatEvery && <MonthField label="Jusqu’à" placeholder="Sans fin" clearable {...months.end} />}
            </PanelGroup>
          </>
        }
        footer={!budget && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
      />
    </form>
  );
}

// A budget changed, or the values of a new one.
type Dialog = { budget?: TreasuryBudget; defaults?: Partial<BudgetValues>; draft?: boolean };

/** No budget yet. */
const NO_BUDGETS: TreasuryBudget[] = [];

/**
 * Budgets: those of a month compared with its actual and forecast movements, net (what is spent, or received, and
 * what is left), what is out of budget (no budget for its member, context and categories), and the budgets defined.
 * A movement without lines is mine, a budget without member is mine; a budget counts the movements having exactly its
 * categories (neither more nor fewer, not those of their sub-categories): each in one budget at most. Archived budgets are hidden unless the view includes them, read
 * only, and do not count (their movements are out of budget).
 * @returns {JSX.Element} Panel.
 */
export function BudgetsPanel() {
  const { perso } = useActiveWorkspace();
  const [month, setMonth] = useState(() => monthOfDay(parisToday()));
  const { data, isPending } = useTreasuryBudgets(month, month);
  const { data: settings } = useTreasurySettings();
  const { remove, create, update } = useTreasuryBudgetMutations();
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
  const setDraft = useSetDraft('TREASURY_BUDGET');

  /**
   * Saves the fields of a budget changed in their cells, those only (its repetitions follow, as from its form).
   * @param {TreasuryBudget} budget Budget.
   * @param {Partial<BudgetValues>} change Change.
   * @returns {void}
   */
  const saveBudget = (budget: TreasuryBudget, change: Partial<BudgetValues>) => update.mutate({ id: budget.id, input: budgetChanges(change, undefined) }, ON_ERROR);
  const categories = settings?.treasuryCategories ?? [];
  const { reportColumns, outsideColumns, definedColumns, paths, memberName, me, contextName, relationName, leftOf, usedRatio, whoKey, whoChoices } = useBudgetColumns(data?.treasuryBudgets ?? NO_BUDGETS);
  const rows = data?.treasuryBudgetReport ?? [];
  const budgeted = rows.filter((row) => row.budgeted);
  const outside = rows.filter((row) => !row.budgeted);
  /**
   * Opens the form of a new or changed budget.
   * @param {Dialog} dialog Budget changed, or the values of a new one.
   * @returns {void}
   */
  const openBudget = (dialog: Dialog) =>
    openFormPanel(dialog.budget ? 'Modifier le budget' : draftTitle('Nouveau budget', dialog.draft), (close) => (
      <BudgetForm budget={dialog.budget} defaults={dialog.defaults} draft={dialog.draft} onDone={close} />
    ));

  /**
   * Name of a budget: the paths of its categories.
   * @param {TreasuryBudget} budget Budget.
   * @returns {string} Name.
   */
  const nameOf = (budget: TreasuryBudget) => budgetName(paths, budget.categoryIds);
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
    category: row.categoryIds.length ? (
      <StackedLines lines={categorySetPaths(paths, row.categoryIds)} />
    ) : (
      <Text c="dimmed">Sans catégorie</Text>
    ),
  });
  const reportView = useDataView({
    tableKey: 'treasury-budget-report',
    title: `Budgets de ${monthLabel(month)}`,
    rows: budgeted,
    columns: reportColumns,
    startFooter: BUDGET_REPORT_START_FOOTER,
  });
  const outsideView = useDataView({
    tableKey: 'treasury-budget-outside',
    title: `Hors budget de ${monthLabel(month)}`,
    rows: outside,
    columns: outsideColumns,
    startFooter: BUDGET_OUTSIDE_START_FOOTER,
  });
  const definedView = useDataView({
    tableKey: 'treasury-budgets',
    getKey: (budget: TreasuryBudget) => budget.id,
    title: 'Budgets',
    rows: data?.treasuryBudgets ?? [],
    archived: (budget) => budget.archived,
    columns: definedColumns,
    startFooter: AMOUNT_START_FOOTER,
  });

  // Archived budgets are read only.
  const cellLabelOf = bulkCellLabels(definedView, (budget: TreasuryBudget) => nameOf(budget));
  const bulk = bulkSaver<TreasuryBudget, Partial<BudgetValues>>(definedView, (budget, change) => !budget.archived && Object.keys(change).length > 0 && saveBudget(budget, change));

  return (
    <Stack gap="md">
      <MonthField aria-label="Mois" value={`${month}-01`} onChange={(value) => value && setMonth(monthOfDay(value))} w={200} />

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
              const left = leftOf(row);
              const ratio = usedRatio(row) * 100;
              const actualRatio = row.budget ? (row.actual / row.budget) * 100 : 0;
              // Money in beyond its budget is good news; money out beyond it is not.
              const income = row.budget > 0;
              const over = ratio > 100;
              const barColor = income ? (ratio >= 100 ? 'green' : 'blue') : ratio > 100 ? 'red' : ratio > 80 ? 'orange' : 'blue';
              return {
                ...keyContent(row),
                budget: <SignedAmount inherit value={row.budget} />,
                actual: <SignedAmount inherit value={row.actual} />,
                forecast: row.forecast ? (
                  <SignedAmount inherit value={row.forecast} />
                ) : (
                  <Text span inherit c="dimmed">
                    —
                  </Text>
                ),
                // What is left, signed as the budget; an overrun the other way (and by the bar).
                left: <SignedAmount inherit value={left} />,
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
              actual: signedText(row.actual),
              forecast: (
                <Text span inherit c="dimmed">
                  {row.forecast ? signedText(row.forecast) : '—'}
                </Text>
              ),
            })}
            actions={(row) => (
              <RowActions
                about="ces mouvements"
                primary={
                  // A budget needs categories and an amount: none for a net of zero.
                  row.categoryIds.length > 0 &&
                  toCents(row.actual + row.forecast) !== 0 && {
                    label: 'Créer le budget',
                    icon: <PlusIcon aria-hidden />,
                    onClick: () =>
                      openBudget({
                        defaults: {
                          month,
                          memberId: row.memberId === me?.id ? null : (row.memberId ?? null),
                          relationId: row.relationId ?? null,
                          contextId: row.contextId ?? null,
                          categoryIds: row.categoryIds,
                          direction: directionOf(row.actual + row.forecast),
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
        <DataTable
          view={definedView}
          // Its skeleton while the budgets load, not « Aucun budget. ».
          loading={isPending && !data}
          bar={{
            // A new budget: in the bar of the budgets defined, where they are listed (the month shown prefilled).
            actions: (
              <ActionButton
                icon={<PlusIcon aria-hidden />}
                onClick={() => openBudget({ defaults: { month } })}
                menu={[newDraftEntry(() => openBudget({ defaults: { month }, draft: true }))]}
                disabled={!categories.length}
              >
                Nouveau budget
              </ActionButton>
            ),
          }}
          empty={<EmptyState compact message="Aucun budget." />}
          selectionLabel={(count) => selectedLabel(count, ['budget', 'budgets'], false)}
          isArchived={(budget) => budget.archived}
          selectionActions={(rows, clear) => [
            draftRowsAction(rows, setDraft, { label: (count) => countOf(count, 'budget'), clear }),
            archiveItemsAction(rows, setArchived, { noun: 'budget', clear }),
            deleteBudgets(rows, clear),
          ]}
          verticalSpacing={4}
          getKey={(budget) => budget.id}
          cells={(budget) =>
            budget.archived
              ? {
                  // Read only.
                  ...keyContent(budget),
                  month: (
                    <Group gap={4} wrap="nowrap">
                      <Text size="sm">{monthText(budget.month)}</Text>
                      <ArchivedBadge size="xs" />
                    </Group>
                  ),
                  amount: signedText(budget.amount, fmt.price),
                  repeat: repeatLabel(budget.repeatEvery ?? null),
                  until: budget.repeatEvery ? (budget.repeatUntil ? monthText(budget.repeatUntil) : 'Sans fin') : monthText(budget.month),
                }
              : {
                  month: (
                    <Group gap={4} wrap="nowrap">
                      <MonthCell
                        value={budget.month}
                        label={cellLabelOf('month', budget, 'Premier mois')}
                        // A first month set after the last one moves the last one to it.
                        onSave={(month) => month && bulk('month')(budget, (row) => ({ month, repeatUntil: followBounds([row.month, row.repeatUntil ?? null], 'start', month)[1] }))}
                      />
                      {budget.draft && <DraftBadge size="xs" />}
                    </Group>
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
                      {monthText(budget.month)}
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
                    <EditableMultiSelect
                      value={budget.categoryIds}
                      label={cellLabelOf('category', budget, 'Catégories')}
                      items={categorySetItems(paths, budget.categoryIds)}
                      {...treeSelectProps(categoryOptions(categories, undefined, budget.categoryIds))}
                      nothingFoundMessage="Aucune catégorie (ajoutez-en dans les paramètres)"
                      // On a selection: the categories added are added to each budget, those removed removed (a budget keeps one at least).
                      onSave={(categoryIds) =>
                        bulk('category')(budget, (row) => {
                          const next = applyDiff(row.categoryIds, budget.categoryIds, categoryIds);
                          return next.length ? { categoryIds: next } : {};
                        })
                      }
                    />
                  ),
                  // Money out budgeted below zero, money in above: typed signed.
                  amount: (
                    <EditableNumber
                      amount
                      signed
                      value={budget.amount}
                      label={cellLabelOf('amount', budget, 'Montant')}
                      validate={(amount) => (amount !== 0 ? null : AMOUNT_NOT_ZERO)}
                      onSave={(amount) => amount !== null && bulk('amount')(budget, { amount })}
                    />
                  ),
                }
          }
          actions={(budget) => {
            const archiveItem = archiveEntry({ archived: budget.archived, draft: budget.draft, type: 'Budget', label: nameOf(budget) }, setArchived, budget.id);
            return (
              <RowActions
                about="le budget"
                primary={budget.archived ? undefined : { label: 'Modifier (et ses répétitions)', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openBudget({ budget }) }}
                items={[
                  // A new budget with its values, saved at once, then its form opens.
                  !budget.archived &&
                    rowMenuEntry(
                      duplicateRowsAction([budget], {
                        // The copy of a draft is a draft.
                        duplicate: (source) => create.mutateAsync({ ...budgetInput(budgetValues(source), undefined), draft: source.draft }),
                        done: 'Budget dupliqué.',
                        // The copy as saved, given back by the API.
                        open: (copy) => openBudget({ budget: copy }),
                      }),
                    ),
                  archiveItem,
                  rowMenuEntry(deleteBudgets([budget])),
                ]}
              />
            );
          }}
        />
      </SettingsSection>
    </Stack>
  );
}
