import { MONEY_DECIMALS, type Recurrence, type RuleExceptionKind } from '@ordo/shared';
import type { EntryValues } from '../lib/entry-values';
import { signedAmount } from '../lib/direction';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import { MonthField } from '../../../components/inputs/MonthField';
import { Group } from '@mantine/core';
import { monthOfDay } from '../../../lib/dates';
import { shiftedDebitMonth } from '../lib/cards';

/** Kinds of the exceptions of a forecast: « supprimée », « annulée », « modifiée » (another amount). */
const FORECAST_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Opens the exceptions of a repeated forecast in their modal (`openRuleExceptions`): « supprimées », « annulées » (no
 * amount that day) or « modifiées » with another amount (« Montant », its own amount by default, typed relative to its
 * direction and kept signed by it: `signedAmount`); its occurrences realized (`realizedLines`) among them,
 * read only, their days taken. On a deferred debit card (`debitShift`), a « modifiée » one of a day has its month of
 * debit too (« Mois de prélèvement », that its forecast gives by default: the month of its day, or the next one; emptied,
 * that one again).
 * @param {{ rule: Recurrence, start: string, amount: number, direction: EntryValues['direction'], debitShift?: number | null, realized?: readonly ExceptionEntry[], onApply: (rule: Recurrence) => void }} options Rule, its first day, amount of the forecast (relative to its direction), its direction, months between an occurrence and its debit on a card (optional; none: not on a card), occurrences realized (optional), applying.
 * @returns {() => void} Closes it.
 */
/**
 * First day of the month an occurrence « modifiée » takes place in (the earliest month a card may debit it).
 * @param {{ date: string, startDate?: string | null }} change Exception: its day, and the day it takes place on instead.
 * @returns {string} YYYY-MM-01.
 */
const occurrenceMonthStart = (change: { date: string; startDate?: string | null }): string => `${monthOfDay(change.startDate ?? change.date)}-01`;

export function openForecastExceptions({
  rule,
  start,
  amount,
  direction,
  debitShift = null,
  realized,
  onApply,
}: {
  rule: Recurrence;
  start: string;
  amount: number;
  direction: EntryValues['direction'];
  debitShift?: number | null;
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
      <Group gap="sm" align="flex-end">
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
        {/* An occurrence of a day only: a period keeps the month its forecast gives. */}
        {debitShift !== null && !change.to && (
          <MonthField
            size="xs"
            label="Mois de prélèvement"
            w={180}
            value={`${change.debitMonth ?? shiftedDebitMonth(change.date, debitShift)}-01`}
            // Never before the month of the day it takes place on.
            minDate={occurrenceMonthStart(change)}
            clearable
            // Emptied: the month its forecast gives.
            onChange={(next) => set({ ...change, debitMonth: next ? monthOfDay(next) : null })}
          />
        )}
      </Group>
    ),
  });
}
