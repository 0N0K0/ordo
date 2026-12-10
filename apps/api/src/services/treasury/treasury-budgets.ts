import {
  budgetMonths,
  categorySetKey,
  coversCategories,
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
  treasuryBudgetSchema,
} from '@ordo/shared';
import { prisma } from '../../db';
import { invoiceCategories } from '../accounting/company';
import { parisToday } from '../../today';
import type { TreasuryBudget } from '../../generated/prisma/client';
import { orNotFound, parseInput } from '../../graphql/errors';
import { assertContextsActive } from './treasury-contexts';
import { occurringForecast, REALIZATIONS, treasuryProjection } from './treasury';
import { assertExists, deleteOrNotFound } from '../core/lookup';
import { activeIds, assertActive, refuseArchived } from '../core/archive';
import { connectIds, ID_ONLY, idsOf } from '../core/relations';
import { checkedPatch, patchGives } from '../core/patch';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { BY_POSITION } from '../core/ordering';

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
type StoredBudget = TreasuryBudget & { categories: { id: string }[] };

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
  const keep = previous && idsOf(previous.categories);
  if (touches('categoryIds')) await activeIds(prisma.treasuryCategory, budget.categoryIds, 'Catégorie', { keep, field: 'categoryIds', missingField: 'categoryIds' });
  if (touches('memberId')) await assertExists(prisma.contributor, budget.memberId, 'Membre');
  if (touches('relationId')) await assertActive(prisma.treasuryRelation, budget.relationId, 'Relation', { keep: previous?.relationId, field: 'relationId' });
  if (touches('contextId')) await assertContextsActive([budget.contextId], { keep: previous?.contextId, field: 'contextId' });
  return {
    month: parseDay(`${budget.month}-01`),
    memberId: budget.relationId ? null : budget.memberId,
    relationId: budget.relationId ?? null,
    contextId: budget.contextId,
    categories: connectIds(budget.categoryIds),
    amount: toDecimal(budget.amount),
    repeatEvery: budget.repeatEvery,
    repeatUntil: parseOptionalDay(budget.repeatEvery && budget.repeatUntil ? `${budget.repeatUntil}-01` : null),
  };
}

/**
 * Creates a budget.
 * @param {TreasuryBudgetInput} input Budget.
 * @returns {Promise<TreasuryBudget>} Budget.
 */
