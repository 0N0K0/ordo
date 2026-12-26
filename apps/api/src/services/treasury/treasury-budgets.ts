import { deletingFilterValues } from '../workspaces/saved-filters';
import {
  type BudgetChartKind,
  budgetMonths,
  categorySetKey,
  directionOf,
  formatDay,
  forecastOccurrences,
  joinedKey,
  lastDayOfMonth,
  monthOfDate,
  monthOfDay,
  parseDay,
  parseOptionalDay,
  splitParts,
  type TreasuryBudgetInput,
  type TreasuryDirection,
  treasuryBudgetSchema,
} from '@ordo/shared';
import { prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import { invoiceCategories } from '../accounting/company';
import { parisToday } from '../../today';
import type { TreasuryBudget } from '../../generated/prisma/client';
import { orNotFound, parseInput } from '../../graphql/errors';
import { assertContextsActive } from './treasury-contexts';
import { treasuryProjection } from './treasury';
import { occurringForecast, REALIZATIONS } from './treasury-occurrences';
import { assertExists, deleteOrNotFound } from '../core/lookup';
import { assertActive, refuseArchived } from '../core/archive';
import { NOT_DRAFT } from '../core/drafts';
import { CATEGORY_ID, categoryIdsOf, linkRows, relinkRows } from '../core/relations';
import { checkedPatch, patchGives } from '../core/patch';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { BY_POSITION } from '../core/ordering';
import { PERSON_WORDS } from '../people/members';

/** Key of a budget or of what it compares with: member or relation, context (null: everyday), set of categories. */
interface Key {
  /** Null for a relation. */
  memberId: string | null;
  relationId: string | null;
  contextId: string | null;
  /** A set: the same categories in any order make the same key (`categorySetKey`); none for a movement without any. */
  categoryIds: string[];
}

/** A row of the comparison: a budget and what was spent (or received) in it, or what is out of budget. */
export interface BudgetReportRow extends Key {
  /** YYYY-MM. */
  month: string;
  /** Signed, in cents: negative for money out allowed, positive for money in expected (0 out of budget). */
  budget: number;
  /** Signed sums of the actual and forecast movements, in cents. */
  actual: number;
  forecast: number;
  /** False: no budget covers it (out of budget). */
  budgeted: boolean;
}

/** Whether a change gives one of some fields of a budget: what is checked again only then. */
type BudgetTouches = (...fields: (keyof TreasuryBudgetInput)[]) => boolean;

/** A stored budget with the ids of its categories. */
type StoredBudget = TreasuryBudget & { categories: { categoryId: string }[] };

/**
 * Validated budget data, from a budget checked by its schema: its columns, and its categories apart. An archived
 * category, relation or context is refused unless it is the budget's already; what is read of the database to check a
 * field is read only when the change gives it.
 * @param {ReturnType<typeof treasuryBudgetSchema.parse>} budget Budget, checked by its schema.
 * @param {StoredBudget | null} previous Budget changed, or null for a new one.
 * @param {BudgetTouches} [touches] Fields the change gives. Optional. Default = every field (a new budget).
 * @returns {Promise<object>} Data.
 */
async function budgetData(budget: ReturnType<typeof treasuryBudgetSchema.parse>, previous: StoredBudget | null, touches: BudgetTouches = () => true) {
  const keep = previous && categoryIdsOf(previous.categories);
  if (touches('categoryIds')) await usableCategoryIds('TREASURY', budget.categoryIds, { keep, field: 'categoryIds', missingField: 'categoryIds' });
  if (touches('memberId')) await assertExists(prisma.contributor, budget.memberId, PERSON_WORDS.member);
  if (touches('relationId')) await assertActive(prisma.treasuryRelation, budget.relationId, 'Relation', { keep: previous?.relationId, field: 'relationId' });
  if (touches('contextId')) await assertContextsActive([budget.contextId], { keep: previous?.contextId, field: 'contextId' });
  return {
    month: parseDay(`${budget.month}-01`),
    memberId: budget.relationId ? null : budget.memberId,
    relationId: budget.relationId ?? null,
    contextId: budget.contextId,
    categoryIds: budget.categoryIds,
    amount: toDecimal(budget.amount),
    repeatEvery: budget.repeatEvery,
    repeatUntil: parseOptionalDay(budget.repeatEvery && budget.repeatUntil ? `${budget.repeatUntil}-01` : null),
  };
}

/**
 * Creates a budget, active or a draft (checked the same).
 * @param {TreasuryBudgetInput} input Budget.
 * @param {boolean} [draft] Created as a draft. Optional. Default = active.
 * @returns {Promise<TreasuryBudget>} Budget.
 */
export async function createBudget(input: TreasuryBudgetInput, draft = false): Promise<TreasuryBudget> {
  const { categoryIds, ...data } = await budgetData(parseInput(treasuryBudgetSchema, input), null);
  return prisma.treasuryBudget.create({ data: { ...data, draft, categories: linkRows('categoryId', categoryIds) } });
}

/**
 * Changes some fields of a budget and of all its repetitions (`undefined`: unchanged), checked as the whole budget;
 * only the columns of the fields given written (its member and relation together, its repetition and its end
 * together).
 * @param {string} id Budget.
 * @param {Partial<TreasuryBudgetInput>} changes Fields given.
 * @returns {Promise<TreasuryBudget>} Budget.
 */
export async function updateBudget(id: string, changes: Partial<TreasuryBudgetInput>): Promise<TreasuryBudget> {
  const previous = await orNotFound(prisma.treasuryBudget.findUnique({ where: { id }, include: { categories: CATEGORY_ID } }), 'Budget');
  refuseArchived(previous);
  const stored = {
    month: monthOfDate(previous.month),
    memberId: previous.memberId,
    relationId: previous.relationId,
    contextId: previous.contextId,
    categoryIds: categoryIdsOf(previous.categories),
    amount: fromDecimal(previous.amount),
    repeatEvery: previous.repeatEvery,
    repeatUntil: previous.repeatUntil ? monthOfDate(previous.repeatUntil) : null,
  };
  const { values } = checkedPatch(treasuryBudgetSchema, stored, changes);
  const touches: BudgetTouches = (...fields) => patchGives(changes, fields);
  const data = await budgetData(values, previous, touches);
  return prisma.treasuryBudget.update({
    where: { id },
    data: {
      month: touches('month') ? data.month : undefined,
      ...(touches('memberId', 'relationId') && { memberId: data.memberId, relationId: data.relationId }),
      contextId: touches('contextId') ? data.contextId : undefined,
      categories: touches('categoryIds') ? relinkRows('categoryId', data.categoryIds) : undefined,
      amount: touches('amount') ? data.amount : undefined,
      ...(touches('repeatEvery', 'repeatUntil') && { repeatEvery: data.repeatEvery, repeatUntil: data.repeatUntil }),
    },
  });
}

/**
 * Deletes a budget and its repetitions.
 * @param {string} id Budget.
 * @returns {Promise<void>}
 */
export async function deleteBudget(id: string): Promise<void> {
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.treasuryBudget.deleteMany({ where: { id } }), 'Budget'));
}

