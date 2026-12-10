import { categorySetKey, type ChartConfig, type ChartGroupDimension, type ChartMeasure, joinedKey, mapById, round2, type WeekSpan } from '@ordo/shared';
import { collator } from '../../../lib/text';
import type { BudgetChartRow, TreasuryCategory, TreasuryContext, TreasuryMember, TreasuryRelation } from '../../treasury/api';
import { categoryPaths, categorySetPaths } from '../../treasury/lib/categories';
import { aggregate, none, periodRange, type ChartData, type ChartRecord, type Key } from './aggregate';
import { contextKeys, directionKeys, personKeys } from './finance-records';

/** Value of the field « Budget » of what no budget covers. */
export const OUTSIDE_BUDGET = 'Hors budget';

/** Value of the field « Budget » of the totals: every budget and every movement counted once. */
export const GLOBAL_BUDGET = 'Global';

/**
 * Data of a chart of the budgets, from the rows the API gives (`useTreasuryBudgetChart`): the months whose first day is
 * in the period, on any axis, of the direction chosen (`treasury.direction`, all by default). By budget (axis or series), each budget (its categories, and its beneficiary and context
 * where budgets of the same set differ by them), « Hors budget » and « Global »; otherwise the
 * totals only (every budget and every part of a movement once). Amounts read naturally: split by direction (axis or
 * series « Entrée / sortie »), money out is positive like money in; a budget shown by itself is positive too (it has
 * one direction); what mixes both (« Hors budget », « Global », the totals) stays net, money out negative. Écart =
 * actual + forecast − budget; Consommé = (actual + forecast) / budget in percent, of the sums of each value of the axis.
 * @param {object} input Input.
 * @param {BudgetChartRow[]} input.rows Rows of the budget charts.
 * @param {TreasuryCategory[]} input.categories Categories (names of the budgets).
 * @param {TreasuryMember[]} input.members Members of the team or household.
 * @param {TreasuryRelation[]} input.relations Relations.
 * @param {TreasuryContext[]} input.contexts Contexts.
 * @param {ChartConfig} input.config Configuration.
 * @param {string} input.today Today in Paris.
 * @param {WeekSpan} input.week Week of the workspace (`currentWeek`).
 * @returns {ChartData} Data.
 */
export function budgetChartData(input: {
  rows: readonly BudgetChartRow[];
  categories: TreasuryCategory[];
  members: TreasuryMember[];
  relations: TreasuryRelation[];
  contexts: TreasuryContext[];
  config: ChartConfig;
  today: string;
  week: WeekSpan;
}): ChartData {
  const { config, today, week } = input;
  const [from, to] = periodRange(config.period, today, week);
  // The direction chosen (« Sens » of the filters): money in or out only.
  const only = config.treasury.direction === 'all' ? null : config.treasury.direction === 'in' ? 'IN' : 'OUT';
  const inPeriod = input.rows.filter((row) => (!from || `${row.month}-01` >= from) && (!to || `${row.month}-01` < to) && (!only || row.direction === only));
  const byBudget = config.dimension === 'budget' || config.series === 'budget';
  // One direction at a time (split, or chosen): money out reads positive.
  const byDirection = config.dimension === 'direction' || config.series === 'direction' || only !== null;
  const rows = byBudget ? inPeriod : inPeriod.filter((row) => row.kind === 'TOTAL');

  const paths = categoryPaths(input.categories);
  const memberById = mapById(input.members);
  const relationById = mapById(input.relations);
  const contextById = mapById(input.contexts);
  /**
   * Key of a budget: its set of categories, beneficiary and context (two budgets of the same set for two people are two).
   * @param {BudgetChartRow} row Budget row.
   * @returns {string} Key.
   */
  const keyOf = (row: BudgetChartRow) => joinedKey(categorySetKey(row.categoryIds), row.memberId, row.relationId, row.contextId);
  const places = new Map(inPeriod.filter((row) => row.kind === 'BUDGET').map((row) => [keyOf(row), row]));
  const names = new Map<string, string>();
  for (const [key, row] of places) {
    // Budgets of the same set: named by their beneficiary, their context too, where they differ (« Courses · Léa »).
    const same = [...places.values()].filter((other) => categorySetKey(other.categoryIds) === categorySetKey(row.categoryIds));
    const person = (item: BudgetChartRow) => personKeys(item, memberById, relationById, 'Ancien membre')[0].label;
    const context = (item: BudgetChartRow) => contextKeys(item.contextId, contextById)[0].label;
    const differ = (name: (item: BudgetChartRow) => string) => new Set(same.map(name)).size > 1;
    const words = [categorySetPaths(paths, row.categoryIds).join(' + ') || 'Budget', ...(differ(person) ? [person(row)] : []), ...(differ(context) ? [context(row)] : [])];
    names.set(key, words.join(' · '));
  }
  // Budgets by name, then « Hors budget », then « Global ».
  const order = new Map([...names].sort((a, b) => collator.compare(a[1], b[1])).map(([key], index) => [key, index]));
  /**
   * Value of the field « Budget » of a row.
   * @param {BudgetChartRow} row Row.
   * @returns {Key[]} Value.
   */
  const budgetKeys = (row: BudgetChartRow): Key[] => {
    if (row.kind === 'OUTSIDE') return [{ key: 'outside', label: OUTSIDE_BUDGET, order: order.size, color: 'orange.6' }];
    if (row.kind === 'TOTAL') return [{ key: 'global', label: GLOBAL_BUDGET, order: order.size + 1, color: 'gray.6' }];
    const key = keyOf(row);
    return [{ key, label: names.get(key) ?? '', order: order.get(key) ?? 0 }];
  };
  const records: ChartRecord[] = rows.map((row) => {
    // Shown positive when it has one direction (split by direction, or a budget by itself); net otherwise.
    const sign = row.direction === 'OUT' && (byDirection || (byBudget && row.kind === 'BUDGET')) ? -1 : 1;
    const reached = row.actual + row.forecast;
    const values: Partial<Record<ChartMeasure, number>> = { budget: row.budget, actual: row.actual, forecast: row.forecast, gap: reached - row.budget, used: reached };
    return {
      day: () => `${row.month}-01`,
      keys: (dimension: ChartGroupDimension): Key[] => {
        if (dimension === 'budget') return budgetKeys(row);
        if (dimension === 'direction') return directionKeys(row.direction);
        if (dimension === 'member') return personKeys(row, memberById, relationById, 'Ancien membre');
        if (dimension === 'context') return contextKeys(row.contextId, contextById);
        return none('—');
      },
      value: (measure: ChartMeasure) => sign * (values[measure] ?? 0),
    };
  });
  const data = aggregate(records, config, today, week);
  data.taskCount = inPeriod.filter((row) => row.kind === 'BUDGET').length;
  if (config.measure !== 'used') return data;
  // Share used: of the sums of each value of the axis (and series), not a sum of shares.
  const budgets = aggregate(records, { ...config, measure: 'budget' }, today, week);
  return {
    ...data,
    rows: data.rows.map((row, index) => {
      const shares: Record<string, string | number | null> = { x: row.x };
      data.series.forEach((serie, rank) => {
        const budget = budgets.rows[index]?.[budgets.series[rank]?.name];
        const used = row[serie.name];
        shares[serie.name] = typeof budget === 'number' && budget !== 0 && typeof used === 'number' ? round2((used / budget) * 100) : null;
      });
      return shares;
    }),
    slices: [],
  };
}
