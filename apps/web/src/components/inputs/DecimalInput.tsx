import { type NumberInputProps } from '@mantine/core';
import { NumberField } from './NumberField';
import { useState, type FocusEvent } from 'react';
import { FRENCH_NUMBER_FORMAT, typedNumber } from './number-format';

/**
 * Number field with decimals, French separators (« 1 000,5 »): what is typed stays as typed while the field is used
 * (« 12, », « 1,50 »), and its number is passed on at each keystroke (12, 1.5), never a text that is one; the value
 * given shows again when the field is left.
 * @param {NumberInputProps} props NumberField props.
 * @returns {JSX.Element} Field.
 */
export function DecimalInput({ value, onChange, onBlur, ...props }: NumberInputProps) {
  const [typed, setTyped] = useState<string | number | null>(null);
  return (
    <NumberField
      {...FRENCH_NUMBER_FORMAT}
      {...props}
      value={typed ?? value}
      onChange={(next) => {
        setTyped(next);
        onChange?.(typedNumber(next));
      }}
      onBlur={(event: FocusEvent<HTMLInputElement>) => {
        setTyped(null);
        onBlur?.(event);
      }}
    />
  );
}
