import { fromCents, round2, toCents } from '../core/numbers';
import { percentOf } from '../accounting/accounting-documents';
import { mapById, sumOf } from '../core/collections';
import { taggedKey } from '../core/tagged-key';
import { clipText } from '../core/text';
import { FILE_ENCODINGS, parseCsv } from '../core/csv';
import { z } from 'zod';
import { linkedDocumentIdsSchema, linkedDocumentsFields } from '../core/documents';
import { END_AFTER_START, endsAfter, markdownSchema, optionalPlainText, optionalText, personNameSchema, requiredText } from '../core/rules';
import { monthFromIndex, monthIndex } from '../dates/months';
import { recurrenceSchema, takingPlaceDates, type Recurrence } from '../dates/recurrence';
import { changedAmountOn, itemExceptionsSchema } from '../dates/rule-exceptions';
import { daySchema, isRealDay } from '../dates/times';
import { colorSchema } from '../core/workspace';
import { twoDigits } from '../core/numbers';
import { personDetailsChangesSchema } from '../people/person-details';

/** Refusal of an amount of 0: of an entry, of a budget, or the other amount of an occurrence « modifiée » of a forecast. */
export const AMOUNT_NOT_ZERO = 'Le montant ne peut pas être nul.';

const amount = z.number({ error: 'Montant attendu.' }).min(-99_999_999, 'Montant trop grand.').max(99_999_999, 'Montant trop grand.');
export const treasuryAccountSchema = z.object({
  label: requiredText(),
  openingBalance: amount,
  openingDate: daySchema(),
});
export type TreasuryAccountInput = z.input<typeof treasuryAccountSchema>;

const treasuryAllocationSchema = z
  .object({
    documentId: z.string().nullable(),
    importedDocumentId: z.string().nullable(),
    amount: z.number({ error: 'Montant attendu.' }).positive('Montant positif attendu.').max(99_999_999, 'Montant trop grand.'),
  })
  .refine((allocation) => Boolean(allocation.documentId) !== Boolean(allocation.importedDocumentId), 'Choisissez un document.');
export type TreasuryAllocationInput = z.input<typeof treasuryAllocationSchema>;

/** Directions of a treasury movement (its sign), and of a budget (the sign of its amount). */
export const TREASURY_DIRECTIONS = ['IN', 'OUT'] as const;
export type TreasuryDirection = (typeof TREASURY_DIRECTIONS)[number];

/**
 * Direction of a signed amount, as the API tells it: money in when positive, out otherwise (an amount of 0 included).
 * @param {number} amount Signed amount.
 * @returns {TreasuryDirection} Direction.
 */
export function directionOf(amount: number): TreasuryDirection {
  // eslint-disable-next-line no-restricted-syntax -- directionOf itself.
  return amount > 0 ? 'IN' : 'OUT';
}

/** Label of a treasury item (an account, a category…). */
const label = requiredText();
/** Name of a person (a counterparty, a relation). */
const name = personNameSchema;

/**
 * Categories of an entry, a line, a budget or the payments of documents: a set (each once, in no order), possibly
 * empty.
 */
export const treasuryCategoryIdsSchema = z
  .array(z.string())
  .max(50, '50 catégories maximum.')
  .transform((ids) => [...new Set(ids)]);

/**
 * Key of a set of categories: the same set, the same key, whatever its order (a budget and what it compares with).
 * @param {readonly string[]} ids Categories.
 * @returns {string} Key.
 */
export function categorySetKey(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join(',');
}

/** Payment method, usable for money in, out or both. */
export const treasuryPaymentMethodSchema = z
  .object({ label, incoming: z.boolean(), outgoing: z.boolean() })
  .refine((method) => method.incoming || method.outgoing, { path: ['incoming'], message: 'Choisissez au moins un sens.' });
export type TreasuryPaymentMethodInput = z.input<typeof treasuryPaymentMethodSchema>;

/** Payer or payee that is not a client. */
export const treasuryCounterpartySchema = z.object({ name, note: optionalPlainText() });
export type TreasuryCounterpartyInput = z.input<typeof treasuryCounterpartySchema>;

/** Page about an entry or a line on the internet (an online order…): http or https; empty: none. */
const treasuryUrlSchema = z
  .union([z.url({ protocol: /^https?$/, error: 'Lien invalide (http ou https).' }), z.literal('')])
  .transform((value) => value || null)
  .nullish();

/** How a line of split shares the amount: an amount or a percentage. */
export const TREASURY_LINE_MODES = ['AMOUNT', 'PERCENT'] as const;
export type TreasuryLineMode = (typeof TREASURY_LINE_MODES)[number];

/** Lines a split has at most. */
export const TREASURY_LINES_MAX = 500;
/** Refusal of a split of more lines than allowed. */
export const TOO_MANY_LINES = `${TREASURY_LINES_MAX} lignes maximum.`;
/** Refusal of a line linked to more lines than allowed: its other lines of the entry may all be linked to it. */
export const TOO_MANY_LINE_LINKS = `${TREASURY_LINES_MAX} liens maximum.`;

/**
 * Part of an entry: a signed amount, or a signed percentage of the entry amount; for a member, in a category and a
 * context, for a project, with its supporting documents and its links (lines of other entries, or whole entries
 * without lines).
 */
const treasuryEntryLineSchema = z
  .object({
    /** Line kept (its links from other entries stay); none for a new line. */
    id: z.string().nullish(),
    label: optionalText(),
    mode: z.enum(TREASURY_LINE_MODES),
    value: z.number({ error: 'Valeur attendue.' }),
    memberId: z.string().nullable(),
    /** A relation (out of the team or household) instead of a member: loan, gift… */
    relationId: z.string().nullish(),
    /** Loan with the relation: money out lends (or repays), money in borrows (or is repaid). */
    loan: z.boolean().default(false),
    /** Own day of the line (a purchase paid by a deferred debit card); none: the day of the entry. */
    date: daySchema().nullish(),
    categoryIds: treasuryCategoryIdsSchema.default([]),
    contextId: z.string().nullable(),
    projectId: z.string().nullish(),
    /** Payer or payee of the line (a purchase of a deferred debit card): a counterparty. */
    counterpartyId: z.string().nullish(),
    /** Page about it on the internet (an online order…). */
    url: treasuryUrlSchema,
    ...linkedDocumentsFields,
    linkedLineIds: z.array(z.string()).max(TREASURY_LINES_MAX, TOO_MANY_LINE_LINKS).default([]),
    linkedEntryIds: z.array(z.string()).max(50, '50 liens maximum.').default([]),
  })
  .superRefine((line, context) => {
    if (line.memberId && line.relationId) context.addIssue({ code: 'custom', path: ['memberId'], message: 'Un membre ou une relation, pas les deux.' });
    if (line.loan && !line.relationId) context.addIssue({ code: 'custom', path: ['loan'], message: 'Un prêt se fait avec une relation.' });
    const limit = line.mode === 'PERCENT' ? 1000 : 99_999_999;
    if (Math.abs(line.value) > limit) context.addIssue({ code: 'custom', path: ['value'], message: line.mode === 'PERCENT' ? '1 000 % au plus.' : 'Montant trop grand.' });
  });
