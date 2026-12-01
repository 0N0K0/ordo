import type { Recurrence, RuleExceptionKind } from '@ordo/shared';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { RuleField } from '../../../components/recurrence/RuleField';

/** Kinds of the exceptions of a forecast: « supprimée », « annulée », « modifiée » (another amount). */
const FORECAST_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Repetition of a forecast (`RuleField`, without weekdays): its exceptions « supprimées », « annulées » (no amount
 * that day) or « modifiées » with another amount (« Montant », its own amount by default).
 * @param {{ value: Recurrence | null, onChange: (value: Recurrence | null) => void, start: string, amount: number, label?: string }} props Rule, its change, its first day, amount of the forecast, label of the field (optional: « Répétition »).
 * @returns {JSX.Element} Field.
 */
export function ForecastRuleField({ value, onChange, start, amount, label }: { value: Recurrence | null; onChange: (value: Recurrence | null) => void; start: string; amount: number; label?: string }) {
  return (
    <RuleField
      label={label}
      weekly={false}
      value={value}
      onChange={onChange}
      start={start}
      kinds={FORECAST_EXCEPTION_KINDS}
      changeFields={(change, set) => (
        <AmountInput size="xs" label="Montant" w={160} value={change.amount ?? amount} onChange={(next) => set({ ...change, amount: optionalNumber(next) })} />
      )}
    />
  );
}
