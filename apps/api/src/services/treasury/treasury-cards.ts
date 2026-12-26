import { deletingFilterValues } from '../workspaces/saved-filters';
import {
  cardDebitDay,
  cardDebitRangeSchema,
  cardDebitDoneSchema,
  clipText,
  formatDay,
  forecastOccurrences,
  lastDayOfMonth,
  monthOfDate,
  occurrenceDebitMonth,
  parseDay,
  ruleExceptions,
  shiftMonth,
  storedRepetition,
  toCents,
  treasuryCardSchema,
  type CardDebitDoneInput,
  type TreasuryCardInput,
} from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma, TreasuryCard } from '../../generated/prisma/client';
import { clientError, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { assertActive, findActive } from '../core/archive';
import { decimalCents } from '../core/decimal';
import { NOT_DRAFT } from '../core/drafts';
import { deleteOrNotFound } from '../core/lookup';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { checkedPatch } from '../core/patch';
import type { SettingsListRows } from '../core/settings-lists';
import { assertMethodFor } from './treasury-settings';
import { occurringForecast, REALIZATIONS } from './treasury-occurrences';

/** Refusal of a label another card of the workspace has (archived ones included). */
const CARD_LABEL_TAKEN = 'Une carte porte déjà ce libellé.';
/** Refusal of an account given to a movement on a card: it is the card's. */
export const ACCOUNT_OF_CARD = 'Le compte suit la carte.';
/** Refusal of a payment method given to a movement on a card: it is the card's. */
export const METHOD_OF_CARD = 'Le moyen de paiement suit la carte.';

/**
 * Checks the payment method of a card serves the directions of its movements (`assertMethodFor`): money in when one
 * of them is, money out when one of them is.
 * @param {string} cardId Card.
 * @param {string} methodId Payment method.
 * @returns {Promise<void>}
 */
async function assertMethodServes(cardId: string, methodId: string): Promise<void> {
  if (await prisma.treasuryEntry.count({ where: { cardId, amount: { gt: 0 } } })) await assertMethodFor(methodId, true);
  if (await prisma.treasuryEntry.count({ where: { cardId, amount: { lt: 0 } } })) await assertMethodFor(methodId, false);
}

/**
 * Creates a deferred debit card at the end of the list: its account and its payment method exist and are not archived;
 * a label another card has is refused (« Une carte porte déjà ce libellé. »).
 * @param {TreasuryCardInput} input Card.
 * @returns {Promise<TreasuryCard>} Card.
 */
export async function createCard(input: TreasuryCardInput): Promise<TreasuryCard> {
  const data = parseInput(treasuryCardSchema, input);
  await assertActive(prisma.treasuryAccount, data.accountId, 'Compte', { field: 'accountId', missingField: 'accountId' });
  await assertActive(prisma.treasuryPaymentMethod, data.methodId, 'Moyen de paiement', { field: 'methodId', missingField: 'methodId' });
  const position = await nextPositionIn('treasuryCard');
  return prisma.treasuryCard.create({ data: { ...data, position } }).catch((error: unknown) => rethrowUnique(error, CARD_LABEL_TAKEN));
}

/**
 * Changes some fields of a card (`undefined`: unchanged), checked as the whole card; not an archived one (restore it
 * first). An account or a payment method newly given exists and is not archived; its payment method serves the
 * directions of its movements. Its movements follow its account and its payment method (the keys holding them, in the
 * database). Only the fields given written.
 * @param {string} id Card id.
 * @param {Partial<TreasuryCardInput>} changes Fields given.
 * @returns {Promise<TreasuryCard>} Card.
 */
export async function updateCard(id: string, changes: Partial<TreasuryCardInput>): Promise<TreasuryCard> {
  const card = await findActive(prisma.treasuryCard, id, 'Carte');
  const { given } = checkedPatch(treasuryCardSchema, { label: card.label, accountId: card.accountId, methodId: card.methodId, debitDay: card.debitDay }, changes);
  if (given.accountId) await assertActive(prisma.treasuryAccount, given.accountId, 'Compte', { keep: card.accountId, field: 'accountId', missingField: 'accountId' });
  if (given.methodId) {
    await assertActive(prisma.treasuryPaymentMethod, given.methodId, 'Moyen de paiement', { keep: card.methodId, field: 'methodId', missingField: 'methodId' });
    await assertMethodServes(id, given.methodId);
  }
  return prisma.treasuryCard.update({ where: { id }, data: given }).catch((error: unknown) => rethrowUnique(error, CARD_LABEL_TAKEN));
}

/**
 * Deletes a card without movements (such a card is archived instead); its months debited go with it.
 * @param {string} id Card id.
 * @returns {Promise<void>}
 */
export async function deleteCard(id: string): Promise<void> {
  if (await prisma.treasuryEntry.count({ where: { cardId: id } })) throw clientError('BAD_USER_INPUT', 'Cette carte a des mouvements : archivez-la plutôt.');
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.treasuryCard.deleteMany({ where: { id } }), 'Carte'));
}