/**
 * Budgets of a range of months compared with the actual and forecast movements (loans left out): each line of a split
 * entry (for its relation, or its member; a line without either is the app user's, in its context), what the lines
 * leave (the app user's, everyday spending) and a whole entry without lines (the app user's, in its context), counts in full, signed (money in and out together,
 * net), in the budget of its month, member, context and exact set of categories (in any order; a superset, a subset
 * or a sub-category is another set): in at most one budget, so the rows add up; without one, it is out of budget,
 * under its own set of categories. What is expected of the
 * invoices and credit notes counts as forecast in the categories set for them (invoicing settings). A month before the
 * current one has its actual movements only: what was still expected then (a forecast not realized) no longer counts;
 * the current month and the following ones have their actual and forecast movements. Archived budgets
 * are left out (their movements are out of budget); archived movements count (real money).
 * @param {string} from First month (YYYY-MM).
 * @param {string} to Last month (YYYY-MM).
 * @param {string | null} meId Contributor of the app user.
 * @param {string} [today] Today in Paris. Optional. Default = today.
 * @returns {Promise<BudgetReportRow[]>} Rows: budgets first, then what is out of budget.
 */
export async function budgetReport(from: string, to: string, meId: string | null, today: string = parisToday()): Promise<BudgetReportRow[]> {
  return (await budgetComparison(from, to, meId, today)).rows;
}

