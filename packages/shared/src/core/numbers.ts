/** Locale of every text the app and the API write (dates, numbers, amounts). */
export const LOCALE = 'fr-FR';

/**
 * Most decimals of a number that is not whole (a unit price, a quantity, a multiplier, a rate, a discount, an effort,
 * a budget…): typed, stored, computed and shown with up to 5. An amount of money moved (a treasury movement, a split
 * line in amount, a payment, a balance) and the totals of an accounting document stay to the cent (`MONEY_DECIMALS`).
 */
export const NUMBER_DECIMALS = 5;

/** Smallest positive number with 5 decimals (0,00001): the least of a quantity or a percentage that must be positive. */
export const SMALLEST_DECIMAL = 10 ** -NUMBER_DECIMALS;

/** Decimals of an amount of money moved and of the totals of an accounting document: the cent. */
export const MONEY_DECIMALS = 2;

/** Formats of the numbers made so far, by most decimals (making one is slow). */
const numberFormats = new Map<number, Intl.NumberFormat>();

/**
 * « 1 234,5 », « 0,12345 »: a number, with at most some decimals (none written when they are zeros).
 * @param {number} value Number.
 * @param {number} [decimals=NUMBER_DECIMALS] Most decimals. Optional. Default = 5.
 * @returns {string} Text.
 */
export function formatNumber(value: number, decimals = NUMBER_DECIMALS): string {
  let format = numberFormats.get(decimals);
  if (!format) {
    // eslint-disable-next-line no-restricted-syntax -- the number format itself.
    format = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: decimals });
    numberFormats.set(decimals, format);
  }
  return format.format(value);
}

/**
 * « 12,5 % »: a rate given in percent (12.5, not 0.125).
 * @param {number} value Rate.
 * @param {number} [decimals=NUMBER_DECIMALS] Most decimals. Optional. Default = 5.
 * @returns {string} Text.
 */
export const formatPercent = (value: number, decimals = NUMBER_DECIMALS): string => `${formatNumber(value, decimals)} %`;

/**
 * A number on two digits at least, a zero before (« 07 »): hours, minutes, days and months written by hand, hex channels.
 * @param {number | string} value Number, or its digits (« 7 », « a »).
 * @returns {string} Text.
 */
export function twoDigits(value: number | string): string {
  // eslint-disable-next-line no-restricted-syntax -- twoDigits itself.
  return String(value).padStart(2, '0');
}

/**
 * Cents of an amount in currency units.
 * @param {number} value Amount.
 * @returns {number} Cents (integer).
 */
export function toCents(value: number): number {
  return Math.round(value * 100);
}

/**
 * Amount in currency units of cents.
 * @param {number} cents Cents.
 * @returns {number} Amount.
 */
export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * Cents of a product of two numbers of up to 5 decimals (a quantity times a unit price): worked out exactly, on whole
 * numbers (never on floating numbers, where 1 × 1,005 gives 1,00), and rounded to the cent, a half away from zero
 * (1 × 1,005 € = 1,01 €; 3 × 0,725 € = 2,18 €; −1 × 1,005 € = −1,01 €). NaN when a number is not finite, as `toCents`.
 * @param {number} a Number (a quantity).
 * @param {number} b Number (a unit price).
 * @returns {number} Cents (integer), or NaN.
 */
export function productCents(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.NaN;
  const scale = 10 ** NUMBER_DECIMALS;
  const product = BigInt(Math.round(a * scale)) * BigInt(Math.round(b * scale));
  // The product has twice the decimals; a cent is 10 ^ (2 × decimals − 2) of it.
  const cent = 10n ** BigInt(2 * NUMBER_DECIMALS - 2);
  const size = product < 0n ? -product : product;
  const cents = (size + cent / 2n) / cent;
  return Number(product < 0n ? -cents : cents);
}

/**
 * Amount rounded to the cent (or any value to 2 decimals).
 * @param {number} value Value.
 * @returns {number} Rounded value.
 */
export function round2(value: number): number {
  // eslint-disable-next-line no-restricted-syntax -- the rounding itself.
  return Math.round(value * 100) / 100;
}

/**
 * Number rounded to some decimals, a half up as `round2` (the numbers that are not whole: 5 decimals).
 * @param {number} value Value.
 * @param {number} [decimals=NUMBER_DECIMALS] Decimals kept. Optional. Default = 5.
 * @returns {number} Rounded value.
 */
export function roundNumber(value: number, decimals = NUMBER_DECIMALS): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * How many decimals a number has, at most some (1,5: 1; 0,123456 at most 5: 5; 12: 0).
 * @param {number} value Number.
 * @param {number} [most=NUMBER_DECIMALS] Most decimals counted. Optional. Default = 5.
 * @returns {number} Decimals.
 */
export function decimalsOf(value: number, most = NUMBER_DECIMALS): number {
  const rounded = roundNumber(value, most);
  for (let decimals = 0; decimals < most; decimals += 1) {
    if (roundNumber(rounded, decimals) === rounded) return decimals;
  }
  return most;
}
