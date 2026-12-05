import type { NumberInputProps } from '@mantine/core';
import { DecimalInput } from '../../../components/inputs/DecimalInput';

/**
 * How many times a sheet is used (« × 2 »): from 0,25 to 999, up to 2 decimals.
 * @param {NumberInputProps} props Number field props.
 * @returns {JSX.Element} Field.
 */
export function MultiplierInput(props: NumberInputProps) {
  return <DecimalInput min={0.25} max={999} decimalScale={2} prefix="× " {...props} />;
}