export async function createBudget(input: TreasuryBudgetInput): Promise<TreasuryBudget> {
  const { categories, ...data } = await budgetData(parseInput(treasuryBudgetSchema, input), null);
  return prisma.treasuryBudget.create({ data: { ...data, categories: { connect: categories } } });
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
  const previous = await orNotFound(prisma.treasuryBudget.findUnique({ where: { id }, include: { categories: ID_ONLY } }), 'Budget');
  refuseArchived(previous);
  const stored = {
    month: monthOfDate(previous.month),
    memberId: previous.memberId,
    relationId: previous.relationId,
    contextId: previous.contextId,
    categoryIds: idsOf(previous.categories),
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
      categories: touches('categoryIds') ? { set: data.categories } : undefined,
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
  await deleteOrNotFound(prisma.treasuryBudget.deleteMany({ where: { id } }), 'Budget');
}

/**
 * Budgets of a range of months compared with the actual and forecast movements (loans left out): each line of a split
 * entry (for its relation, or its member; a line without either is the app user's, in its context), what the lines
 * leave (the app user's, everyday spending) and a whole entry without lines (the app user's, in its context), counts in full, signed (money in and out together,
 * net), in every budget of its month, member and context whose categories it all has (others too: a sub-category does
 * not stand for its parent); in none, it is out of budget, under its own set of categories. What is expected of the
 * invoices and credit notes counts as forecast in the categories set for them (invoicing settings). Archived budgets
 * are left out (their movements are out of budget); archived movements count (real money).
 * @param {string} from First month (YYYY-MM).
 * @param {string} to Last month (YYYY-MM).
 * @param {string | null} meId Contributor of the app user.
 * @returns {Promise<BudgetReportRow[]>} Rows: budgets first, then what is out of budget.
 */
export async function budgetReport(from: string, to: string, meId: string | null, today: string = parisToday()): Promise<BudgetReportRow[]> {
  const me = meId ?? 'me';
  const budgets = await prisma.treasuryBudget.findMany({ where: { archivedAt: null, month: { lte: parseDay(`${to}-01`) } }, include: { categories: ID_ONLY } });
  /**
   * Key of a month and a beneficiary and context: where budgets are looked for.
   * @param {string} month YYYY-MM.
   * @param {Key} key Member, relation and context.
   * @returns {string} Key.
   */
  const placeOf = (month: string, key: Key) => joinedKey(month, key.memberId, key.relationId, key.contextId);
  const keyOf = (month: string, key: Key) => joinedKey(placeOf(month, key), categorySetKey(key.categoryIds));
  /**
   * Who a budget or a line is for: its relation, or its member (the app user when none).
   * @param {{ memberId: string | null, relationId: string | null }} row Budget or line.
   * @returns {{ memberId: string | null, relationId: string | null }} Member or relation.
   */
  const whom = (row: { memberId: string | null; relationId: string | null }) => (row.relationId ? { memberId: null, relationId: row.relationId } : { memberId: row.memberId ?? me, relationId: null });

  const rows = new Map<string, BudgetReportRow>();
  // Budget rows of each month, beneficiary and context.
  const budgetRows = new Map<string, BudgetReportRow[]>();
  for (const budget of budgets) {
    const months = budgetMonths({ month: monthOfDate(budget.month), repeatEvery: budget.repeatEvery, repeatUntil: budget.repeatUntil ? monthOfDate(budget.repeatUntil) : null }, from, to);
    for (const month of months) {
      const key = { ...whom(budget), contextId: budget.contextId, categoryIds: [...new Set(idsOf(budget.categories))].sort() };
      let row = rows.get(keyOf(month, key));
      if (!row) {
        row = { month, ...key, budget: 0, actual: 0, forecast: 0, budgeted: true };
        rows.set(keyOf(month, key), row);
        budgetRows.set(placeOf(month, key), [...(budgetRows.get(placeOf(month, key)) ?? []), row]);
      }
      row.budget += decimalCents(budget.amount);
    }
  }

  /**
   * Adds a part of a movement to every budget covering it (those whose categories it all has), or out of budget under
   * its own set of categories.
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
    const covering = (budgetRows.get(placeOf(month, key)) ?? []).filter((row) => coversCategories(key.categoryIds, row.categoryIds));
    for (const row of covering) row[kind] += amount;
    if (covering.length) return;
    const categoryIds = [...new Set(key.categoryIds)].sort();
    const row = rows.get(keyOf(month, key)) ?? { month, ...key, categoryIds, budget: 0, actual: 0, forecast: 0, budgeted: false };
    row[kind] += amount;
    rows.set(keyOf(month, key), row);
  };

  const first = parseDay(`${from}-01`);
  const last = parseDay(lastDayOfMonth(to));
  const entries = await prisma.treasuryEntry.findMany({
    where: {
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
      categories: ID_ONLY,
      contextId: true,
      recurrence: true,
      exceptions: true,
      ...REALIZATIONS,
      lines: { orderBy: BY_POSITION, include: { categories: ID_ONLY } },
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
          !line.loan && add(line.date && kind === 'actual' ? formatDay(line.date) : day, { ...whom(line), contextId: line.contextId, categoryIds: idsOf(line.categories) }, pending.lines[index] ?? 0, kind),
      );
      // What the lines leave: the app user's, without context (everyday spending); the whole entry: the app user's, in
      // its own context. A context is only ever chosen by the user: none counts as everyday spending.
      add(day, { memberId: me, relationId: null, contextId: lines.length ? null : entry.contextId, categoryIds: lines.length ? [] : idsOf(entry.categories) }, remainder, kind);
    }
  }
  // What is expected of the invoices (due on final and imported ones, coming recurring ones) and credit notes, in
  // the categories set for them: forecast of the app user, without context (overdue: today).
  const company = await invoiceCategories();
  if (today <= lastDayOfMonth(to)) {
    const { items } = await treasuryProjection(today, today, lastDayOfMonth(to));
    for (const item of items) {
      if (item.kind === 'FORECAST' || item.kind === 'ACTUAL') continue;
      const categoryIds = item.amount < 0 ? company.creditNoteCategoryIds : company.invoiceCategoryIds;
      add(item.date, { memberId: me, relationId: null, contextId: null, categoryIds }, item.amount, 'forecast');
    }
  }
  return [...rows.values()].sort((a, b) => a.month.localeCompare(b.month) || Number(b.budgeted) - Number(a.budgeted));
}
