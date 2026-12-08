import type { Recurrence, RuleExceptionKind } from '@ordo/shared';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';

/** Kinds of the exceptions of a forecast: « supprimée », « annulée », « modifiée » (another amount). */
const FORECAST_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Opens the exceptions of a repeated forecast in their modal (`openRuleExceptions`): « supprimées », « annulées » (no
 * amount that day) or « modifiées » with another amount (« Montant », its own amount by default); its occurrences
 * realized (`realizedLines`) among them, read only, their days taken.
 * @param {{ rule: Recurrence, start: string, amount: number, realized?: readonly ExceptionEntry[], onApply: (rule: Recurrence) => void }} options Rule, its first day, amount of the forecast, occurrences realized (optional), applying.
 * @returns {() => void} Closes it.
 */
export function openForecastExceptions({
  rule,
  start,
  amount,
  realized,
  onApply,
}: {
  rule: Recurrence;
  start: string;
  amount: number;
  realized?: readonly ExceptionEntry[];
  onApply: (rule: Recurrence) => void;
}): () => void {
  return openRuleExceptions({
    rule,
    start,
    onApply,
    others: realized,
    kinds: FORECAST_EXCEPTION_KINDS,
    changeFields: (change, set) => <AmountInput size="xs" label="Montant" w={160} value={change.amount ?? amount} onChange={(next) => set({ ...change, amount: optionalNumber(next) })} />,
  });
}
