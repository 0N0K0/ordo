import { z } from 'zod';
import { requiredText } from '../core/rules';
import { dayInMonth, monthFromIndex, monthIndex } from '../dates/months';
import { monthOfDay } from '../dates/days';
import { exceptionOn } from '../dates/rule-exceptions';
import type { Recurrence } from '../dates/recurrence';
import { daySchema } from '../dates/times';
import { monthSchema } from './treasury';

/**
 * Deferred debit card: on an account, with its payment method (that of its movements) and the day of the month it is
 * debited on (1 to 31; a day the month has not: its last day).
 */
export const treasuryCardSchema = z.object({
  label: requiredText(),
  accountId: z.string().min(1, 'Le compte est requis.'),
  methodId: z.string().min(1, 'Le moyen de paiement est requis.'),
  debitDay: z.number({ error: 'Jour attendu.' }).int('Jour entier attendu.').min(1, 'Entre 1 et 31.').max(31, 'Entre 1 et 31.'),
});
export type TreasuryCardInput = z.input<typeof treasuryCardSchema>;

/** A month of a card ticked « prélèvement effectué » on a day, or no longer (`date` null). */
export const cardDebitDoneSchema = z.object({
  cardId: z.string().min(1, 'Choisissez la carte.'),
  month: monthSchema,
  date: daySchema().nullable(),
});
export type CardDebitDoneInput = z.input<typeof cardDebitDoneSchema>;

/** Months of the debits of cards read (YYYY-MM; no first month: since the first), or the days of the months ticked. */
export const cardDebitRangeSchema = z.object({
  fromMonth: monthSchema.nullish(),
  toMonth: monthSchema,
  doneFrom: daySchema().nullish(),
  doneTo: daySchema().nullish(),
});

/**
 * Day a card is debited in a month, in theory: its day of debit, the last day of a month that has not that day.
 * @param {string} month Month, YYYY-MM.
 * @param {number} debitDay Day of debit of the card (1 to 31).
 * @returns {string} YYYY-MM-DD.
 */
export function cardDebitDay(month: string, debitDay: number): string {
  const index = monthIndex(month);
  return dayInMonth(Math.floor(index / 12), (index % 12) + 1, debitDay);
}

/** A movement on a card as `occurrenceDebitMonth` reads it. */
export interface CardMovement {
  /** Its first day (that of an actual entry, of a simple forecast, of the first occurrence of a repeated one). */
  date: string;
  /** Month the card debits it (a repeated forecast: its first occurrence), YYYY-MM. */
  debitMonth: string;
  /** Its rule read with its exceptions (`storedRepetition`); none: not a repeated forecast. */
  rule: Recurrence | null;
}

/**
 * Month a card debits an occurrence of a movement on it: that of its exception « modifiée » when it gives one; else
 * the month of the occurrence shifted as the month of debit of the movement is from the month of its first day (a
 * repeated forecast debited the same month, or the next one, each occurrence the same); the month of debit of an
 * actual entry or a simple forecast.
 * @param {CardMovement} movement Movement on a card.
 * @param {string} day Day of the rule of the occurrence (an actual entry, a simple forecast: its day).
 * @returns {string} Month, YYYY-MM.
 */
export function occurrenceDebitMonth(movement: CardMovement, day: string): string {
  const changed = movement.rule ? exceptionOn(movement.rule, day) : undefined;
  if (changed?.kind === 'MOVED' && changed.debitMonth) return changed.debitMonth;
  return monthFromIndex(monthIndex(day) + monthIndex(movement.debitMonth) - monthIndex(monthOfDay(movement.date)));
}

/**
 * Whether an expected movement of the forecast changes the balance of its account: every one but those on a card,
 * which the debit of their card (`CARD_DEBIT`) stands for.
 * @param {{ kind: string, cardId?: string | null }} item Expected movement.
 * @returns {boolean} It counts in the balance.
 */
export const movesAccount = (item: { kind: string; cardId?: string | null }): boolean => item.kind === 'CARD_DEBIT' || !item.cardId;
