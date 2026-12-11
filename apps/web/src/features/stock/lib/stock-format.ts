import { addDays } from '@ordo/shared';
import type { ColumnState } from '../../../components/data-table/table/state-column';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';

/**
 * First date among some lots (of a product at a place: the one to use first).
 * @param {{ lots: readonly { expiresAt?: string | null }[] }} line Line of the stock.
 * @returns {string | null} YYYY-MM-DD.
 */
export const nextExpiry = (line: { lots: readonly { expiresAt?: string | null }[] }): string | null =>
  line.lots
    .map((lot) => lot.expiresAt || null)
    .filter((date): date is string => date !== null)
    .sort()[0] ?? null;

/** Days before its date a lot is « bientôt périmé » (that day included): the badge of the table and « Bientôt périmés ». */
export const EXPIRY_SOON_DAYS = 3;

/** How close its date is for a lot: past (« Périmé »), within `EXPIRY_SOON_DAYS` (« Bientôt périmé »), or later. */
export type ExpiryStatus = 'EXPIRED' | 'SOON' | 'LATER';

/**
 * How close a date of expiry is, read on a day: before it, expired; up to `EXPIRY_SOON_DAYS` days after it (included),
 * soon; later otherwise (the date itself is still good: « à consommer avant »… that day).
 * @param {string} date Date of expiry (YYYY-MM-DD).
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {ExpiryStatus} Status.
 */
export const expiryStatus = (date: string, today: string): ExpiryStatus => (date < today ? 'EXPIRED' : date <= addDays(today, EXPIRY_SOON_DAYS) ? 'SOON' : 'LATER');

/**
 * How close the first date of the lots of a line is (`nextExpiry`, `expiryStatus`): the state of the column
 * « Péremption » of the stock; null without date.
 * @param {{ lots: readonly { expiresAt?: string | null }[] }} line Line of the stock.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {ExpiryStatus | null} Status.
 */
export function lineExpiryStatus(line: { lots: readonly { expiresAt?: string | null }[] }, today: string): ExpiryStatus | null {
  const first = nextExpiry(line);
  return first ? expiryStatus(first, today) : null;
}

/**
 * States of the column « Péremption » of the stock (`lineExpiryStatus`), in their order: « Périmé » red (error),
 * « Bientôt périmé » orange (warning), « Plus tard » gray; also the colours of `ExpiryBadge`.
 */
export const EXPIRY_STATES: ColumnState<ExpiryStatus>[] = [
  { id: 'EXPIRED', label: 'Périmé', color: FEEDBACK_COLORS.error },
  { id: 'SOON', label: 'Bientôt périmé', color: FEEDBACK_COLORS.warning },
  { id: 'LATER', label: 'Plus tard', color: 'gray' },
];

/** A lot expired or soon expired, with its status and its date. */
export interface ExpiringLot<T> {
  lot: T;
  status: Exclude<ExpiryStatus, 'LATER'>;
  /** Its date (YYYY-MM-DD). */
  date: string;
}

/**
 * Lots expired or soon expired (`expiryStatus`) among some: those with a date and a quantity; the expired first, then
 * the soon expired, each by date (then in the order given).
 * @param {readonly T[]} lots Lots.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {ExpiringLot<T>[]} Lots.
 */
export function expiringLots<T extends { quantity: number; expiresAt?: string | null }>(lots: readonly T[], today: string): ExpiringLot<T>[] {
  const found = lots.flatMap((lot): ExpiringLot<T>[] => {
    if (!lot.expiresAt || lot.quantity <= 0) return [];
    const status = expiryStatus(lot.expiresAt, today);
    return status === 'LATER' ? [] : [{ lot, status, date: lot.expiresAt }];
  });
  return found.sort((a, b) => Number(a.status === 'SOON') - Number(b.status === 'SOON') || a.date.localeCompare(b.date));
}