/** Writes of the cards as a settings list (their look and order). */
export const TREASURY_CARD_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryCard.update({ where: { id }, data }),
};

/**
 * A card a movement is put on, its account and payment method those of the movement: it exists (« Carte »
 * introuvable, under `cardId`) and, newly given, is not archived.
 * @param {string} cardId Card.
 * @param {string | null | undefined} kept Card the movement is on already (stays valid, archived or not).
 * @returns {Promise<{ accountId: string, methodId: string }>} Its account and payment method.
 */
export async function cardOfMovement(cardId: string, kept: string | null | undefined): Promise<{ accountId: string; methodId: string }> {
  await assertActive(prisma.treasuryCard, cardId, 'Carte', { keep: kept, field: 'cardId', missingField: 'cardId' });
  return orNotFound(prisma.treasuryCard.findUnique({ where: { id: cardId }, select: { accountId: true, methodId: true } }), 'Carte');
}

/**
 * Ticks a month of a card « prélèvement effectué » on a day (its debit actual that day), or no longer (`date` null: its
 * debit expected again). The card exists (archived or not: its debits still count).
 * @param {CardDebitDoneInput} input Card, month and day.
 * @returns {Promise<void>}
 */
export async function setCardDebitDone(input: CardDebitDoneInput): Promise<void> {
  const { cardId, month, date } = parseInput(cardDebitDoneSchema, input);
  await orNotFound(prisma.treasuryCard.findUnique({ where: { id: cardId }, select: { id: true } }), 'Carte');
  const key = { cardId, month: parseDay(`${month}-01`) };
  if (!date) {
    await prisma.treasuryCardDebitDone.deleteMany({ where: key });
    return;
  }
  await prisma.treasuryCardDebitDone.upsert({ where: { cardId_month: key }, create: { ...key, doneOn: parseDay(date) }, update: { doneOn: parseDay(date) } });
}

/**
 * Ticks a month of a card « prélèvement effectué » on a day when it is not ticked yet (the debit of a statement): a
 * month ticked already, even at the same time by another writer, is refused (the key of the row, in the database).
 * @param {{ cardId: string, month: string, date: string }} debit Card, month (YYYY-MM) and day.
 * @param {string} refusal Refusal of a month ticked already.
 * @returns {Promise<void>}
 */
export async function tickCardDebitOnce(debit: { cardId: string; month: string; date: string }, refusal: string): Promise<void> {
  await prisma.treasuryCardDebitDone
    .create({ data: { cardId: debit.cardId, month: parseDay(`${debit.month}-01`), doneOn: parseDay(debit.date) } })
    .catch((error: unknown) => rethrowUnique(error, refusal, 'cardDebit'));
}

/** An occurrence of a forecast on a card counted in the debit of a month: still expected, its parts not realized. */
export interface CardOccurrence {
  entryId: string;
  /** Day of the rule (a simple forecast: its day). */
  occurrence: string;
  /** Signed amount still expected, in cents. */
  amount: number;
  /**
   * Counted in the total: false for an occurrence of a month ticked « prélèvement effectué » (not realized yet: that
   * month counts its actual movements only) and for one of a draft (it counts nowhere).
   */
  counted: boolean;
}

/**
 * Debit of a card for a month (computed, never stored): the total of its actual movements and of the occurrences of
 * its forecasts still expected of that month, on its day of debit in theory (expected) until the month is ticked
 * « prélèvement effectué », then on that day (actual), of its actual movements only.
 */
export interface CardDebit {
  cardId: string;
  /** Label of the card. */
  label: string;
  accountId: string;
  /** Month debited, YYYY-MM. */
  month: string;
  /** Day of debit in theory (`cardDebitDay`). */
  day: string;
  /** Day ticked « prélèvement effectué » (none: still expected). */
  doneOn: string | null;
  /** Its day: the day ticked, else the day in theory. */
  date: string;
  status: 'ACTUAL' | 'FORECAST';
  /** Signed total, in cents. */
  amount: number;
  /** The card is archived: its debits still count. */
  archived: boolean;
  /** Movements of the month: its actual entries and its forecasts (a repeated one in each month it counts in). */
  entryIds: string[];
  /** Occurrences of its forecasts still expected (a simple forecast: one), counted or not (`counted`). */
  occurrences: CardOccurrence[];
}

