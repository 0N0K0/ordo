import { MONEY_DECIMALS, type Recurrence, type RuleExceptionKind } from '@ordo/shared';
import type { EntryValues } from '../lib/entry-values';
import { signedAmount } from '../lib/direction';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';

/** Kinds of the exceptions of a forecast: « supprimée », « annulée », « modifiée » (another amount). */
const FORECAST_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Opens the exceptions of a repeated forecast in their modal (`openRuleExceptions`): « supprimées », « annulées » (no
 * amount that day) or « modifiées » with another amount (« Montant », its own amount by default, typed relative to its
 * direction and kept signed by it: `signedAmount`); its occurrences realized (`realizedLines`) among them,
 * read only, their days taken.
 * @param {{ rule: Recurrence, start: string, amount: number, direction: EntryValues['direction'], realized?: readonly ExceptionEntry[], onApply: (rule: Recurrence) => void }} options Rule, its first day, amount of the forecast (relative to its direction), its direction, occurrences realized (optional), applying.
 * @returns {() => void} Closes it.
 */
export function openForecastExceptions({
  rule,
  start,
  amount,
  direction,
  realized,
  onApply,
}: {
  rule: Recurrence;
  start: string;
  amount: number;
  direction: EntryValues['direction'];
  realized?: readonly ExceptionEntry[];
  onApply: (rule: Recurrence) => void;
}): () => void {
  return openRuleExceptions({
    rule,
    start,
    onApply,
    others: realized,
    kinds: FORECAST_EXCEPTION_KINDS,
    changeFields: (change, set) => (
      <AmountInput
        size="xs"
        label="Montant"
        decimals={MONEY_DECIMALS}
        w={160}
        min={0}
        allowNegative={false}
        value={typeof change.amount === 'number' ? (direction === 'OUT' ? -change.amount : change.amount) : amount}
        onChange={(next) => set({ ...change, amount: signedAmount(optionalNumber(next), direction) })}
      />
    ),
  });
}