export type TreasuryEntryLineInput = z.input<typeof treasuryEntryLineSchema>;

/**
 * Signed amount of a line of an entry, in cents: a percentage is of the entry amount.
 * @param {number} entryAmount Signed amount of the entry.
 * @param {{ mode: TreasuryLineMode, value: number }} line Line.
 * @returns {number} Cents.
 */
export function lineCents(entryAmount: number, line: { mode: TreasuryLineMode; value: number }): number {
  return line.mode === 'PERCENT' ? percentOf(toCents(entryAmount), line.value) : toCents(line.value);
}

/**
 * Amounts of the lines of an entry, and what they leave ("not split"): a percentage is of the entry amount.
 * @param {number} entryAmount Signed amount of the entry.
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {{ amounts: number[], remainder: number }} Signed amounts of the lines and remainder, in cents.
 */
export function splitAmounts(entryAmount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): { amounts: number[]; remainder: number } {
  const total = toCents(entryAmount);
  const amounts = lines.map((line) => lineCents(entryAmount, line));
  return { amounts, remainder: total - sumOf(amounts, (value) => value) };
}

/**
 * How far the lines of an amount go past it, in cents (0: within it): what they leave (« non réparti ») of the other
 * sign than the amount. Allowed, never refused: shown beside the « non réparti », and what a realization paid for less
 * than its parts makes up with a line of the gap. Only their total counts (a line the other way is allowed: −100 € split into −120 € and +20 €).
 * Counted twice, each line rounded to the cent (`splitAmounts`) and the lines in percent together, rounded once: past
 * it only when both are (5 € + 25,04 % + 25,04 % of 10 €, or 2 × 50 % of 10,01 €, are not), by the smaller. No lines,
 * or an amount of 0: within it only when they leave nothing.
 * @param {number} amount Signed amount (the entry's, or that of an occurrence of a forecast).
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {number} Cents past it (0: within it).
 */
export function splitOverrun(amount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): number {
  if (!lines.length) return 0;
  const total = toCents(amount);
  const fixed = sumOf(lines, (line) => (line.mode === 'PERCENT' ? 0 : toCents(line.value)));
  const percent = sumOf(lines, (line) => (line.mode === 'PERCENT' ? line.value : 0));
  const once = total - fixed - percentOf(total, percent);
  const perLine = splitAmounts(amount, lines).remainder;
  // Past it: of the other sign (an amount of 0: anything left).
  const past = (left: number) => (total === 0 ? Math.abs(left) : Math.max(0, -Math.sign(total) * left));
  return Math.min(past(once), past(perLine));
}

/**
 * Whether the lines of an amount go past it (`splitOverrun`).
 * @param {number} amount Signed amount (the entry's, or that of an occurrence of a forecast).
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {boolean} The split goes past the amount.
 */
export const splitExceeds = (amount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): boolean => splitOverrun(amount, lines) > 0;

/** Largest amount of an entry, in cents (99 999 999 €). */
const ENTRY_CENTS_MAX = 9_999_999_900;

/** Why the total of a split cannot become the amount of its entry: its percentages make 100 %. */
export const SPLIT_TOTAL_PERCENT_100 = 'Les pourcentages font 100 % : aucun montant n’égale le total de la répartition.';
/** Why the total of a split cannot become the amount of its entry: only 0 € is equal to it. */
export const SPLIT_TOTAL_NIL = 'Seul un montant nul égale le total de la répartition : un mouvement ne peut pas être nul.';
/** Why the total of a split cannot become the amount of its entry: its percentages go past 100 %. */
export const SPLIT_TOTAL_PERCENT_OVER = 'Les pourcentages dépassent 100 % : seul un montant de l’autre sens égale le total de la répartition.';
/** Why the total of a split cannot become the amount of its entry: it goes the other way. */
export const SPLIT_TOTAL_OTHER_WAY = 'Le total de la répartition va dans l’autre sens que le mouvement.';
/** Why the total of a split cannot become the amount of its entry: too large. */
export const SPLIT_TOTAL_TOO_LARGE = 'Le total de la répartition dépasse le plus grand montant permis.';

/** Amount of an entry equal to the total of its split (`splitTotalAmount`), or why there is none. */
export type SplitTotalAmount = { amount: number; refusal?: undefined } | { amount?: undefined; refusal: string };

/**
 * Amount an entry takes so that its lines leave nothing (« non réparti » of 0), keeping them as they are: a percentage
 * being of the amount, it is A = amounts + A × percentages / 100, so A = amounts / (1 − percentages / 100). Each line
 * in percent rounded to the cent can move what they leave by a few cents: the cents around that exact value are tried,
 * as many more on each side as there are lines in percent (2 + their number), the nearest first, and the one leaving
 * the least is taken (the nearest one when several leave as little). None when the entry has no lines, when the lines
 * already leave nothing, or when that amount leaves no less than its own. No such amount: why (percentages of 100 %
 * exactly; only 0 €, lines in percent alone; the other way than the entry, its direction kept; past the largest
 * amount).
 * @param {number} amount Signed amount of the entry.
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {SplitTotalAmount | null} Signed amount (euros), or why there is none; null: nothing to apply.
 */
export function splitTotalAmount(amount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): SplitTotalAmount | null {
  const left = lines.length ? Math.abs(splitAmounts(amount, lines).remainder) : 0;
  if (left === 0) return null;
  const fixed = sumOf(lines, (line) => (line.mode === 'PERCENT' ? 0 : toCents(line.value)));
  const percent = sumOf(lines, (line) => (line.mode === 'PERCENT' ? line.value : 0));
  if (Math.abs(100 - percent) < 1e-9) return { refusal: SPLIT_TOTAL_PERCENT_100 };
  const exact = (fixed * 100) / (100 - percent);
  const rounded = Math.round(exact);
  if (rounded === 0) return { refusal: SPLIT_TOTAL_NIL };
  if (Math.sign(rounded) !== Math.sign(amount)) return { refusal: percent > 100 ? SPLIT_TOTAL_PERCENT_OVER : SPLIT_TOTAL_OTHER_WAY };
  const reach = 2 + lines.filter((line) => line.mode === 'PERCENT').length;
  // The cents around the exact value, of its sign, the nearest first.
  const tried = Array.from({ length: 2 * reach + 2 }, (_, index) => Math.floor(exact) - reach + index)
    .filter((cents) => Math.sign(cents) === Math.sign(rounded))
    .sort((a, b) => Math.abs(a - exact) - Math.abs(b - exact));
  let best = { cents: rounded, left: Infinity };
  for (const cents of tried) {
    const leaves = Math.abs(splitAmounts(fromCents(cents), lines).remainder);
    if (leaves < best.left) best = { cents, left: leaves };
    if (leaves === 0) break;
  }
  if (Math.abs(best.cents) > ENTRY_CENTS_MAX) return { refusal: SPLIT_TOTAL_TOO_LARGE };
  return best.left < left ? { amount: fromCents(best.cents) } : null;
}

