import type { UseFormReturnType } from '@mantine/form';
import { evaluateCalculation } from '@ordo/shared';

/** Separators of a number typed in a field, the same everywhere: « 1 000,5 ». Spread into a NumberField. */
// eslint-disable-next-line no-restricted-syntax -- FRENCH_NUMBER_FORMAT itself.
export const FRENCH_NUMBER_FORMAT = { decimalSeparator: ',', thousandSeparator: ' ' } as const;

/**
 * Number typed in an optional field: none when it is emptied or not a number yet (NumberField gives a text then).
 * @param {string | number} value Value of the NumberField.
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
 * Props of an optional NumberField of a form: its value (empty for none), its error, and none saved when it is emptied.
 * @param {UseFormReturnType<V>} form Form.
 * @param {K} field Field (a number or null).
 * @returns {object} Props to spread into the NumberField.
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

/** What a field of a bounded number (`CountInput`) holds while it is used: the text typed, and the value it was typed over. */
export interface CountDraft {
  text: string | number;
  base: number;
}

/**
 * What a field of a bounded number does with a number typed (or the result of a calculation): it keeps it as typed, and
 * passes it on when it is a whole number within its bounds (it then goes with that number), not otherwise (it goes
 * with the value it was typed over).
 * @param {string | number} next What the field gives.
 * @param {number} value Value of the field.
 * @param {{ min: number, max: number }} bounds Bounds.
 * @returns {{ draft: CountDraft, passed: number | null }} What it holds, and the number passed on (none: null).
 */
export function countTyped(next: string | number, value: number, { min, max }: { min: number; max: number }): { draft: CountDraft; passed: number | null } {
  const valid = typeof next === 'number' && Number.isInteger(next) && next >= min && next <= max;
  return { draft: { text: next, base: valid ? next : value }, passed: valid ? next : null };
}

/**
 * Number a field of a bounded number keeps once left: what it holds brought within its bounds (`countLeft`), its value
 * when nothing was typed over it (or the value changed from outside since).
 * @param {CountDraft | null} draft What it holds.
 * @param {number} value Value of the field.
 * @param {{ min: number, max: number, fallback: number, unbounded?: boolean }} bounds Bounds, value of an empty field.
 * @returns {number} Number.
 */
export function countSettled(draft: CountDraft | null, value: number, bounds: { min: number; max: number; fallback: number; unbounded?: boolean }): number {
  return draft && draft.base === value ? countLeft(draft.text, bounds) : value;
}

/** Error under a number field whose calculation cannot be worked out. */
export const CALCULATION_ERROR = 'Calcul invalide.';

/** Error under a number field refusing negative numbers whose calculation gives one. */
export const NEGATIVE_CALCULATION_ERROR = 'Nombre négatif impossible.';

/** Attribute of the input of a number field holding a calculation that cannot be worked out (a form is not sent then). */
export const INVALID_CALCULATION_ATTRIBUTE = 'data-invalid-calculation';

/** Most decimals of a calculation's result in a field that sets none (10 / 3: 3,33333). */
const CALCULATION_DECIMALS = 5;

/** Characters only a calculation holds (a minus sign aside): typed or pasted in a number field, they open its calculation. */
const CALCULATION_SIGNS = /[+*/()]/;

/**
 * A key typed in a number field opens its calculation: an operation sign or a parenthesis, or a minus sign after a
 * digit (or anywhere in a field that takes no negative number); a minus sign first stays the sign of the number.
 * @param {string} key Key typed (its character).
 * @param {string} before Text of the field before the caret.
 * @param {boolean} allowNegative The field takes negative numbers.
 * @returns {boolean} It opens the calculation.
 */
export function opensCalculation(key: string, before: string, allowNegative: boolean): boolean {
  if (key.length !== 1) return false;
  if (CALCULATION_SIGNS.test(key)) return true;
  return key === '-' && (/\d/.test(before) || !allowNegative);
}

/**
 * A text pasted in a number field opens its calculation: it holds an operation sign, a parenthesis, or a minus sign
 * after a digit.
 * @param {string} pasted Text pasted.
 * @returns {boolean} It opens the calculation.
 */
export const pastedCalculation = (pasted: string): boolean => CALCULATION_SIGNS.test(pasted) || /\d\s*-/.test(pasted);

/** How a number field writes its number: the texts around it and the separator of its thousands. */
export interface NumberLook {
  prefix?: string;
  suffix?: string;
  thousandSeparator?: string | boolean;
}

/**
 * Text a calculation starts from: the number shown in the field without its prefix, suffix and thousands separators,
 * what was typed (or pasted) put in place of the selection, and where the caret goes.
 * @param {{ text: string, start: number, end: number, typed: string }} field Text shown, selection, what is typed.
 * @param {NumberLook} look How the field writes its number.
 * @returns {{ text: string, caret: number }} Text of the calculation, caret just after what was typed.
 */
export function calculationStart({ text, start, end, typed }: { text: string; start: number; end: number; typed: string }, { prefix = '', suffix = '', thousandSeparator }: NumberLook): { text: string; caret: number } {
  const separator = thousandSeparator === true ? ',' : thousandSeparator || '';
  const numberStart = text.startsWith(prefix) ? prefix.length : 0;
  const numberEnd = suffix && text.endsWith(suffix) ? text.length - suffix.length : text.length;
  /**
   * Part of the number between two places, without its thousands separators.
   * @param {number} from First place.
   * @param {number} to Place after the last.
   * @returns {string} Digits, sign and decimal separator.
   */
  const digits = (from: number, to: number) => {
    const part = text.slice(Math.max(from, numberStart), Math.min(to, numberEnd));
    return separator ? part.split(separator).join('').replace(/[\u00a0\u202f]/g, '') : part;
  };
  const before = digits(0, start);
  return { text: `${before}${typed}${digits(end, text.length)}`, caret: before.length + typed.length };
}

/** What a number field allows, applied to the result of its calculation. */
export interface CalculationRules {
  /** Decimals kept. Optional. Default = 5 at most. */
  decimalScale?: number;
  /** Decimals allowed. Optional. Default = true. */
  allowDecimal?: boolean;
  /** Negative numbers allowed. Optional. Default = true. */
  allowNegative?: boolean;
  min?: number;
  max?: number;
  /** The result is brought within `min` and `max` (the field's `clampBehavior` other than `none`). Optional. Default = true. */
  clamp?: boolean;
}

/**
 * What a number field keeps of its calculation once left (or on Enter): the result rounded to the field's decimals
 * (a whole number when it takes no decimals, 5 decimals at most when it sets none) and brought within its bounds as a
 * number typed would be; nothing typed: the field emptied; no calculation (`3 +`, `4 / 0`, a letter): its error; a
 * negative result where none is allowed: « Nombre négatif impossible. ».
 * @param {string} text Calculation typed.
 * @param {CalculationRules} rules What the field allows.
 * @returns {{ value: number | '' } | { error: string }} Value to pass on (« » emptied), or the error.
 */
export function settleCalculation(text: string, { decimalScale, allowDecimal = true, allowNegative = true, min, max, clamp = true }: CalculationRules): { value: number | '' } | { error: string } {
  if (text.trim() === '') return { value: '' };
  const result = evaluateCalculation(text, allowDecimal ? (decimalScale ?? CALCULATION_DECIMALS) : 0);
  if (result === null) return { error: CALCULATION_ERROR };
  if (!allowNegative && result < 0) return { error: NEGATIVE_CALCULATION_ERROR };
  if (!clamp) return { value: result };
  return { value: Math.min(max ?? Infinity, Math.max(min ?? -Infinity, result)) };
}
