import type { NumberInputProps } from '@mantine/core';
import { SHEET_MULTIPLIER_MIN } from '@ordo/shared';
import { DecimalInput } from '../../../components/inputs/DecimalInput';

/**
 * How many times a sheet is used (« × 2 »): from 0,25 to 999, up to 2 decimals; what is typed stays as typed, a field
 * left empty or at 0 shows again the last number given (`DecimalInput`).
 * @param {NumberInputProps} props Number field props.
 * @returns {JSX.Element} Field.
 */
export function MultiplierInput(props: NumberInputProps) {
  return <DecimalInput min={SHEET_MULTIPLIER_MIN} max={999} decimalScale={2} prefix="× " {...props} />;
}