/** A part of a movement as the budgets count it, each once: its month, beneficiary, context, signed amount. */
interface BudgetPart {
  month: string;
  memberId: string | null;
  relationId: string | null;
  contextId: string | null;
  /** Signed, in cents. */
  amount: number;
  kind: 'actual' | 'forecast';
  /** False: no budget covers it (out of budget). */
  budgeted: boolean;
}

/**
 * Rows of the budget report (`budgetReport`), and every part of a movement it counts, each once.
 * @param {string} from First month (YYYY-MM).
 * @param {string} to Last month (YYYY-MM).
 * @param {string | null} meId Contributor of the app user.
 * @param {string} today Today in Paris.
 * @returns {Promise<{ rows: BudgetReportRow[], parts: BudgetPart[] }>} Rows (budgets first, then what is out of budget) and parts.
 */
async function budgetComparison(from: string, to: string, meId: string | null, today: string): Promise<{ rows: BudgetReportRow[]; parts: BudgetPart[] }> {
  const me = meId ?? 'me';
  const current = monthOfDay(today);
  const parts: BudgetPart[] = [];
  // A budget archived or a draft is followed nowhere.
  const budgets = await prisma.treasuryBudget.findMany({ where: { archivedAt: null, ...NOT_DRAFT, month: { lte: parseDay(`${to}-01`) } }, include: { categories: CATEGORY_ID } });
  /**
   * Key of a month, a beneficiary, a context and a set of categories (in any order): a part counts in the budget of
   * the same key only.
   * @param {string} month YYYY-MM.
   * @param {Key} key Member, relation, context and categories.
   * @returns {string} Key.
   */
  const keyOf = (month: string, key: Key) => joinedKey(month, key.memberId, key.relationId, key.contextId, categorySetKey(key.categoryIds));
  /**
   * Who a budget or a line is for: its relation, or its member (the app user when none).
   * @param {{ memberId: string | null, relationId: string | null }} row Budget or line.
   * @returns {{ memberId: string | null, relationId: string | null }} Member or relation.
   */
  const whom = (row: { memberId: string | null; relationId: string | null }) => (row.relationId ? { memberId: null, relationId: row.relationId } : { memberId: row.memberId ?? me, relationId: null });

  const rows = new Map<string, BudgetReportRow>();
  for (const budget of budgets) {
    const months = budgetMonths({ month: monthOfDate(budget.month), repeatEvery: budget.repeatEvery, repeatUntil: budget.repeatUntil ? monthOfDate(budget.repeatUntil) : null }, from, to);
    for (const month of months) {
      const key = { ...whom(budget), contextId: budget.contextId, categoryIds: [...new Set(categoryIdsOf(budget.categories))].sort() };
      let row = rows.get(keyOf(month, key));
      if (!row) {
        row = { month, ...key, budget: 0, actual: 0, forecast: 0, budgeted: true };
        rows.set(keyOf(month, key), row);
      }
      row.budget += decimalCents(budget.amount);
    }
  }

  /**
   * Adds a part of a movement to the budget of its month, beneficiary, context and exact set of categories, or out of
   * budget under its own set (a superset, a subset or a sub-category is another set).
   * @param {string} day Day of the movement.
   * @param {Key} key Member, context and categories of the part.
   * @param {number} amount Signed amount, in cents.
   * @param {'actual' | 'forecast'} kind Actual or forecast.
   * @returns {void}
   */
  const add = (day: string, key: Key, amount: number, kind: 'actual' | 'forecast') => {
    const month = monthOfDay(day);
    // A line of its own day may fall out of the range (an entry of the range for purchases of the month before).
    if (!amount || month < from || month > to) return;
    // A month gone by has its actual movements only: what was still expected then no longer counts.
    if (kind === 'forecast' && month < current) return;
    const categoryIds = [...new Set(key.categoryIds)].sort();
    const row = rows.get(keyOf(month, key)) ?? { month, ...key, categoryIds, budget: 0, actual: 0, forecast: 0, budgeted: false };
    row[kind] += amount;
    rows.set(keyOf(month, key), row);
    parts.push({ month, memberId: key.memberId, relationId: key.relationId, contextId: key.contextId, amount, kind, budgeted: row.budgeted });
  };

  const first = parseDay(`${from}-01`);
  const last = parseDay(lastDayOfMonth(to));
  // A forecast that is a draft counts nowhere.
  const entries = await prisma.treasuryEntry.findMany({
    where: {
      ...NOT_DRAFT,
      OR: [
        { status: 'ACTUAL', date: { gte: first, lte: last } },
        // Actual entries out of the range with lines of their own day in it (deferred debit card).
        { status: 'ACTUAL', lines: { some: { date: { gte: first, lte: last } } } },
        { status: 'FORECAST', date: { lte: last } },
      ],
    },
    select: {
      status: true,
      date: true,
      amount: true,
      categories: CATEGORY_ID,
      contextId: true,
      recurrence: true,
      exceptions: true,
      ...REALIZATIONS,
      lines: { orderBy: BY_POSITION, include: { categories: CATEGORY_ID } },
    },
  });
  for (const entry of entries) {
    // A forecast: its occurrences still expected in the range (neither « annulées » nor realized, each at its own
    // amount when « modifiée »). Out of the range, an actual entry only counts by its lines of their own day (the
    // check of `add`).
    const lines = entry.lines.map((line) => ({ ...line, value: fromDecimal(line.value) }));
    // Of a forecast, the parts of its occurrences not realized only.
    const days =
      entry.status === 'FORECAST'
        ? forecastOccurrences(occurringForecast(entry), `${from}-01`, lastDayOfMonth(to))
        : [{ date: formatDay(entry.date), pending: splitParts(fromDecimal(entry.amount), lines) }];
    const kind = entry.status === 'ACTUAL' ? 'actual' : 'forecast';
    for (const { date: day, pending } of days) {
      const remainder = pending.rest;
      // A line of its own day (a purchase paid by a deferred debit card) counts that day.
      // A loan is no spending: out of the budgets.
      lines.forEach(
        (line, index) =>
          !line.loan && add(line.date && kind === 'actual' ? formatDay(line.date) : day, { ...whom(line), contextId: line.contextId, categoryIds: categoryIdsOf(line.categories) }, pending.lines[index] ?? 0, kind),
      );
      // What the lines leave: the app user's, without context (everyday spending); the whole entry: the app user's, in
      // its own context. A context is only ever chosen by the user: none counts as everyday spending.
      add(day, { memberId: me, relationId: null, contextId: lines.length ? null : entry.contextId, categoryIds: lines.length ? [] : categoryIdsOf(entry.categories) }, remainder, kind);
    }
  }
  // What is expected of the invoices (due on final and imported ones, coming recurring ones) and credit notes, in
  // the categories set for them: forecast of the app user, without context (overdue: today).
  const company = await invoiceCategories();
  if (today <= lastDayOfMonth(to)) {
    const { items } = await treasuryProjection(today, today, lastDayOfMonth(to));
    for (const item of items) {
      // Entries are read above; the debit of a card never counts (its movements do, on their days).
      if (item.kind === 'FORECAST' || item.kind === 'ACTUAL' || item.kind === 'CARD_DEBIT') continue;
      const categoryIds = item.amount < 0 ? company.creditNoteCategoryIds : company.invoiceCategoryIds;
      add(item.date, { memberId: me, relationId: null, contextId: null, categoryIds }, item.amount, 'forecast');
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.month.localeCompare(b.month) || Number(b.budgeted) - Number(a.budgeted)), parts };
}

