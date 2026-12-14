/** A number kept exact while a calculation is worked out: a numerator over a positive denominator. */
interface Fraction {
  num: bigint;
  den: bigint;
}

/** A number as typed: its whole part, alone or by groups of three digits (« 1 000 »), then its decimals after a comma or a dot. */
const NUMBER_PATTERN = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)?(?:[.,](\d*))?/;

/**
 * Greatest common divisor of two whole numbers.
 * @param {bigint} a First number.
 * @param {bigint} b Second number.
 * @returns {bigint} Divisor (positive, 1 at least when one of them is not 0).
 */
function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x === 0n ? 1n : x;
}

/**
 * A fraction reduced, its sign on the numerator.
 * @param {bigint} num Numerator.
 * @param {bigint} den Denominator (not 0).
 * @returns {Fraction} Fraction.
 */
function fraction(num: bigint, den: bigint): Fraction {
  const sign = den < 0n ? -1n : 1n;
  const divisor = gcd(num, den);
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

/**
 * Number of a fraction rounded to some decimals, a half away from zero (2,345 to 2 decimals: 2,35; -2,345: -2,35).
 * @param {Fraction} value Fraction.
 * @param {number} decimals Decimals kept.
 * @returns {number} Number.
 */
function roundedNumber({ num, den }: Fraction, decimals: number): number {
  const scaled = num * 10n ** BigInt(decimals);
  const whole = scaled / den;
  const rest = scaled % den;
  const away = 2n * (rest < 0n ? -rest : rest) >= den ? (scaled < 0n ? -1n : 1n) : 0n;
  return Number(`${whole + away}e-${decimals}`);
}

/**
 * Result of a simple calculation typed in a number field: numbers (decimal comma or dot, spaces between groups of three
 * digits: « 1 000,5 »), the four operations `+ - * /` (multiplication and division first), parentheses, a minus sign
 * before a number or a parenthesis, spaces anywhere between them. Worked out exactly (0,1 + 0,2 = 0,3), never evaluated
 * as code. `(100 - 20) / 4` → 20; `12,5 + 3*2` → 18,5; `-3 + 5` → 2.
 * @param {string} text What is typed.
 * @param {number} [decimals] Decimals of the result, rounded a half away from zero. Optional. Default = all.
 * @returns {number | null} Result; null when the text is no calculation (empty, `3 +`, `2 ** 3`, a letter, a parenthesis
 *   left open) or divides by zero.
 */
export function evaluateCalculation(text: string, decimals?: number): number | null {
  let at = 0;
  /**
   * The next character that is not a space (none at the end).
   * @returns {string | undefined} Character.
   */
  function next(): string | undefined {
    while (at < text.length && /\s/.test(text[at])) at += 1;
    return text[at];
  }
  /**
   * A number read at the current place, or a parenthesis, or a minus sign before one of them.
   * @returns {Fraction | null} Its value; null when there is none.
   */
  function factor(): Fraction | null {
    const char = next();
    if (char === '-') {
      at += 1;
      const value = factor();
      return value && { num: -value.num, den: value.den };
    }
    if (char === '(') {
      at += 1;
      const value = sum();
      if (!value || next() !== ')') return null;
      at += 1;
      return value;
    }
    const match = NUMBER_PATTERN.exec(text.slice(at));
    const whole = (match?.[1] ?? '').replace(/\D/g, '');
    const decimalsTyped = match?.[2] ?? '';
    if (!match || whole + decimalsTyped === '') return null;
    at += match[0].length;
    return fraction(BigInt(`${whole}${decimalsTyped}` || '0'), 10n ** BigInt(decimalsTyped.length));
  }
  /**
   * Factors multiplied or divided one by the next.
   * @returns {Fraction | null} Product; null when one is missing or a division is by zero.
   */
  function product(): Fraction | null {
    let value = factor();
    for (let char = next(); value && (char === '*' || char === '/'); char = next()) {
      at += 1;
      const right = factor();
      if (!right || (char === '/' && right.num === 0n)) return null;
      value = char === '*' ? fraction(value.num * right.num, value.den * right.den) : fraction(value.num * right.den, value.den * right.num);
    }
    return value;
  }
  /**
   * Products added or taken away one after the other.
   * @returns {Fraction | null} Sum; null when one is missing.
   */
  function sum(): Fraction | null {
    let value = product();
    for (let char = next(); value && (char === '+' || char === '-'); char = next()) {
      at += 1;
      const right = product();
      if (!right) return null;
      const sign = char === '+' ? 1n : -1n;
      value = fraction(value.num * right.den + sign * right.num * value.den, value.den * right.den);
    }
    return value;
  }
  const value = sum();
  if (!value || next() !== undefined) return null;
  const result = decimals === undefined ? Number(value.num) / Number(value.den) : roundedNumber(value, decimals);
  return Number.isFinite(result) ? result + 0 : null;
}
