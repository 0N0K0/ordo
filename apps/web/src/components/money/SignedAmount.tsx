import { Text, type TextProps } from '@mantine/core';
import { EditableNumber } from '../data-table/cells/EditableCells';
import * as fmt from '../../lib/format';
import { AMOUNT_NOT_ZERO, directionOf, MONEY_DECIMALS } from '@ordo/shared';
import { signedColor, signedText } from './signed-text';

interface SignedAmountProps extends TextProps {
  /** Signed amount, in euros (or a signed quantity, with its `format`). */
  value: number;
  /** Text of the value without its sign. Optional. Default = an amount in euros. */
  format?: (value: number) => string;
}

/**
 * Signed amount of a movement, on one line: money in green with its « + », money out in orange with its « − ».
 * @param {SignedAmountProps} props Component props (and those of the text).
 * @returns {JSX.Element} Amount.
 */
export function SignedAmount({ value, format = fmt.money, ...props }: SignedAmountProps) {
  return (
    <Text span size="sm" ff="monospace" c={signedColor(value)} style={{ whiteSpace: 'nowrap' }} {...props}>
      {signedText(value, format)}
    </Text>
  );
}

interface SignedAmountCellProps {
  /** Signed amount, in euros. */
  value: number;
  label: string;
  /** Saves the amount typed (never 0): its direction and its absolute value. */
  onSave: (change: { direction: 'IN' | 'OUT'; amount: number }) => void;
}

/**
 * Signed amount of a movement typed in place (a « - » for money out), to the cent, in green or orange as its sign.
 * @param {SignedAmountCellProps} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function SignedAmountCell({ value, label, onSave }: SignedAmountCellProps) {
  return (
    <Text span inherit c={signedColor(value)}>
      <EditableNumber
        amount
        decimals={MONEY_DECIMALS}
        value={value}
        label={label}
        signed
        validate={(amount) => (amount === 0 ? AMOUNT_NOT_ZERO : null)}
        onSave={(amount) => amount !== null && onSave({ direction: directionOf(amount), amount: Math.abs(amount) })}
      />
    </Text>
  );
}
