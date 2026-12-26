import { daysBetween, lastDayOfMonth, monthFromIndex, monthIndex, toCents, type TableFilterGroup } from '@ordo/shared';
import { monthOfDay } from '../../../lib/dates';
import { countOf } from '../../../lib/text';
import type { ProjectionItem, TreasuryEntry } from '../api';
import type { AnyEntry } from './entry-env';
import type { EntryValues } from './entry-values';

/** Value of the tab of the deferred debit cards (search parameter `tab`). */
export const CARDS_TAB = 'cards';

/** Search parameters of the period of a card in its tab: the card and the month of debit filtered. */
export const CARD_PARAM = 'card';
export const DEBIT_MONTH_PARAM = 'month';

/** Search parameter of the account chosen on the treasury page (none: all open accounts). */
export const ACCOUNT_PARAM = 'account';

/** A card as the movements on it read it: its account and payment method. */
export interface CardOfEntry {
  id: string;
  accountId: string;
  methodId: string;
}

/**
 * Whether the tab of the deferred debit cards shows: once a card exists (archived ones included: their debits still
 * count).
 * @param {readonly unknown[] | undefined} cards Cards (none yet: still loading).
 * @returns {boolean} Shown.
 */
export const cardsTabShown = (cards: readonly unknown[] | undefined): boolean => (cards?.length ?? 0) > 0;

/**
 * Change of a movement put on a card or taken off it, in its form: on a card, its account and payment method are the
 * card's and it gets a month of debit (the one it has, else the month of its day); off any card, it keeps the account
 * and the payment method it had, without month of debit.
 * @param {CardOfEntry | undefined} card Card chosen; none: on no card.
 * @param {Pick<EntryValues, 'date' | 'debitMonth'>} values Values of the movement.
 * @returns {Partial<EntryValues>} Change.
 */
export function cardChange(card: CardOfEntry | undefined, values: Pick<EntryValues, 'date' | 'debitMonth'>): Partial<EntryValues> {
  if (!card) return { cardId: null, debitMonth: null };
  return { cardId: card.id, accountId: card.accountId, methodId: card.methodId, debitMonth: values.debitMonth ?? (values.date ? monthOfDay(values.date) : null) };
}

/**
 * Months between the first day of a movement on a card and its month of debit: 0, debited the same month; 1, the next
 * one (a repeated forecast: each occurrence the same).
 * @param {Pick<EntryValues, 'date' | 'debitMonth'>} values Values of the movement.
 * @returns {number} Shift; 0 without month of debit or day.
 */
export const debitShift = ({ date, debitMonth }: Pick<EntryValues, 'date' | 'debitMonth'>): number => (date && debitMonth ? monthIndex(debitMonth) - monthIndex(date) : 0);

/**
 * Month of debit of a movement whose first day is `date`, debited `shift` months after it.
 * @param {string} date First day, YYYY-MM-DD.
 * @param {number} shift Months after (0: the same month, 1: the next one).
 * @returns {string} Month, YYYY-MM.
 */
export const shiftedDebitMonth = (date: string, shift: number): string => monthFromIndex(monthIndex(date) + shift);

/**
 * Starting values of a new movement or forecast on a card for a month of debit (from the tab of the cards): the card,
 * its account and payment method, the month; a month gone, the last day of that month as its day (never debited
 * before its day: a purchase forgotten of that month).
 * @param {CardOfEntry} card Card.
 * @param {string} month Month of debit, YYYY-MM.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {Partial<EntryValues>} Values.
 */
export const cardPrefill = (card: CardOfEntry, month: string, today: string): Partial<EntryValues> => ({
  cardId: card.id,
  accountId: card.accountId,
  methodId: card.methodId,
  debitMonth: month,
  ...(month < monthOfDay(today) && { date: lastDayOfMonth(month) }),
});

/**
 * Search of the link to the period of a card in its tab: the tab, the card and the month filtered there; the account
 * chosen on the page kept.
 * @param {string} cardId Card.
 * @param {string} month Month of debit, YYYY-MM.
 * @param {string | null} accountId Account chosen on the page (none: all).
 * @returns {string} Search, « ?tab=cards&card=…&month=… ».
 */
export function cardPeriodSearch(cardId: string, month: string, accountId: string | null): string {
  const params = new URLSearchParams({ tab: CARDS_TAB, [CARD_PARAM]: cardId, [DEBIT_MONTH_PARAM]: month });
  if (accountId) params.set(ACCOUNT_PARAM, accountId);
  return `?${params.toString()}`;
}

/** A debit of a card as its rows read it (`treasuryCardDebits`). */
export interface CardDebitOf {
  cardId: string;
  /** « Prélèvement de la carte X ». */
  label: string;
  accountId: string;
  month: string;
  /** Day of debit in theory. */
  day: string;
  /** Day ticked « prélèvement effectué »; none: still expected. */
  doneOn: string | null;
  /** Its day: the day ticked, else the day in theory. */
  date: string;
  /** ACTUAL once ticked, else FORECAST. */
  status: string;
  amount: number;
  /** The card is archived (its debits still count). */
  archived: boolean;
  entries: readonly { id: string }[];
  /** Occurrences still expected; not counted in a month ticked (not realized yet) nor for a draft. */
  occurrences: readonly { entryId: string; occurrence: string; amount: number; counted: boolean }[];
}

