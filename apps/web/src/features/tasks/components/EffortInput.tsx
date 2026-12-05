import type { NumberInputProps } from '@mantine/core';
import { DecimalInput } from '../../../components/inputs/DecimalInput';

/**
 * « Effort » field of a task, the same everywhere: a positive number, two decimals, a decimal comma.
 * @param {NumberInputProps} props Props of the number field (value, change, blur…).
 * @returns {JSX.Element} Field.
 */
export function EffortInput(props: NumberInputProps) {
  return <DecimalInput label="Effort" min={0} decimalScale={2} {...props} />;
}