/**
 * First month counted by the budget charts over a whole period: that of the first budget (neither archived nor a draft),
 * entry or line of its own day (not of a draft), the last month asked when there is none.
 * @param {string} to Last month (YYYY-MM).
 * @returns {Promise<string>} Month (YYYY-MM).
 */
async function firstBudgetMonth(to: string): Promise<string> {
  const [budget, entry, line] = await Promise.all([
    prisma.treasuryBudget.findFirst({ where: { archivedAt: null, ...NOT_DRAFT }, orderBy: { month: 'asc' }, select: { month: true } }),
    prisma.treasuryEntry.findFirst({ where: NOT_DRAFT, orderBy: { date: 'asc' }, select: { date: true } }),
    prisma.treasuryEntryLine.findFirst({ where: { date: { not: null }, entry: NOT_DRAFT }, orderBy: { date: 'asc' }, select: { date: true } }),
  ]);
  const months = [budget?.month, entry?.date, line?.date].flatMap((date) => (date ? [monthOfDate(date)] : []));
  return months.length ? months.reduce((first, month) => (month < first ? month : first), to) : to;
}

/** A row of the budget charts: a budget of a month, what no budget covers, or the total of a month. */
export interface BudgetChartRow extends Key {
  kind: BudgetChartKind;
  /** YYYY-MM. */
  month: string;
  /** Money in or out: the sign of the budget (a part it counts goes with it); of the part for what is out of budget. */
  direction: TreasuryDirection;
  /** Signed sums, in cents, as in the report. */
  budget: number;
  actual: number;
  forecast: number;
}