/** Row of the tab of the cards: the debit of a card for a month, or a movement of it (an actual one, or an occurrence still expected of a forecast) under it. */
export type CardRow =
  | { kind: 'debit'; key: string; debit: CardDebitOf }
  | { kind: 'entry'; key: string; debit: CardDebitOf; entry: AnyEntry; date: string; amount: number; occurrence: string | null; counted: boolean };

/**
 * Key of the debit of a card for a month (its row, the parent of its movements).
 * @param {{ cardId: string, month: string }} debit Debit.
 * @returns {string} Key.
 */
export const debitKey = ({ cardId, month }: { cardId: string; month: string }): string => `${cardId}:${month}`;

/**
 * Rows of the tab of the cards: each debit, then under it its actual movements (on their day) and each occurrence still
 * expected of its forecasts (on its day, of the amount still expected; `counted`: in the total of the debit, not in a
 * month ticked nor for a draft); a movement not loaded is left out.
 * @param {readonly CardDebitOf[]} debits Debits, by card then month.
 * @param {ReadonlyMap<string, AnyEntry>} entries Movements and forecasts by id.
 * @returns {CardRow[]} Rows.
 */
export function cardRows(debits: readonly CardDebitOf[], entries: ReadonlyMap<string, AnyEntry>): CardRow[] {
  return debits.flatMap((debit) => {
    const key = debitKey(debit);
    const actual = debit.entries.flatMap(({ id }) => {
      const entry = entries.get(id);
      return entry && entry.status === 'ACTUAL' ? [{ kind: 'entry' as const, key: `${key}:${id}`, debit, entry, date: entry.date, amount: entry.amount, occurrence: null, counted: true }] : [];
    });
    const expected = debit.occurrences.flatMap((occurrence) => {
      const entry = entries.get(occurrence.entryId);
      return entry
        ? [
            {
              kind: 'entry' as const,
              key: `${key}:${occurrence.entryId}:${occurrence.occurrence}`,
              debit,
              entry,
              date: occurrence.occurrence,
              amount: occurrence.amount,
              occurrence: occurrence.occurrence,
              counted: occurrence.counted,
            },
          ]
        : [];
    });
    return [{ kind: 'debit' as const, key, debit }, ...[...actual, ...expected].sort((a, b) => a.date.localeCompare(b.date))];
  });
}

/** Start of the id of the row of the debit of a card among the movements (never that of a stored movement). */
const DEBIT_ENTRY_PREFIX = 'card-debit:';

/** A debit of a card as the movements of its account show it. */
export interface DebitAsEntry {
  cardId: string;
  month: string;
  label: string;
  accountId: string;
  date: string;
  amount: number;
}

/**
 * The debit of a card ticked « prélèvement effectué », as a row of the movements of its account: on the day ticked, of
 * its total, without anything else (computed, read only: `isDebitEntry`); its id is never that of a movement.
 * @param {DebitAsEntry} debit Debit.
 * @param {string} accountLabel Label of its account.
 * @returns {TreasuryEntry} Row.
 */
export function debitEntry(debit: DebitAsEntry, accountLabel: string): TreasuryEntry {
  return {
    id: `${DEBIT_ENTRY_PREFIX}${debitKey(debit)}`,
    archived: false,
    draft: false,
    accountId: debit.accountId,
    accountLabel,
    status: 'ACTUAL',
    date: debit.date,
    valueDate: debit.date,
    label: debit.label,
    amount: debit.amount,
    pointed: false,
    pointedOccurrences: [],
    categoryIds: [],
    contextId: null,
    methodId: null,
    methodLabel: null,
    cardId: debit.cardId,
    debitMonth: debit.month,
    clientId: null,
    counterpartyId: null,
    payerName: null,
    projectId: null,
    note: null,
    url: null,
    recurrence: null,
    exceptions: null,
    realizedDate: null,
    realizedPartLabel: null,
    linkedEntries: [],
    realizedForecast: null,
    realizations: [],
    lines: [],
    linkedByLines: [],
    allocations: [],
    documents: [],
  };
}

/**
 * Whether a row of the movements is the debit of a card (`debitEntry`): computed, read only.
 * @param {{ id: string }} entry Row.
 * @returns {boolean} A debit.
 */
export const isDebitEntry = (entry: { id: string }): boolean => entry.id.startsWith(DEBIT_ENTRY_PREFIX);

/**
 * An occurrence still expected of a forecast on a card, as the expected movement its realization reads
 * (`RealizeForm`): its day (that of the rule), its label, the amount counted, its forecast.
 * @param {Extract<CardRow, { kind: 'entry' }>} row Row of the occurrence.
 * @param {string} today Today, YYYY-MM-DD (passed: overdue).
 * @returns {ProjectionItem} Expected movement.
 */
