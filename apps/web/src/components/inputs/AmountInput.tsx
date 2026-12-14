import { decimalsOf, MONEY_DECIMALS, NUMBER_DECIMALS, roundNumber } from '@ordo/shared';
import { useState, type FocusEvent } from 'react';
import { currencySymbol } from '../../lib/format';
import { DecimalInput } from './DecimalInput';
import type { NumberFieldProps } from './NumberField';

/**
 * Number of an amount given to the field, when it is one (a text when it is none yet: empty, a lone minus sign).
 * @param {string | number | undefined} value Value of the field.
 * @returns {number | null} Amount, or none.
 */
function amountOf(value: string | number | undefined): number | null {
  const amount = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
}

interface AmountInputProps extends NumberFieldProps {
  /** Currency (ISO code) whose symbol follows the amount, unless a `suffix` is given; null: none. Optional. Default = EUR. */
  currency?: string | null;
  /**
   * Most decimals typed and kept: 5 for a price (a unit price of 0,12345 €, a budget), `MONEY_DECIMALS` (2) for an
   * amount of money moved (a treasury movement, a split line in amount, a payment, a balance) and the totals of a
   * document. Optional. Default = NUMBER_DECIMALS (5).
   */
  decimals?: number;
}

/**
 * Amount field: typed with up to its decimals (5 for a price: 0,12345 €; 2 for an amount of money moved) and kept as
 * typed while it is used (« 12, »); out of the field, the cents always and the other decimals it has (« 1,50 € »,
 * « 0,12345 € »), French separators, followed by the symbol of its currency.
 * @param {AmountInputProps} props NumberField props, the currency and the decimals.
 * @returns {JSX.Element} Field.
 */
export function AmountInput({ value, onFocus, onBlur, currency = 'EUR', suffix, decimals = NUMBER_DECIMALS, ...props }: AmountInputProps) {
  const [focused, setFocused] = useState(false);
  const amount = amountOf(value);
  const shown = amount === null ? value : roundNumber(amount, decimals);
  return (
    <DecimalInput
      suffix={suffix ?? (currency ? ` ${currencySymbol(currency)}` : undefined)}
      {...props}
      decimalScale={focused || amount === null ? decimals : Math.max(MONEY_DECIMALS, decimalsOf(amount, decimals))}
      fixedDecimalScale={!focused && amount !== null}
      value={focused ? value : shown}
      onFocus={(event: FocusEvent<HTMLInputElement>) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event?: FocusEvent<HTMLInputElement>) => {
        setFocused(false);
        onBlur?.(event);
      }}
    />
  );
}