/** Person out of the team or household (friend, family, partner…) a line or a budget can be for. */
export const treasuryRelationSchema = z.object({
  name,
  note: optionalPlainText(),
  /** Contributor this person also is, if any (not a member). */
  contributorId: z.string().nullish(),
  /** Birth date, birthday reminders, email addresses, phones; omitted: left unchanged (none for a new one). */
  ...personDetailsChangesSchema.shape,
});
export type TreasuryRelationInput = z.input<typeof treasuryRelationSchema>;

/** Context of spending, not in a tree; a line without context is everyday spending. */
export const treasuryContextSchema = z.object({
  label: requiredText(),
  color: colorSchema,
});

/** Name of the absence of context: everyday spending. */
export const EVERYDAY_CONTEXT = 'Quotidien';
export type TreasuryContextInput = z.input<typeof treasuryContextSchema>;

/** A month, YYYY-MM (that of a budget, the month a deferred debit card debits a movement). */
export const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Mois invalide.');

/**
 * Budget of a month (possibly repeated) for a member, a context and a set of categories; its amount is signed: money
 * out allowed (negative), money in expected (positive).
 */
export const treasuryBudgetSchema = z
  .object({
    /** YYYY-MM. */
    month: monthSchema,
    /** None: the app user (unless for a relation). */
    memberId: z.string().nullable(),
    /** A relation (out of the team or household) instead of a member. */
    relationId: z.string().nullish(),
    /** None: everyday spending. */
    contextId: z.string().nullable(),
    /** At least one: it counts the movements having exactly them (the same set). */
    categoryIds: treasuryCategoryIdsSchema.refine((ids) => ids.length > 0, 'Choisissez au moins une catégorie.'),
    /** Signed: negative for money out (spending allowed), positive for money in (income expected). */
    amount: amount.refine((value) => value !== 0, AMOUNT_NOT_ZERO),
    /** Every n months; none: that month only. */
    repeatEvery: z.number().int().min(1).max(24).nullable(),
    /** Last month (YYYY-MM), included; none: no end. */
    repeatUntil: monthSchema.nullable(),
  })
  .refine((budget) => !budget.repeatEvery || endsAfter(budget.month, budget.repeatUntil), { path: ['repeatUntil'], message: END_AFTER_START })
  .refine((budget) => !budget.memberId || !budget.relationId, { path: ['memberId'], message: 'Un membre ou une relation, pas les deux.' });
export type TreasuryBudgetInput = z.input<typeof treasuryBudgetSchema>;

/**
 * Months a budget applies to within a range.
 * @param {{ month: string, repeatEvery: number | null, repeatUntil: string | null }} budget First month (YYYY-MM), repetition.
 * @param {string} from First month of the range (YYYY-MM).
 * @param {string} to Last month of the range (YYYY-MM).
 * @returns {string[]} Months (YYYY-MM).
 */
export function budgetMonths(budget: { month: string; repeatEvery: number | null; repeatUntil: string | null }, from: string, to: string): string[] {
  const start = monthIndex(budget.month);
  if (!budget.repeatEvery) return budget.month >= from && budget.month <= to ? [budget.month] : [];
  const last = Math.min(monthIndex(to), budget.repeatUntil ? monthIndex(budget.repeatUntil) : Infinity);
  const months: string[] = [];
  // First repetition in the range.
  let current = start + Math.max(0, Math.ceil((monthIndex(from) - start) / budget.repeatEvery)) * budget.repeatEvery;
  for (; current <= last; current += budget.repeatEvery) months.push(monthFromIndex(current));
  return months;
}

/**
 * Kinds of rows of the budget charts: a budget (as the report gives it), what no budget covers, and the total of a
 * month (every budget and every part of a movement counted once).
 */
export const BUDGET_CHART_KINDS = ['BUDGET', 'OUTSIDE', 'TOTAL'] as const;
export type BudgetChartKind = (typeof BUDGET_CHART_KINDS)[number];

/** An occurrence of a repeated forecast still expected: the day of its rule, and its other amount when « modifiée ». */
export interface ExpectedOccurrence {
  /** Day of the rule (the one its exception, or the actual entry realizing it, is written on). */
  date: string;
  /** Amount of its exception « modifiée » (`changedAmountOn`); none: the forecast's own. */
  amount: number | null;
}

/**
 * Occurrences of a repeated forecast still expected between two days (included): those taking place
 * (`takingPlaceDates`: neither « supprimées » nor « annulées »), but those an actual entry realizes (they took place:
 * they count in « N fois », the series does not lengthen; they are no longer expected), each with its other amount
 * when « modifiée ». Read by `forecastOccurrences`.
 * @param {Recurrence} rule Rule of the forecast, read with its exceptions (`storedRepetition`).
 * @param {string} start First day of the forecast.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @param {readonly string[]} realized Days of the rule realized by actual entries (`realizedDate` of each).
 * @returns {ExpectedOccurrence[]} Occurrences, in order.
 */
export function expectedOccurrences(rule: Recurrence, start: string, from: string, to: string, realized: readonly string[]): ExpectedOccurrence[] {
  const done = new Set(realized);
  // eslint-disable-next-line no-restricted-syntax -- the brick the rule points to.
  return takingPlaceDates(rule, start, from, to)
    .filter((date) => !done.has(date))
    .map((date) => ({ date, amount: changedAmountOn(rule, date) }));
}

/** Parts of an occurrence of a forecast an actual entry or line realizes: all of it, a line of the forecast, or what its lines leave. */
export const TREASURY_REALIZED_PARTS = ['WHOLE', 'LINE', 'REST'] as const;
export type TreasuryRealizedPart = (typeof TREASURY_REALIZED_PARTS)[number];