/** Which debits of cards `cardDebits` reads. */
export interface CardDebitFilter {
  /** Cards (none given: all). Optional. */
  cardIds?: readonly string[];
  /** Accounts of the cards (none given: all). Optional. */
  accountIds?: readonly string[];
  /** First month (YYYY-MM; none: since the first). Optional. */
  fromMonth?: string | null;
  /** Last month (YYYY-MM), included: a repeated forecast has no end. */
  toMonth: string;
  /** Only the months ticked « prélèvement effectué » on a day of this range (both included; a bound left out: none). Optional. */
  done?: { from?: string | null; to?: string | null };
  /** The occurrences of draft forecasts listed too, never counted (a month of drafts only: a debit of 0). Optional. Default = left out. */
  drafts?: boolean;
}

/** What is read of a forecast on a card to count its occurrences. */
const CARD_FORECAST = { ...REALIZATIONS, lines: { orderBy: BY_POSITION, select: { id: true, mode: true, value: true } } } as const;

/**
 * Days of the occurrences of a repeated forecast to read for some months of debit: from the month before the first
 * (an occurrence debited the next month) to the end of the last, widened to the days of its occurrences « modifiées »
 * to another month.
 * @param {{ date: string, rule: Prisma.JsonValue | null, exceptions: Prisma.JsonValue }} forecast Forecast (its first day, rule and exceptions).
 * @param {string | null} fromMonth First month (none: since its first day).
 * @param {string} toMonth Last month.
 * @returns {{ from: string, to: string }} Days, both included.
 */
function occurrenceDays(forecast: { date: string; rule: Prisma.JsonValue | null; exceptions: Prisma.JsonValue }, fromMonth: string | null, toMonth: string): { from: string; to: string } {
  const moved = ruleExceptions(storedRepetition(forecast.rule, forecast.exceptions))
    .filter((exception) => exception.debitMonth)
    .map((exception) => exception.date);
  const from = [fromMonth ? shiftMonth(fromMonth, -1) : forecast.date, ...moved].sort()[0];
  const to = [lastDayOfMonth(toMonth), ...moved].sort().reverse()[0];
  return { from, to };
}

/**
 * Debits of cards by card and month (`CardDebit`), in the order of the cards then of the months: each month a card
 * has a movement or an occurrence of a forecast in (by their month of debit: `occurrenceDebitMonth`), or ticked
 * « prélèvement effectué ». Its actual movements count, archived ones included; its forecasts, the occurrences still
 * expected (`forecastOccurrences`: neither « annulées » nor realized, their parts not realized, a « modifiée » one for
 * its other amount), overdue ones included, but in a month ticked (its actual movements only: they are listed, not
 * counted). Drafts are left out, or listed without counting (`drafts`).
 * @param {CardDebitFilter} filter Cards, accounts, months, months ticked.
 * @returns {Promise<CardDebit[]>} Debits.
 */
