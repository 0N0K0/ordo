import type { NumberInputProps } from '@mantine/core';
import { DecimalInput } from './DecimalInput';

interface QuantityInputProps extends NumberInputProps {
  /** Unit shown after the quantity. Optional. */
  unit?: string | null;
}

/**
 * Quantity field (stock, shopping, invoicing): up to 3 decimals, kept as typed while
 * it is used (« 1,50 »), French separators (« 1 000,5 »), its unit after it.
 * @param {QuantityInputProps} props Component props (and those of the number field).
 * @returns {JSX.Element} Field.
 */
export function QuantityInput({ unit, ...props }: QuantityInputProps) {
  return <DecimalInput decimalScale={3} suffix={unit ? ` ${unit}` : undefined} {...props} />;
}