/** A part of an occurrence of a forecast realized by an actual entry or a line of one. */
export interface RealizedPart {
  /** Day of the rule realized. */
  date: string;
  part: TreasuryRealizedPart;
  /** Part `LINE`: the line of the forecast (none: that line deleted since). */
  lineId: string | null;
  /** Part `LINE`: what that line expected when realized (signed, cents): once the line is deleted, not expected again. */
  expected: number | null;
}

/** A line of a forecast, as its occurrences are split. */
export interface ForecastLine {
  id: string;
  mode: TreasuryLineMode;
  value: number;
}

/** Parts of an occurrence still expected, in cents: each line of the forecast (null: realized), and what they leave (0: none, or realized). */
export interface PendingParts {
  lines: (number | null)[];
  rest: number;
}

/**
 * Every part of an amount split by lines, in cents (`splitAmounts`): the amount of each line, what they leave.
 * @param {number} amount Signed amount.
 * @param {readonly { mode: TreasuryLineMode, value: number }[]} lines Lines.
 * @returns {PendingParts} Parts.
 */
export function splitParts(amount: number, lines: readonly { mode: TreasuryLineMode; value: number }[]): PendingParts {
  const { amounts, remainder } = splitAmounts(amount, lines);
  return { lines: amounts, rest: remainder };
}

/**
 * Parts of an occurrence of a forecast still expected: its amount split by its lines (`splitAmounts`: percentages of
 * that amount, a « modifiée » one included), less the parts realized that day: all of it (`WHOLE`: none left), a line,
 * what the lines leave. A line realized and deleted since: what it expected then is not expected again (no longer a
 * line, its amount would fall in what the lines leave), what they leave going toward 0, never past it (`withoutGone`). A line
 * of 0 € (a value of 0, or a percentage rounded to no cent) is no part expected: it never keeps an occurrence pending.
 * A forecast without lines is one part, what its (no) lines leave. Null: nothing left (realized).
 * @param {number} amount Signed amount of the occurrence.
 * @param {readonly ForecastLine[]} lines Lines of the forecast.
 * @param {readonly Pick<RealizedPart, 'part' | 'lineId' | 'expected'>[]} realized Parts realized that day.
 * @returns {PendingParts | null} Parts still expected; null: none.
 */
export function pendingParts(amount: number, lines: readonly ForecastLine[], realized: readonly Pick<RealizedPart, 'part' | 'lineId' | 'expected'>[]): PendingParts | null {
  if (realized.some((item) => item.part === 'WHOLE')) return null;
  const parts = realized.filter((item) => item.part === 'LINE');
  const done = new Set(parts.map((item) => item.lineId));
  const gone = sumOf(
    parts.filter((item) => !lines.some((line) => line.id === item.lineId)),
    (item) => item.expected ?? 0,
  );
  const whole = splitParts(amount, lines);
  const pending = { lines: lines.map((line, index) => (done.has(line.id) || whole.lines[index] === 0 ? null : whole.lines[index])), rest: realized.some((item) => item.part === 'REST') ? 0 : withoutGone(whole.rest, gone) };
  return pending.rest !== 0 || pending.lines.some((cents) => cents !== null) ? pending : null;
}

/**
 * What the lines of a forecast leave once what deleted lines expected is taken off it: toward 0, never past it (the
 * forecast lowered since: no money the other way expected).
 * @param {number} rest What the lines leave (cents).
 * @param {number} gone What deleted lines expected (cents).
 * @returns {number} Cents.
 */
function withoutGone(rest: number, gone: number): number {
  if (!gone || Math.sign(rest) !== Math.sign(gone)) return rest;
  return Math.sign(rest) * Math.max(0, Math.abs(rest) - Math.abs(gone));
}

/**
 * Signed amount still expected of parts, in euros.
 * @param {PendingParts} pending Parts.
 * @returns {number} Amount.
 */
export const pendingAmount = (pending: PendingParts): number => fromCents(sumOf(pending.lines, (cents) => cents ?? 0) + pending.rest);

/** A forecast as `forecastOccurrences` reads it. */
export interface OccurringForecast {
  /** First day. */
  date: string;
  /** Its amount (signed, euros). */
  amount: number;
  /** Its rule read with its exceptions (`storedRepetition`); none: a simple forecast. */
  rule: Recurrence | null;
  /** Parts of its occurrences realized by actual entries or lines of them. */
  realized: readonly RealizedPart[];
  /** Its lines: the parts of an occurrence. */
  lines: readonly ForecastLine[];
}

/** An occurrence of a forecast expected: its day, the amount still expected, and its parts still expected. */
export interface ForecastOccurrence {
  date: string;
  /** Signed amount still expected (euros): its parts not realized. */
  amount: number;
  pending: PendingParts;
}

/**
 * Occurrences of a forecast expected between two days (included), each with the amount still expected and its parts:
 * a repeated one, its occurrences taking place (`expectedOccurrences`: neither « annulées »; each of its other amount
 * when « modifiée »), less the parts realized by actual entries or lines (`pendingParts`: one realized as a whole, or
 * every part of it, is no longer expected; a part realized, its amount is no longer expected); a simple one (none of its
 * parts realized: they leave it), its date when it is at most the last day. Unless `overdue`, at least the first day
 * too. What the projection, the budgets and the import of a statement expect of a forecast.
 * @param {OccurringForecast} forecast Forecast.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @param {boolean} [overdue] What was expected before the first day and is still expected is kept (a simple forecast
 * dated before it; the occurrences of a repeated one since its first day). Optional. Default = false.
 * @returns {ForecastOccurrence[]} Occurrences, in order.
 */
export function forecastOccurrences(forecast: OccurringForecast, from: string, to: string, overdue = false): ForecastOccurrence[] {
  /**
   * An occurrence of a day and amount, with its parts still expected (none: left out).
   * @param {string} date Day.
   * @param {number} amount Amount of the occurrence.
   * @returns {ForecastOccurrence[]} The occurrence, or none.
   */
  const occurrence = (date: string, amount: number): ForecastOccurrence[] => {
    const pending = pendingParts(
      amount,
      forecast.lines,
      forecast.realized.filter((item) => item.date === date),
    );
    return pending ? [{ date, amount: pendingAmount(pending), pending }] : [];
  };
  if (!forecast.rule) return forecast.date <= to && (overdue || forecast.date >= from) ? occurrence(forecast.date, forecast.amount) : [];
  const first = overdue && forecast.date < from ? forecast.date : from;
  return expectedOccurrences(forecast.rule, forecast.date, first, to, []).flatMap((item) => occurrence(item.date, item.amount ?? forecast.amount));
}

/** Refusal of documents settled for more than the amount of their entry. */
export const SETTLED_OVER_AMOUNT = 'Les documents réglés dépassent le montant du mouvement.';