export function occurrenceItem(row: Extract<CardRow, { kind: 'entry' }>, today: string): ProjectionItem {
  return {
    date: row.date,
    dueDate: row.date,
    label: row.entry.label,
    payerName: row.entry.payerName ?? null,
    amount: row.amount,
    kind: 'FORECAST',
    overdue: row.date < today,
    entryId: row.entry.id,
    documentId: null,
    importedDocumentId: null,
    recurringInvoiceId: null,
    occurrenceDate: row.occurrence,
    accountId: row.entry.accountId,
    archived: row.entry.archived,
    draft: false,
    cardId: row.debit.cardId,
    debitMonth: row.debit.month,
    debitDoneOn: null,
    parts: [],
  };
}

/**
 * Filter of the tab of the cards on the period of a card: its card and its month of debit (a link from its debit).
 * @param {string} cardId Card.
 * @param {string} month Month of debit, YYYY-MM.
 * @returns {TableFilterGroup} Filter.
 */
export const periodFilter = (cardId: string, month: string): TableFilterGroup => ({
  type: 'group',
  id: 'root',
  combinator: 'and',
  children: [
    { type: 'condition', id: 'card', field: 'card', operator: 'in', value: [cardId] },
    { type: 'condition', id: 'debitMonth', field: 'debitMonth', operator: 'in', value: [month] },
  ],
});

/** A debit of a card an operation of a bank statement is (`statementDebits`). */
export interface StatementDebit {
  cardId: string;
  /** Month debited, YYYY-MM. */
  month: string;
  /** « Prélèvement de la carte X ». */
  label: string;
  /** Total computed. */
  amount: number;
  /** Of the amount of the operation: ticked by default. */
  exact: boolean;
}

/**
 * Debits of cards that operations of a bank statement are: each debit of a card of the account not ticked « prélèvement
 * effectué » yet goes to the operation of the same direction, within `days` days of its day in theory, of the same
 * amount (for every debit first), else of the closest amount (then the closest day), each operation once; of the same amount, `exact` (ticked by default; else proposed
 * unticked, its total computed told: the bank may have debited another amount).
 * @param {readonly { key: number, date: string, amount: number }[]} rows Operations left (neither duplicates nor realizing a forecast).
 * @param {readonly CardDebitOf[]} debits Debits of the cards.
 * @param {string} accountId Account of the statement.
 * @param {number} days Days apart at most.
 * @returns {Map<number, StatementDebit>} Debit of each operation that is one, by its key.
 */
export function statementDebits(rows: readonly { key: number; date: string; amount: number }[], debits: readonly CardDebitOf[], accountId: string, days: number): Map<number, StatementDebit> {
  const found = new Map<number, StatementDebit>();
  const open = debits.filter((debit) => debit.accountId === accountId && !debit.doneOn && debit.amount !== 0);
  const taken = new Set<CardDebitOf>();
  /**
   * Operations near a debit, not taken yet, of its direction.
   * @param {CardDebitOf} debit Debit.
   * @returns {{ key: number, date: string, amount: number }[]} Operations.
   */
  const near = (debit: CardDebitOf) => rows.filter((row) => !found.has(row.key) && Math.sign(row.amount) === Math.sign(debit.amount) && Math.abs(daysBetween(debit.day, row.date)) <= days);
  /**
   * Gives an operation to a debit.
   * @param {CardDebitOf} debit Debit.
   * @param {{ key: number, amount: number }} row Operation.
   * @returns {void}
   */
  const give = (debit: CardDebitOf, row: { key: number; amount: number }) => {
    taken.add(debit);
    found.set(row.key, { cardId: debit.cardId, month: debit.month, label: debit.label, amount: debit.amount, exact: toCents(row.amount) === toCents(debit.amount) });
  };
  // The same amount first, for every debit (another debit never takes it), then the closest.
  for (const debit of open) {
    const same = near(debit).find((row) => toCents(row.amount) === toCents(debit.amount));
    if (same) give(debit, same);
  }
  for (const debit of open) {
    if (taken.has(debit)) continue;
    const [closest] = near(debit).sort(
      (a, b) => Math.abs(toCents(a.amount) - toCents(debit.amount)) - Math.abs(toCents(b.amount) - toCents(debit.amount)) || Math.abs(daysBetween(debit.day, a.date)) - Math.abs(daysBetween(debit.day, b.date)),
    );
    if (closest) give(debit, closest);
  }
  return found;
}

/**
 * Toast of movements put on a card: « « Livre » mis sur la carte « Visa ». », « 3 mouvements mis sur la carte « Visa ». ».
 * @param {readonly { label: string }[]} entries Movements.
 * @param {string} card Label of the card.
 * @returns {string} Message.
 */
export const putOnCardText = (entries: readonly { label: string }[], card: string): string =>
  `${entries.length === 1 ? `« ${entries[0].label} »` : countOf(entries.length, 'mouvement')} mis sur la carte « ${card} ».`;
