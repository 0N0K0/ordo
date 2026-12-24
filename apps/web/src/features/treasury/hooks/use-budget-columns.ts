import { draftColumn } from '../../../components/data-table/table/draft-column';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import { monthText } from '../../../components/data-table/table/month-column';
import { signedText } from '../../../components/money/signed-text';
import { memberOrRelationKey, personKey, ME_KEY } from '../../../components/people/people-keys';
import { meName, personName } from '../../../components/people/people-options';
import * as fmt from '../../../lib/format';
import { useCommentCounts } from '../../comments/api';
import { commentColumn } from '../../comments/components/comment-column';
import { useTreasurySettings, type BudgetReportRow, type TreasuryBudget } from '../api';
import { categoriesColumn, categoryPaths } from '../lib/categories';
import { contextColumn } from '../lib/contexts';

/** Key of a budget (or of a row of the report): for whom, context, categories (a set). */
export type KeyRow = { memberId?: string | null; relationId?: string | null; contextId?: string | null; categoryIds: string[] };

/**
 * Repetition of a budget, told in words.
 * @param {number | null} every Months between two of its months; none: that month only.
 * @returns {string} Text.
 */
export const repeatLabel = (every: number | null) => (!every ? 'Ce mois seulement' : every === 12 ? 'Tous les ans' : every === 1 ? 'Tous les mois' : `Tous les ${every} mois`);

/**
 * Columns of the tables of the budgets (the report of a month, what is out of budget, the budgets defined), with what
 * their cells also name (people, contexts, categories) and the comments of the budgets: in the budgets tab, and in the
 * settings of the treasury (no budget).
 * @param {readonly TreasuryBudget[]} budgets Budgets defined (their comments counted).
 * @returns {object} Columns of each table, and what their cells read.
 */
export function useBudgetColumns(budgets: readonly TreasuryBudget[]) {
  const { data: settings } = useTreasurySettings();
  const budgetComments = useCommentCounts(
    'BUDGET',
    budgets.map((budget) => budget.id),
  );
  return budgetColumns(settings, budgetComments);
}

/**
 * Columns of the budgets (see `useBudgetColumns`), from the settings of the treasury and the comments of the budgets.
 * @param {ReturnType<typeof useTreasurySettings>['data']} settings Settings of the treasury (none while they load).
 * @param {Map<string, number>} budgetComments Comments of the budgets.
 * @returns {object} Columns of each table, and what their cells read.
 */