export async function cardDebits(filter: CardDebitFilter): Promise<CardDebit[]> {
  // Months and days well formed (« Mois invalide. », « Date invalide. »).
  parseInput(cardDebitRangeSchema, { fromMonth: filter.fromMonth, toMonth: filter.toMonth, doneFrom: filter.done?.from, doneTo: filter.done?.to });
  const cards = await prisma.treasuryCard.findMany({
    where: { ...(filter.cardIds && { id: { in: [...filter.cardIds] } }), ...(filter.accountIds && { accountId: { in: [...filter.accountIds] } }) },
    orderBy: BY_POSITION,
  });
  if (!cards.length) return [];
  const cardIds = cards.map((card) => card.id);
  const doneRows = await prisma.treasuryCardDebitDone.findMany({
    where: {
      cardId: { in: cardIds },
      ...(filter.done
        ? { doneOn: { ...(filter.done.from && { gte: parseDay(filter.done.from) }), ...(filter.done.to && { lte: parseDay(filter.done.to) }) } }
        : { month: { ...(filter.fromMonth && { gte: parseDay(`${filter.fromMonth}-01`) }), lte: parseDay(`${filter.toMonth}-01`) } }),
    },
  });
  const doneOf = new Map(doneRows.map((row) => [`${row.cardId} ${monthOfDate(row.month)}`, formatDay(row.doneOn)]));
  // The months read: those ticked in the range asked for, or the months asked for.
  const months = filter.done ? doneRows.map((row) => monthOfDate(row.month)).sort() : [];
  if (filter.done && !months.length) return [];
  const fromMonth = filter.done ? months[0] : (filter.fromMonth ?? null);
  const toMonth = filter.done ? months[months.length - 1] : filter.toMonth;
  /**
   * Whether a month of a card is read.
   * @param {string} key Card and month (`${cardId} ${month}`).
   * @param {string} month Month.
   * @returns {boolean} Read.
   */
  const wanted = (key: string, month: string) => (filter.done ? doneOf.has(key) : (!fromMonth || month >= fromMonth) && month <= toMonth);
  const totals = new Map<string, { amount: number; entryIds: Set<string>; occurrences: CardOccurrence[] }>();
  /**
   * Totals of a month of a card, created when missing.
   * @param {string} key Card and month.
   * @returns {{ amount: number, entryIds: Set<string>, occurrences: CardOccurrence[] }} Totals.
   */
  const totalOf = (key: string) => {
    const total = totals.get(key) ?? { amount: 0, entryIds: new Set<string>(), occurrences: [] };
    totals.set(key, total);
    return total;
  };
  const monthRange = { ...(fromMonth && { gte: parseDay(`${fromMonth}-01`) }), lte: parseDay(`${toMonth}-01`) };
  const actual = await prisma.treasuryEntry.findMany({
    where: { status: 'ACTUAL', cardId: { in: cardIds }, debitMonth: monthRange },
    select: { id: true, cardId: true, debitMonth: true, amount: true },
  });
  for (const entry of actual) {
    const key = `${entry.cardId} ${monthOfDate(entry.debitMonth as Date)}`;
    if (!wanted(key, monthOfDate(entry.debitMonth as Date))) continue;
    const total = totalOf(key);
    total.amount += decimalCents(entry.amount);
    total.entryIds.add(entry.id);
  }
  // A forecast that is a draft counts nowhere: neither in a total nor as a month of a card (listed only when asked).
  const forecasts = await prisma.treasuryEntry.findMany({ where: { status: 'FORECAST', cardId: { in: cardIds }, ...(!filter.drafts && NOT_DRAFT) }, include: CARD_FORECAST });
  for (const forecast of forecasts) {
    const read = occurringForecast(forecast);
    const movement = { date: read.date, debitMonth: monthOfDate(forecast.debitMonth as Date), rule: read.rule };
    const days = read.rule ? occurrenceDays({ date: read.date, rule: forecast.recurrence, exceptions: forecast.exceptions }, fromMonth, toMonth) : { from: read.date, to: read.date };
    for (const occurrence of forecastOccurrences(read, days.from, days.to)) {
      const month = occurrenceDebitMonth(movement, occurrence.date);
      const key = `${forecast.cardId} ${month}`;
      if (!wanted(key, month)) continue;
      const total = totalOf(key);
      // A month ticked counts its actual movements only: an occurrence not realized yet is listed, not counted.
      const counted = !forecast.draft && !doneOf.has(key);
      if (counted) total.amount += toCents(occurrence.amount);
      total.entryIds.add(forecast.id);
      total.occurrences.push({ entryId: forecast.id, occurrence: occurrence.date, amount: toCents(occurrence.amount), counted });
    }
  }
  // A month ticked without movement: a debit of 0.
  for (const key of doneOf.keys()) if (wanted(key, key.split(' ')[1])) totalOf(key);
  return cards.flatMap((card) =>
    [...totals.entries()]
      .filter(([key]) => key.startsWith(`${card.id} `))
      .map(([key, total]) => {
        const month = key.split(' ')[1];
        const day = cardDebitDay(month, card.debitDay);
        const doneOn = doneOf.get(key) ?? null;
        return {
          cardId: card.id,
          label: card.label,
          accountId: card.accountId,
          month,
          day,
          doneOn,
          date: doneOn ?? day,
          status: doneOn ? ('ACTUAL' as const) : ('FORECAST' as const),
          amount: total.amount,
          archived: card.archivedAt !== null,
          entryIds: [...total.entryIds],
          occurrences: total.occurrences,
        };
      })
      .sort((a, b) => a.month.localeCompare(b.month)),
  );
}

/**
 * Label of the debit of a card, as its line in the forecast and in the movements reads (clipped to fit).
 * @param {string} cardLabel Label of the card.
 * @returns {string} Label.
 */
export const cardDebitLabel = (cardLabel: string): string => clipText(`Prélèvement de la carte ${cardLabel}`);