/**
 * Payers or payees of an entry, each once: its own; split, those of its lines (a line without one: the entry's), and
 * the entry's for what they leave (when they leave something). As its categories and contexts are read.
 * @param {T | null} own Payer or payee of the entry (none: null).
 * @param {readonly (T | null)[]} lines Those of its lines (none: null).
 * @param {number} rest What its lines leave (cents).
 * @returns {(T | null)[]} Payers or payees (null: none).
 */
export function splitPayers<T>(own: T | null, lines: readonly (T | null)[], rest: number): (T | null)[] {
  if (!lines.length) return [own];
  return [...new Set([...lines.map((line) => line ?? own), ...(rest ? [own] : [])])];
}

/** Refusal of a movement on a card without its month of debit. */
export const DEBIT_MONTH_REQUIRED = 'Choisissez le mois de prélèvement.';
/** Refusal of a month of debit without a card. */
export const CARD_REQUIRED = 'Choisissez la carte.';
/** Refusal of a repeated forecast on a card debited another month than that of its occurrences or the next one. */
export const REPEATED_DEBIT_MONTH = 'Une prévision répétée est prélevée le mois même ou le mois suivant.';
/** Months a repeated forecast on a card may be debited after each occurrence: the same month, or the next one. */
export const DEBIT_MONTH_SHIFTS: readonly number[] = [0, 1];
/** Refusal of a month of debit before the month of the movement (or of an occurrence « modifiée »): a card never debits a purchase before it is made. */
export const DEBIT_MONTH_BEFORE_DATE = 'Le mois de prélèvement ne vient pas avant le mois du mouvement.';

/**
 * Whether a month of debit comes before the month of a day (a card debits a movement the month of its day or later).
 * @param {string} debitMonth Month of debit, YYYY-MM.
 * @param {string} day Day of the movement (or of an occurrence), YYYY-MM-DD.
 * @returns {boolean} Before.
 */
export const debitMonthBefore = (debitMonth: string, day: string): boolean => monthIndex(debitMonth) < monthIndex(day);

/** Statuses of a treasury entry: done or expected. */
export const TREASURY_ENTRY_STATUSES = ['ACTUAL', 'FORECAST'] as const;

/** Account of an entry: required. */
const entryAccountSchema = z.string().min(1, 'Le compte est requis.');
/** Amount of an entry: signed, not zero. */
const entryAmountSchema = amount.refine((value) => value !== 0, AMOUNT_NOT_ZERO);

export const treasuryEntrySchema = z
  .object({
    accountId: entryAccountSchema,
    status: z.enum(TREASURY_ENTRY_STATUSES),
    /** Execution date. */
    date: daySchema(),
    valueDate: daySchema().nullable(),
    label: requiredText(),
    amount: entryAmountSchema,
    categoryIds: treasuryCategoryIdsSchema.default([]),
    /** Its context; none: everyday spending (a split entry has its contexts on its lines). */
    contextId: z.string().nullable().default(null),
    methodId: z.string().nullable(),
    /** Payer or payee: a client or another counterparty, not both. */
    clientId: z.string().nullable(),
    counterpartyId: z.string().nullable(),
    projectId: z.string().nullable(),
    note: markdownSchema,
    /** Page about it on the internet (an online order…). */
    url: treasuryUrlSchema,
    /** Forecast only: its repetition, its rhythm alone. */
    recurrence: recurrenceSchema.nullable(),
    /** Forecast only: exceptions of its repetition, kept with it (never in its rule); omitted: those it has. */
    exceptions: itemExceptionsSchema.optional(),
    /** Deferred debit card it is paid with (none: its account itself); its account and payment method are the card's. */
    cardId: z.string().nullable().default(null),
    /** On a card: the month the card debits it (YYYY-MM); a repeated forecast, that of its first occurrence. */
    debitMonth: monthSchema.nullable().default(null),
    /** Actual only: documents it settles. */
    allocations: z.array(treasuryAllocationSchema).max(50, '50 documents maximum.'),
    /** Linked entries (both ways). */
    linkedEntryIds: z.array(z.string()).max(50, '50 mouvements liés maximum.'),
    /** Lines of other entries linked to it as a whole (it has no lines); omitted: those it has. */
    linkedLineIds: z.array(z.string()).max(50, '50 liens maximum.').optional(),
    /** Supporting documents: of the library, or of a project. */
    libraryDocumentIds: linkedDocumentIdsSchema,
    projectResourceIds: linkedDocumentIdsSchema,
    /** Split of the amount; what the lines leave is "not split". */
    lines: z.array(treasuryEntryLineSchema).max(TREASURY_LINES_MAX, TOO_MANY_LINES).default([]),
  })
  .superRefine((entry, context) => {
    if (entry.status === 'ACTUAL' && entry.recurrence) {
      context.addIssue({ code: 'custom', path: ['recurrence'], message: 'Seul un mouvement prévu peut se répéter.' });
    }
    if (entry.status === 'FORECAST' && entry.allocations.length) {
      context.addIssue({ code: 'custom', path: ['allocations'], message: 'Seul un mouvement réel règle des documents.' });
    }
    if (entry.clientId && entry.counterpartyId) {
      context.addIssue({ code: 'custom', path: ['counterpartyId'], message: 'Choisissez un client ou un tiers, pas les deux.' });
    }
    // On a card: the card and its month of debit, both or neither.
    if (entry.cardId && !entry.debitMonth) context.addIssue({ code: 'custom', path: ['debitMonth'], message: DEBIT_MONTH_REQUIRED });
    if (entry.debitMonth && !entry.cardId) context.addIssue({ code: 'custom', path: ['cardId'], message: CARD_REQUIRED });
    if (entry.cardId && entry.debitMonth && entry.status === 'FORECAST' && entry.recurrence && !DEBIT_MONTH_SHIFTS.includes(monthIndex(entry.debitMonth) - monthIndex(entry.date))) {
      context.addIssue({ code: 'custom', path: ['debitMonth'], message: REPEATED_DEBIT_MONTH });
    }
    if (entry.cardId && entry.debitMonth && debitMonthBefore(entry.debitMonth, entry.date)) context.addIssue({ code: 'custom', path: ['debitMonth'], message: DEBIT_MONTH_BEFORE_DATE });
    // An occurrence « modifiée » debited another month: never before its own month (the day it takes place on).
    if (entry.cardId && entry.exceptions?.some((exception) => exception.debitMonth && debitMonthBefore(exception.debitMonth, exception.startDate ?? exception.date))) {
      context.addIssue({ code: 'custom', path: ['exceptions'], message: DEBIT_MONTH_BEFORE_DATE });
    }
    // A split entry carries its categories, context, project, links and documents on its lines; the lines of other
    // entries linked to it (`linkedLineIds`) link what its lines leave.
    if (entry.lines.length) {
      const onLines = 'Décomposé : à préciser sur les lignes.';
      if (entry.categoryIds.length) context.addIssue({ code: 'custom', path: ['categoryIds'], message: onLines });
      if (entry.contextId) context.addIssue({ code: 'custom', path: ['contextId'], message: onLines });
      if (entry.projectId) context.addIssue({ code: 'custom', path: ['projectId'], message: onLines });
      if (entry.linkedEntryIds.length) context.addIssue({ code: 'custom', path: ['linkedEntryIds'], message: onLines });
      if (entry.libraryDocumentIds.length || entry.projectResourceIds.length) context.addIssue({ code: 'custom', path: ['libraryDocumentIds'], message: onLines });
    }
    const allocated = sumOf(entry.allocations, (allocation) => toCents(allocation.amount));
    if (allocated > Math.abs(toCents(entry.amount))) {
      context.addIssue({ code: 'custom', path: ['allocations'], message: SETTLED_OVER_AMOUNT });
    }
  });