export function budgetColumns(settings: ReturnType<typeof useTreasurySettings>['data'], budgetComments: Map<string, number>) {
  const categories = settings?.treasuryCategories ?? [];
  const paths = categoryPaths(categories);
  const memberName = new Map((settings?.treasuryMembers ?? []).map((member) => [member.id, personName(member)]));
  const me = settings?.treasuryMembers.find((member) => member.isMe);
  const contextName = new Map((settings?.treasuryContexts ?? []).map((item) => [item.id, item.label]));
  const relationName = new Map((settings?.treasuryRelations ?? []).map((relation) => [relation.id, relation.name]));
  // "Me" (no member nor relation), and the everyday context, in the filters: ME_KEY.
  const whoKey = (row: { memberId?: string | null; relationId?: string | null }) => memberOrRelationKey({ relationId: row.relationId, memberId: row.memberId !== me?.id ? row.memberId : null });
  const whoChoices = [
    { value: ME_KEY, label: meName(me) },
    ...(settings?.treasuryMembers ?? []).filter((member) => !member.isMe).map((member) => ({ value: personKey('member', member.id), label: member.name })),
    ...(settings?.treasuryRelations ?? []).map((relation) => ({ value: personKey('relation', relation.id), label: relation.name, archived: relation.archived })),
  ];
  /**
   * What is left of the budget of a row, signed as the budget: money out still allowed (negative), money in still
   * expected (positive); an overrun the other way.
   * @param {BudgetReportRow} row Row.
   * @returns {number} Signed amount.
   */
  const leftOf = (row: BudgetReportRow) => row.budget - row.actual - row.forecast;
  /**
   * Share of the budget of a row used (actual and forecast, net): 1 for all of it.
   * @param {BudgetReportRow} row Row.
   * @returns {number} Ratio (0 without budget).
   */
  const usedRatio = (row: BudgetReportRow) => (row.budget ? (row.actual + row.forecast) / row.budget : 0);
  /**
   * Who a budget is for, as shown and sorted: a relation, a member, else « Moi ».
   * @param {KeyRow} row Row.
   * @returns {string} Name.
   */
  const whoText = (row: KeyRow) => (row.relationId ? (relationName.get(row.relationId) ?? '') : row.memberId ? (memberName.get(row.memberId) ?? 'Ancien membre') : meName(me));
  /**
   * Columns of the key of a budget, sorted by their names.
   * @returns {DataColumn<R>[]} Columns.
   */
  const keyColumns = <R extends KeyRow>(): DataColumn<R>[] => [
    {
      id: 'who',
      bulk: true,
      // « Moi » without member nor relation, the everyday context without context: never empty.
      required: true,
      label: 'Bénéficiaire',
      size: 180,
      sortValue: whoText,
      text: whoText,
      filter: { kind: 'choice', value: (row) => whoKey(row) ?? ME_KEY, options: whoChoices },
      groupable: true,
    },
    contextColumn<R>(settings?.treasuryContexts ?? [], (row) => [row.contextId ?? null], { required: true }),
    categoriesColumn<R>(settings?.treasuryCategories ?? [], paths, (row) => row.categoryIds, { locked: true, size: 220 }),
  ];
  /**
   * Column of a signed amount of a row (money in « + », money out « − »), sorted, filtered and totalled by it.
   * @param {string} id Column id.
   * @param {string} label Name.
   * @param {(row: R) => number} value Signed amount of a row.
   * @param {Partial<DataColumn<R>>} [options] Fields of its own (its size, `bulk`…). Optional.
   * @returns {DataColumn<R>} Column.
   */
  const amountColumn = <R>(id: string, label: string, value: (row: R) => number, options: Partial<DataColumn<R>> = {}): DataColumn<R> => ({
    id,
    label,
    required: true,
    size: 130,
    numeric: true,
    sortValue: value,
    text: (row) => signedText(value(row)),
    filter: { kind: 'number', value },
    formatTotal: (total) => signedText(total),
    ...options,
  });
  const reportColumns: DataColumn<BudgetReportRow>[] = [
    ...keyColumns<BudgetReportRow>(),
    amountColumn<BudgetReportRow>('budget', 'Montant du budget', (row) => row.budget, { size: 140 }),
    // A part counts in one budget at most (its exact set of categories): every amount has its total.
    amountColumn<BudgetReportRow>('actual', 'Montant réel', (row) => row.actual),
    amountColumn<BudgetReportRow>('forecast', 'Montant prévu', (row) => row.forecast),
    amountColumn<BudgetReportRow>('left', 'Montant restant', leftOf, { size: 140 }),
    {
      id: 'progress',
      label: 'Avancement',
      size: 160,
      sortValue: usedRatio,
      text: (row) => fmt.percent(usedRatio(row) * 100, 0),
      filter: false,
    },
  ];
  const outsideColumns: DataColumn<BudgetReportRow>[] = [
    ...keyColumns<BudgetReportRow>(),
    amountColumn<BudgetReportRow>('actual', 'Montant réel', (row) => row.actual),
    amountColumn<BudgetReportRow>('forecast', 'Montant prévu', (row) => row.forecast),
  ];
  const definedColumns: DataColumn<TreasuryBudget>[] = [
    {
      id: 'month',
      bulk: true,
      required: true,
      label: 'À partir de',
      size: 150,
      sortValue: (budget: TreasuryBudget) => budget.month,
      text: (budget: TreasuryBudget) => monthText(budget.month),
      filter: { kind: 'date', value: (budget: TreasuryBudget) => `${budget.month}-01` },
    },
    // A draft counts in no total.
    amountColumn<TreasuryBudget>('amount', 'Montant', (budget) => budget.amount, { bulk: true, text: (budget) => signedText(budget.amount, fmt.price), totalValue: (budget) => (budget.draft ? null : budget.amount) }),
    ...keyColumns<TreasuryBudget>(),
    {
      id: 'repeat',
      bulk: true,
      required: true,
      label: 'Répétition',
      size: 170,
      sortValue: (budget) => budget.repeatEvery ?? 0,
      text: (budget) => repeatLabel(budget.repeatEvery ?? null),
      groupable: true,
    },
    {
      id: 'until',
      bulk: true,
      label: 'Jusqu’à',
      size: 150,
      sortValue: (budget) => (budget.repeatEvery ? (budget.repeatUntil ?? '9999-12') : budget.month),
      text: (budget) => (budget.repeatEvery ? (budget.repeatUntil ? monthText(budget.repeatUntil) : 'Sans fin') : monthText(budget.month)),
      filter: { kind: 'date', value: (budget) => (budget.repeatEvery ? (budget.repeatUntil ? `${budget.repeatUntil}-01` : null) : `${budget.month}-01`) },
    },
    commentColumn<TreasuryBudget>(budgetComments, (budget) => budget.id),
    draftColumn<TreasuryBudget>({ value: (budget) => budget.draft }),
  ];
  return { reportColumns, outsideColumns, definedColumns, paths, memberName, me, contextName, relationName, leftOf, usedRatio, whoKey, whoChoices };
}