/**
 * Rows of the budget charts over a range of months, from the budget report (same budgets, same parts, same matching
 * rule, the same months gone by without forecast): each budget row of the report (its direction: the sign of its
 * budget, the parts it counts with it, a refund lowering the spending), what no budget covers by beneficiary, context
 * and direction (the sign of each part), and the totals of each month by beneficiary, context and direction: the
 * budgets of that direction and what is out of budget in it, every budget and every part once (loans left out as in
 * the report).
 * @param {string | null} from First month (YYYY-MM); null: the first month of a budget or a movement (a whole period).
 * @param {string} to Last month (YYYY-MM).
 * @param {string | null} meId Contributor of the app user.
 * @param {string} [today] Today in Paris. Optional. Default = today.
 * @returns {Promise<BudgetChartRow[]>} Rows: budgets, then out of budget, then totals.
 */
export async function budgetChart(from: string | null, to: string, meId: string | null, today: string = parisToday()): Promise<BudgetChartRow[]> {
  const { rows, parts } = await budgetComparison(from ?? (await firstBudgetMonth(to)), to, meId, today);
  const budgets: BudgetChartRow[] = rows
    .filter((row) => row.budgeted)
    .map((row) => ({
      kind: 'BUDGET',
      month: row.month,
      memberId: row.memberId,
      relationId: row.relationId,
      contextId: row.contextId,
      categoryIds: row.categoryIds,
      direction: directionOf(row.budget),
      budget: row.budget,
      actual: row.actual,
      forecast: row.forecast,
    }));
  const grouped = new Map<string, BudgetChartRow>();
  /**
   * Row of a kind, month, beneficiary, context and direction, created empty when missing.
   * @param {BudgetChartKind} kind Out of budget or total.
   * @param {Omit<BudgetChartRow, 'kind' | 'categoryIds' | 'budget' | 'actual' | 'forecast'>} place Month, beneficiary, context, direction.
   * @returns {BudgetChartRow} Row.
   */
  const rowAt = (kind: BudgetChartKind, place: Omit<BudgetChartRow, 'kind' | 'categoryIds' | 'budget' | 'actual' | 'forecast'>) => {
    const key = joinedKey(kind, place.month, place.memberId, place.relationId, place.contextId, place.direction);
    let row = grouped.get(key);
    if (!row) {
      row = { kind, ...place, categoryIds: [], budget: 0, actual: 0, forecast: 0 };
      grouped.set(key, row);
    }
    return row;
  };
  // Out of budget: each part in its own direction (its sign).
  for (const part of parts.filter((item) => !item.budgeted)) {
    rowAt('OUTSIDE', { month: part.month, memberId: part.memberId, relationId: part.relationId, contextId: part.contextId, direction: directionOf(part.amount) })[part.kind] += part.amount;
  }
  // Totals: the budgets of a direction (a budgeted part in the direction of its budget) and what is out of budget in it.
  for (const row of [...budgets, ...grouped.values()]) {
    const total = rowAt('TOTAL', { month: row.month, memberId: row.memberId, relationId: row.relationId, contextId: row.contextId, direction: row.direction });
    total.budget += row.budget;
    total.actual += row.actual;
    total.forecast += row.forecast;
  }
  const order: Record<BudgetChartKind, number> = { BUDGET: 0, OUTSIDE: 1, TOTAL: 2 };
  return [...budgets, ...[...grouped.values()].sort((a, b) => order[a.kind] - order[b.kind] || a.month.localeCompare(b.month))];
}