export type TreasuryEntryInput = z.input<typeof treasuryEntrySchema>;

/**
 * Ids chosen, each once, at least one.
 * @param {string} none Refusal of none chosen.
 * @returns {z.ZodType} Schema.
 */
const chosenIdsSchema = (none: string) =>
  z
    .array(z.string())
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length > 0, none);

/** Entries chosen to go into the split of another one (moved, or grouped), each once. */
const movedEntryIdsSchema = chosenIdsSchema('Choisissez au moins un mouvement.');

/** Entries kept and copied (`copy`), or moved: then deleted once lines. */
const copySchema = z.boolean().default(false);

/** Entries moved into the split of another one (`splitTargetKind`): each becomes lines of it, then is deleted; copied, each stays. */
export const moveIntoSplitSchema = z.object({
  entryIds: movedEntryIdsSchema,
  targetId: z.string().min(1, 'Choisissez un mouvement réel.'),
  copy: copySchema,
});
export type MoveIntoSplitInput = z.input<typeof moveIntoSplitSchema>;

/** Entries that may take others into their split: actual ones only, or forecasts not repeated too. */
export type SplitTargetKind = 'actual' | 'notRepeated';

/**
 * What may take entries put into a split: copied, or all forecasts (not repeated: a repeated one is not moved), an
 * actual entry or a forecast not repeated; one actual entry among those moved, an actual entry only.
 * @param {readonly { status: string }[]} entries Entries put into the split.
 * @param {boolean} copy They are copied.
 * @returns {SplitTargetKind} Entries that may take them.
 */
export const splitTargetKind = (entries: readonly { status: string }[], copy: boolean): SplitTargetKind =>
  copy || entries.every((entry) => entry.status !== 'ACTUAL') ? 'notRepeated' : 'actual';

/** Entries grouped into a new entry (their lines), at least two: its account, day, label and amount. */
export const groupEntriesSchema = z.object({
  entryIds: movedEntryIdsSchema.refine((ids) => ids.length >= 2, 'Choisissez au moins deux mouvements.'),
  accountId: entryAccountSchema,
  date: daySchema(),
  label: requiredText(),
  amount: entryAmountSchema,
  copy: copySchema,
});
export type GroupEntriesInput = z.input<typeof groupEntriesSchema>;

/** Lines of a split chosen, each once, at least one. */
const chosenLineIdsSchema = chosenIdsSchema('Choisissez au moins une ligne.');

/** Refusal of lines of a repeated forecast transferred: they split every occurrence. */
export const REPEATED_LINES_KEPT = 'Les lignes d’une prévision répétée ne se transfèrent pas : elles répartissent toutes ses occurrences.';

/** Lines of a split transferred into the split of another entry (`targetId`), with all they carry. */
export const transferLinesSchema = z.object({
  lineIds: chosenLineIdsSchema,
  targetId: z.string().min(1, 'Choisissez un mouvement.'),
});
export type TransferLinesInput = z.input<typeof transferLinesSchema>;

/**
 * Lines of a split transferred to a new entry, its split: its account, day, label and, on a deferred debit card, the
 * card and its month of debit (both or neither, checked as for any entry).
 */
export const transferLinesToNewEntrySchema = z.object({
  lineIds: chosenLineIdsSchema,
  accountId: entryAccountSchema,
  date: daySchema(),
  label: requiredText(),
  cardId: z.string().nullable().default(null),
  debitMonth: monthSchema.nullable().default(null),
});
export type TransferLinesToNewEntryInput = z.input<typeof transferLinesToNewEntrySchema>;

/** Lines of a split duplicated, each copy right after its line. */
export const duplicateLinesSchema = z.object({ lineIds: chosenLineIdsSchema });
export type DuplicateLinesInput = z.input<typeof duplicateLinesSchema>;

/** Refusal of pointing a repeated forecast as a whole, or a line of one: it is pointed occurrence by occurrence. */
export const POINTED_BY_OCCURRENCE = 'Une prévision répétée se pointe occurrence par occurrence.';

/** Refusal of pointing an occurrence of an actual entry or of a simple forecast (or of a line of one): only a repeated forecast has occurrences. */
export const OCCURRENCE_OF_REPEATED_ONLY = 'Seule une prévision répétée se pointe par occurrence.';

/**
 * Ids given once each.
 * @returns {z.ZodType<string[]>} Schema.
 */
const pointedIdsSchema = () =>
  z
    .array(z.string())
    .default([])
    .transform((ids) => [...new Set(ids)]);

/**
 * Occurrences given once each (by their item and day).
 * @param {readonly T[]} occurrences Occurrences: an item and the day of the rule of the occurrence.
 * @param {(occurrence: T) => string} itemOf Item of an occurrence (an entry, a line).
 * @returns {T[]} Occurrences.
 */
const onceEach = <T extends { day: string }>(occurrences: readonly T[], itemOf: (occurrence: T) => string): T[] => [
  ...new Map(occurrences.map((occurrence) => [`${itemOf(occurrence)} ${occurrence.day}`, occurrence])).values(),
];

/**
 * Entries and lines of entries pointed (ticked off against a statement), or no longer: each once, one of them at least.
 * An actual entry or a simple forecast (and their lines) by its id; a repeated forecast (and its lines) occurrence by
 * occurrence (`occurrences`, `lineOccurrences`: the item and the day of the rule of the occurrence). The pointing of an
 * entry and those of its lines are apart.
 */
