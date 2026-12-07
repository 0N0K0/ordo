import * as fmt from '../../lib/format';

/**
 * Text of a signed amount (or quantity): « + » before money in, « − » (the minus sign, not a hyphen) before money out,
 * always: a money out is never written as a money in, whoever reads it (colours aside).
 * @param {number} value Signed value.
 * @param {(value: number) => string} [format] Text of the value without its sign. Optional. Default = an amount in euros.
 * @returns {string} « +12,00 € », « −3,50 € », « 0,00 € ».
 */
export function signedText(value: number, format: (value: number) => string = fmt.money): string {
  const text = format(Math.abs(value));
  // Zero once written (a total of -0,000001 €): no sign.
  if (text === format(0)) return text;
  return `${value > 0 ? '+' : '−'}${text}`;
}

/**
 * Colour of a signed amount (or quantity): money in green, money out orange (the lateness keeps its badge and its
 * triangle); nothing for zero.
 * @param {number} value Signed value.
 * @returns {string | undefined} Mantine colour.
 */
export const signedColor = (value: number): string | undefined => (value > 0 ? 'green' : value < 0 ? 'orange' : undefined);
