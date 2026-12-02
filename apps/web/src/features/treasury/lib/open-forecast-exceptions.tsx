import type { Recurrence, RuleExceptionKind } from '@ordo/shared';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';

/** Kinds of the exceptions of a forecast: « supprimée », « annulée », « modifiée » (another amount). */
const FORECAST_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Opens the exceptions of a repeated forecast in their modal (`openRuleExceptions`): « supprimées », « annulées » (no
 * amount that day) or « modifiées » with another amount (« Montant », its own amount by default).
 * @param {{ rule: Recurrence, start: string, amount: number, onApply: (rule: Recurrence) => void }} options Rule, its first day, amount of the forecast, applying.
 * @returns {() => void} Closes it.
 */
export function openForecastExceptions({ rule, start, amount, onApply }: { rule: Recurrence; start: string; amount: number; onApply: (rule: Recurrence) => void }): () => void {
  return openRuleExceptions({
    rule,
    start,
    onApply,
    kinds: FORECAST_EXCEPTION_KINDS,
    changeFields: (change, set) => <AmountInput size="xs" label="Montant" w={160} value={change.amount ?? amount} onChange={(next) => set({ ...change, amount: optionalNumber(next) })} />,
  });
}