export const treasuryPointingSchema = z
  .object({
    entryIds: pointedIdsSchema(),
    lineIds: pointedIdsSchema(),
    occurrences: z
      .array(z.object({ entryId: z.string(), day: daySchema() }))
      .default([])
      .transform((occurrences) => onceEach(occurrences, (occurrence) => occurrence.entryId)),
    lineOccurrences: z
      .array(z.object({ lineId: z.string(), day: daySchema() }))
      .default([])
      .transform((occurrences) => onceEach(occurrences, (occurrence) => occurrence.lineId)),
    pointed: z.boolean(),
  })
  .refine((pointing) => pointing.entryIds.length + pointing.lineIds.length + pointing.occurrences.length + pointing.lineOccurrences.length > 0, {
    message: 'Choisissez au moins un mouvement ou une ligne.',
    path: ['entryIds'],
  });
export type TreasuryPointingInput = z.input<typeof treasuryPointingSchema>;

/** Movement of a chart of money in and out, with the movements it is linked to. */
interface LinkedMovement {
  id: string;
  /** Signed amount. */
  amount: number;
  linkedIds: readonly string[];
  /** Period of the chart it falls in (bucket); linked movements only offset each other within a period. */
  period: string;
}

/**
 * Amounts of movements once linked money in and out offset each other: in each group of linked movements
 * (directly or through others) of a same period, the smallest of the money in and the money out is removed from
 * both, in proportion to each movement. A money in linked to a money out of the same amount and period both
 * count as zero; unlinked movements keep their amount.
 * @param {LinkedMovement[]} movements Movements.
 * @returns {Map<string, number>} Remaining signed amount of each movement, by id.
 */
export function offsetLinkedMovements(movements: readonly LinkedMovement[]): Map<string, number> {
  const byId = mapById(movements);
  const parent = new Map(movements.map((movement) => [movement.id, movement.id]));
  /**
   * Representative of the group of a movement.
   * @param {string} id Movement id.
   * @returns {string} Root id.
   */
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    for (let current = id; current !== root;) {
      const next = parent.get(current) as string;
      parent.set(current, root);
      current = next;
    }
    return root;
  };
  for (const movement of movements) {
    for (const linkedId of movement.linkedIds) {
      const linked = byId.get(linkedId);
      if (!linked || linked.period !== movement.period) continue;
      const [a, b] = [find(movement.id), find(linkedId)];
      if (a !== b) parent.set(a, b);
    }
  }
  const groups = new Map<string, { incoming: number; outgoing: number }>();
  for (const movement of movements) {
    const group = groups.get(find(movement.id)) ?? { incoming: 0, outgoing: 0 };
    if (movement.amount > 0) group.incoming += movement.amount;
    else group.outgoing -= movement.amount;
    groups.set(find(movement.id), group);
  }
  const result = new Map<string, number>();
  for (const movement of movements) {
    const group = groups.get(find(movement.id)) as { incoming: number; outgoing: number };
    const offset = Math.min(group.incoming, group.outgoing);
    const side = movement.amount > 0 ? group.incoming : group.outgoing;
    result.set(movement.id, offset > 0 && side > 0 ? movement.amount * (1 - offset / side) : movement.amount);
  }
  return result;
}

/** Line of an actual entry, with its links, as `linkedEntryParts` reads it. */
export interface LinkableLine {
  id: string;
  mode: TreasuryLineMode;
  value: number;
  /** Its own day (deferred debit card); none: the day of its entry. */
  date?: string | null;
  /** Lines linked to it, either side: of other entries or of its own entry. */
  linkedLines: readonly { id: string }[];
  /** Entries linked to it: all of one without lines, what the lines of a split one leave. */
  linkedEntries: readonly { id: string }[];
}

/** Actual entry, with its links and its lines, as `linkedEntryParts` reads it. */
export interface LinkableEntry {
  id: string;
  date: string;
  /** Signed amount (€). */
  amount: number;
  /** Whole entries linked to it, either side. */
  linkedEntries: readonly { id: string }[];
  /** Lines of other entries linked to it: to all of it, or, split, to what its lines leave. */
  linkedByLines: readonly { id: string }[];
  lines: readonly LinkableLine[];
}

/** Part of an actual entry: one of its lines, or what they leave (the whole entry when it has none). */
export interface EntryPart<E extends LinkableEntry> {
  /** « line:<id> » or « entry:<id> ». */
  id: string;
  entry: E;
  /** Its line; null: what the lines leave, or the whole entry. */
  line: E['lines'][number] | null;
  /** Its day: the line's own day, else the entry's. */
  date: string;
  /** Signed amount (€). */
  amount: number;
  /** Signed amount once linked money in and out of its period offset each other (`offsetLinkedMovements`). */
  remaining: number;
}

/**
 * Parts of actual entries, one by one, once linked money in and out of a same period offset each other: each line of
 * a split entry on its own day, and what its lines leave when not nil; an entry without lines as a whole. A link to a
 * line links that part; a link to an entry links what its lines leave (all of it when it has none; nothing when its
 * lines leave nothing); lines of a same entry linked together offset each other as those of two entries. A link to an
 * entry not given offsets nothing.
 * @param {readonly LinkableEntry[]} entries Actual entries.
 * @param {((day: string) => string) | null} [periodOf] Period a day falls in (a bucket of a chart); null: nothing offset (each part keeps its amount). Optional. Default = one period for all.
 * @returns {EntryPart[]} Parts, in the order of the entries and of their lines.
 */
export function linkedEntryParts<E extends LinkableEntry>(entries: readonly E[], periodOf: ((day: string) => string) | null = () => 'all'): EntryPart<E>[] {
  /** A part before the offset, with the parts it is linked to. */
  type Linked = Omit<EntryPart<E>, 'remaining'> & { linkedIds: string[] };
  const parts: Linked[] = [];
  for (const entry of entries) {
    const { amounts, remainder } = splitAmounts(entry.amount, entry.lines);
    parts.push(
      ...entry.lines.map((line, index) => ({
        id: taggedKey('line', line.id),
        entry,
        line,
        date: line.date || entry.date,
        amount: fromCents(amounts[index]),
        linkedIds: [...line.linkedLines.map((linked) => taggedKey('line', linked.id)), ...line.linkedEntries.map((linked) => taggedKey('entry', linked.id))],
      })),
    );
    // What its lines leave (the whole entry without lines): the part a link to the entry links.
    if (remainder !== 0 || !entry.lines.length) {
      parts.push({
        id: taggedKey('entry', entry.id),
        entry,
        line: null,
        date: entry.date,
        amount: fromCents(remainder),
        linkedIds: [...entry.linkedEntries.map((linked) => taggedKey('entry', linked.id)), ...entry.linkedByLines.map((linked) => taggedKey('line', linked.id))],
      });
    }
  }
  const remaining = periodOf ? offsetLinkedMovements(parts.map((part) => ({ id: part.id, amount: part.amount, linkedIds: part.linkedIds, period: periodOf(part.date) }))) : null;
  return parts.map((part) => ({ id: part.id, entry: part.entry, line: part.line, date: part.date, amount: part.amount, remaining: remaining?.get(part.id) ?? part.amount }));
}

