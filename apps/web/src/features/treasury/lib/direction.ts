import type { TreasuryDirection } from '@ordo/shared';
import { signedText } from '../../../components/money/signed-text';

/** Name of each direction of money: in, out. */
export const DIRECTION_LABELS: Record<TreasuryDirection, string> = { IN: 'Entrée', OUT: 'Sortie' };

/** Movements of each direction, plural: « Entrées / Sorties » everywhere. */
// eslint-disable-next-line no-restricted-syntax -- the labels themselves.
export const DIRECTION_PLURALS: Record<TreasuryDirection, string> = { IN: 'Entrées', OUT: 'Sorties' };

/** Color of each direction of money (badges, amounts). */
export const DIRECTION_COLORS: Record<TreasuryDirection, string> = { IN: 'green', OUT: 'orange' };

/** Choices of the direction of money, in a segmented control. */
export const DIRECTION_OPTIONS = (['IN', 'OUT'] as const).map((value) => ({ value, label: DIRECTION_LABELS[value] }));

/**
 * An amount of a category in its direction (`directedValue`): for money out, a budget, what is spent or left of it
 * written as money out (« −200,00 € »), a refund or an overrun the other way (« +50,00 € »); for money in, as money in;
 * none: as it is.
 * @param {TreasuryDirection | undefined} direction Direction of its category.
 * @param {number} value Amount (its size).
 * @returns {string} Text.
 */
export function directedAmountText(direction: TreasuryDirection | undefined, value: number): string {
  return signedText(directedValue(direction, value));
}

/**
 * An amount of a category signed by its direction (`directedAmountText`): counted as its category counts it (a budget,
 * what is spent or left of it), turned into money out for a category of money out, kept for money in; none: as it is.
 * Its real sign stays: a refund in a category of money out, or a budget of money out overrun, is the other way. What
 * its column sorts, filters and totals (money in less money out).
 * @param {TreasuryDirection | undefined} direction Direction of its category.
 * @param {number} value Amount, as its category counts it.
 * @returns {number} Signed amount.
 */
export function directedValue(direction: TreasuryDirection | undefined, value: number): number {
  return direction === 'OUT' ? -value : value;
}
