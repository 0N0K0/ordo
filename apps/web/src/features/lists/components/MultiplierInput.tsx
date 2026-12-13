import { portionsMultiplier, portionsOf, LIST_MULTIPLIER_MIN } from '@ordo/shared';
import { DecimalInput } from '../../../components/inputs/DecimalInput';
import type { NumberFieldProps } from '../../../components/inputs/NumberField';

/** Largest multiplier of a list. */
const MULTIPLIER_MAX = 999;

/** Props of the multiplier of a list: those of a number field, and the portions the list is made for. */
interface MultiplierInputProps extends NumberFieldProps {
  /** Portions the list is made for: the field counts portions (« pour 6 portions »), its value stays the multiplier. Optional. */
  portions?: number | null;
}

/**
 * How many times a list is used (« × 2 »): from 0,25 to 999, up to 2 decimals; what is typed stays as typed, a field
 * left empty or at 0 shows again the last number given (`DecimalInput`). A list made for some portions is asked for
 * a number of portions (« pour 6 portions » of a list for 4: × 1,5; its label « Portions »), the multiplier given and
 * passed on.
 * @param {MultiplierInputProps} props Number field props, and the portions of the list.
 * @returns {JSX.Element} Field.
 */
export function MultiplierInput({ portions, value, onChange, label, ...props }: MultiplierInputProps) {
  if (!portions) return <DecimalInput min={LIST_MULTIPLIER_MIN} max={MULTIPLIER_MAX} decimalScale={2} prefix="× " label={label} value={value} onChange={onChange} {...props} />;
  return (
    <DecimalInput
      min={portionsOf(LIST_MULTIPLIER_MIN, portions)}
      max={portionsOf(MULTIPLIER_MAX, portions)}
      decimalScale={2}
      prefix="pour "
      label={label && 'Portions'}
      {...props}
      value={typeof value === 'number' ? portionsOf(value, portions) : value}
      onChange={(next) => onChange?.(typeof next === 'number' ? portionsMultiplier(next, portions) : next)}
    />
  );
}