/**
 * Money in and out of actual entries, part by part (`linkedEntryParts`, one period for all), once linked money in and
 * out offset each other: each line of a split entry and what its lines leave count apart, in money in or money out
 * by their sign. The amount offset is what money in loses (money out loses as much).
 * @param {readonly LinkableEntry[]} entries Actual entries.
 * @returns {{ incoming: number, outgoing: number, offset: number }} Money in and out once offset, and the amount offset (€).
 */
export function linkedEntryTotals(entries: readonly LinkableEntry[]): { incoming: number; outgoing: number; offset: number } {
  let incoming = 0;
  let outgoing = 0;
  let gross = 0;
  for (const part of linkedEntryParts(entries)) {
    if (part.remaining > 0) incoming += part.remaining;
    else outgoing -= part.remaining;
    if (part.amount > 0) gross += part.amount;
  }
  return { incoming: round2(incoming), outgoing: round2(outgoing), offset: Math.max(0, round2(gross - incoming)) };
}

/** Columns of a bank statement in CSV (indexes from 0), as mapped at an import. */
export const statementMappingSchema = z.object({
  separator: z.enum([';', ',', '\t']),
  encoding: z.enum(FILE_ENCODINGS),
  /** Lines before the operations (titles…). */
  skipRows: z.number().int().min(0).max(50),
  dateColumn: z.number().int().min(0),
  dateFormat: z.enum(['DD/MM/YYYY', 'DD/MM/YY', 'YYYY-MM-DD', 'DD-MM-YYYY']),
  /** Columns joined into the label. */
  labelColumns: z.array(z.number().int().min(0)).min(1, 'Choisissez la colonne du libellé.').max(4),
  /** One signed amount column, or a debit and a credit column. */
  amountColumn: z.number().int().min(0).nullable(),
  debitColumn: z.number().int().min(0).nullable(),
  creditColumn: z.number().int().min(0).nullable(),
});
export type StatementMapping = z.infer<typeof statementMappingSchema>;

/** Operation read from a statement. */
export interface StatementRow {
  date: string;
  label: string;
  /** Signed: positive for money in. */
  amount: number;
}

/**
 * Amount of a statement cell: "1 234,56", "-12.50", "12,50 €"… (empty: null).
 * @param {string | undefined} value Cell.
 * @returns {number | null} Amount.
 */
function statementAmount(value: string | undefined): number | null {
  const cleaned = (value ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(/^\+/, '');
  if (!cleaned) return null;
  // The last "," or "." is the decimal mark; the others group thousands.
  const decimal = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'));
  const normalized = decimal >= 0 && cleaned.length - decimal - 1 <= 2 ? `${cleaned.slice(0, decimal).replace(/[.,]/g, '')}.${cleaned.slice(decimal + 1)}` : cleaned.replace(/[.,]/g, '');
  const amount = Number(normalized);
  return Number.isFinite(amount) ? round2(amount) : null;
}

/**
 * Date of a statement cell in its format (invalid: null).
 * @param {string | undefined} value Cell.
 * @param {StatementMapping['dateFormat']} format Format.
 * @returns {string | null} YYYY-MM-DD.
 */
function statementDate(value: string | undefined, format: StatementMapping['dateFormat']): string | null {
  const parts = (value ?? '').trim().split(/[/.-]/);
  if (parts.length !== 3) return null;
  const [first, month, day] = format === 'YYYY-MM-DD' ? parts : [parts[2], parts[1], parts[0]];
  let year = first;
  if (format === 'DD/MM/YY' || year.length === 2) year = `20${twoDigits(year)}`;
  const date = `${year.padStart(4, '0')}-${twoDigits(month)}-${twoDigits(day)}`;
  return isRealDay(date) ? date : null;
}

/**
 * Operations of a statement, read with its column mapping; lines without a valid date or amount are left out
 * (headers, totals…).
 * @param {string} text CSV text (decoded).
 * @param {StatementMapping} mapping Columns.
 * @returns {StatementRow[]} Operations.
 */
export function readStatement(text: string, mapping: StatementMapping): StatementRow[] {
  return parseCsv(text, mapping.separator)
    .slice(mapping.skipRows)
    .flatMap((cells) => {
      const date = statementDate(cells[mapping.dateColumn], mapping.dateFormat);
      const label = clipText(
        mapping.labelColumns
          .map((column) => (cells[column] ?? '').trim())
          .filter(Boolean)
          .join(' — ')
          .replace(/\s+/g, ' '),
      );
      let amount: number | null;
      if (mapping.amountColumn !== null) amount = statementAmount(cells[mapping.amountColumn]);
      else {
        const debit = mapping.debitColumn !== null ? statementAmount(cells[mapping.debitColumn]) : null;
        const credit = mapping.creditColumn !== null ? statementAmount(cells[mapping.creditColumn]) : null;
        amount = debit === null && credit === null ? null : (credit ?? 0) - Math.abs(debit ?? 0);
      }
      return date && label && amount ? [{ date, label, amount }] : [];
    });
}

/** Operations to create from a statement: each one new, or realizing a forecast. */
/** Refusal of an operation of a statement both realizing a forecast and being the debit of a card. */
export const STATEMENT_ROW_ONE_MATCH = 'Une opération réalise une prévision ou est le prélèvement d’une carte, pas les deux.';

export const statementImportSchema = z.object({
  accountId: z.string().min(1),
  mapping: statementMappingSchema.nullable(),
  rows: z
    .array(
      z.object({
        date: daySchema(),
        label: requiredText(),
        amount: amount.refine((value) => value !== 0, 'Montant nul.'),
        /** Forecast it realizes (its occurrence of that date). */
        forecastId: z.string().nullish(),
        occurrence: daySchema().nullish(),
        /** Debit of a deferred debit card it is (the card and the month debited): that month ticked « prélèvement effectué » on its day, no entry created. */
        cardDebit: z.object({ cardId: z.string().min(1, 'Choisissez la carte.'), month: monthSchema }).nullish(),
      }).refine((row) => !(row.forecastId && row.cardDebit), { path: ['cardDebit'], message: STATEMENT_ROW_ONE_MATCH }),
    )
    .min(1, 'Aucune opération à importer.')
    .max(2000, '2 000 opérations au plus.'),
});
export type StatementImportInput = z.input<typeof statementImportSchema>;
