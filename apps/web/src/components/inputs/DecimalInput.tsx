import { NUMBER_DECIMALS } from '@ordo/shared';
import { NumberField, type NumberFieldProps } from './NumberField';
import { useState, type FocusEvent } from 'react';
import { FRENCH_NUMBER_FORMAT, typedNumber } from './number-format';

/**
 * Number field with decimals, French separators (« 1 000,5 »): what is typed stays as typed while the field is used
 * (« 12, », « 1,50 »), and its number is passed on at each keystroke (12, 1.5), never a text that is one; the value
 * given shows again when the field is left. Up to 5 decimals (`NUMBER_DECIMALS`), unless the field sets its own.
 * @param {NumberFieldProps} props NumberField props.
 * @returns {JSX.Element} Field.
 */
export function DecimalInput({ value, onChange, onBlur, ...props }: NumberFieldProps) {
  const [typed, setTyped] = useState<string | number | null>(null);
  return (
    <NumberField
      {...FRENCH_NUMBER_FORMAT}
      // eslint-disable-next-line no-restricted-syntax -- DecimalInput itself: its decimals by default.
      decimalScale={NUMBER_DECIMALS}
      {...props}
      value={typed ?? value}
      onChange={(next) => {
        setTyped(next);
        onChange?.(typedNumber(next));
      }}
      onBlur={(event?: FocusEvent<HTMLInputElement>) => {
        setTyped(null);
        onBlur?.(event);
      }}
    />
  );
}
