import type { UseFormReturnType } from '@mantine/form';

/** Separators of a number typed in a field, the same everywhere: « 1 000,5 ». Spread into a NumberInput. */
// eslint-disable-next-line no-restricted-syntax -- FRENCH_NUMBER_FORMAT itself.
export const FRENCH_NUMBER_FORMAT = { decimalSeparator: ',', thousandSeparator: ' ' } as const;

/**
 * Number typed in an optional field: none when it is emptied or not a number yet (NumberInput gives a text then).
 * @param {string | number} value Value of the NumberInput.
 * @returns {number | null} Number, or null.
 */
// eslint-disable-next-line no-restricted-syntax -- optionalNumber itself.
export const optionalNumber = (value: string | number): number | null => (typeof value === 'number' ? value : null);

/**
 * Number of a text the number field gives while it is typed (« 12, », « 1,50 », « 0,0 » come as the texts `12.`,
 * `1.50`, `0.0`): the number, or the text when it is none yet (empty, a lone minus sign).
 * @param {string | number} value Value given by the number field.
 * @returns {string | number} Number, or the text.
 */
export function typedNumber(value: string | number): string | number {
  if (typeof value === 'number' || value.trim() === '') return value;
  const number = Number(value);
  return Number.isFinite(number) ? number : value;
}

/**
 * Props of an optional NumberInput of a form: its value (empty for none), its error, and none saved when it is emptied.
 * @param {UseFormReturnType<V>} form Form.
 * @param {K} field Field (a number or null).
 * @returns {object} Props to spread into the NumberInput.
 */
export function optionalNumberProps<V extends Record<string, unknown>, K extends keyof V & string>(form: UseFormReturnType<V>, field: K) {
  return {
    ...form.getInputProps(field),
    value: (form.getValues()[field] as number | null | undefined) ?? '',
    onChange: (value: string | number) => form.setFieldValue(field, optionalNumber(value) as never),
  };
}

/**
 * Whole number a field of a bounded number keeps once left (`CountInput`): what was typed rounded and brought within
 * its bounds (below `min` kept as typed when `unbounded`), `fallback` when nothing (or no number) was typed.
 * @param {string | number} typed What the field holds.
 * @param {{ min: number, max: number, fallback: number, unbounded?: boolean }} bounds Bounds, value of an empty field.
 * @returns {number} Number.
 */
export function countLeft(typed: string | number, { min, max, fallback, unbounded = false }: { min: number; max: number; fallback: number; unbounded?: boolean }): number {
  const number = typeof typed === 'number' ? Math.round(typed) : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, unbounded ? number : Math.max(min, number));
}
