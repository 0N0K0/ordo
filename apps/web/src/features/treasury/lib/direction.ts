import type { TreasuryDirection } from '@ordo/shared';
import type { InOutNames } from '../../../components/money/money-totals';

/** Name of each direction of money: in, out. */
export const DIRECTION_LABELS: Record<TreasuryDirection, string> = { IN: 'Entrée', OUT: 'Sortie' };

/** Movements of each direction, plural: « Entrées / Sorties » everywhere. */
// eslint-disable-next-line no-restricted-syntax -- the labels themselves.
export const DIRECTION_PLURALS: Record<TreasuryDirection, string> = { IN: 'Entrées', OUT: 'Sorties' };

/** Names of the money in, the money out and their balance of a sum of signed amounts (its parts in the exports). */
export const IN_OUT_NAMES: InOutNames = { incoming: DIRECTION_PLURALS.IN, outgoing: DIRECTION_PLURALS.OUT, net: 'Solde' };

/** Color of each direction of money (badges, amounts). */
export const DIRECTION_COLORS: Record<TreasuryDirection, string> = { IN: 'green', OUT: 'orange' };

/** Choices of the direction of money, in a segmented control. */
export const DIRECTION_OPTIONS = (['IN', 'OUT'] as const).map((value) => ({ value, label: DIRECTION_LABELS[value] }));

/**
 * Amount as kept from what is typed relative to a direction (the other amount of an occurrence « modifiée »): signed
 * by it, as the API reads it.
 * @param {number | null} typed Amount typed (none: null).
 * @param {TreasuryDirection} direction Direction.
 * @returns {number | null} Signed amount; null: none.
 */
export const signedAmount = (typed: number | null, direction: TreasuryDirection): number | null =>
  typed === null ? null : direction === 'OUT' ? -Math.abs(typed) : Math.abs(typed);
