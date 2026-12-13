import { DecimalInput } from '../../../components/inputs/DecimalInput';
import type { NumberFieldProps } from '../../../components/inputs/NumberField';

/**
 * « Effort » field of a task, the same everywhere: a positive number, two decimals, a decimal comma.
 * @param {NumberFieldProps} props Props of the number field (value, change, blur…).
 * @returns {JSX.Element} Field.
 */
export function EffortInput(props: NumberFieldProps) {
  return <DecimalInput label="Effort" min={0} decimalScale={2} {...props} />;
}
