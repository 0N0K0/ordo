import { exceptionEnd, type Recurrence, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import { Text } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';
import { parisToday } from '../../../lib/dates';

/** Kinds of the exceptions of a recurring invoice: « supprimée », « annulée » (nothing issued), « modifiée » (issued on another day). */
const RECURRING_INVOICE_EXCEPTION_KINDS: readonly RuleExceptionKind[] = ['NONE', 'CANCELLED', 'MOVED'];

/**
 * Field of what an occurrence « modifiée » of a recurring invoice changes, in its card: « Facture le », the day its
 * invoice is issued instead (from today: a day past would never be issued); its own day is no change. A period never
 * moves: told in its card (it changes nothing, left out once applied).
 * @param {RuleException} change Exception « modifiée ».
 * @param {(change: RuleException) => void} onChange Its change.
 * @returns {JSX.Element | null} Field.
 */
const changeFields = (change: RuleException, onChange: (change: RuleException) => void) =>
  exceptionEnd(change) > change.date ? (
    <Text size="xs" c="dimmed">
      Une période ne change pas de jour : choisissez un seul jour pour émettre sa facture un autre jour.
    </Text>
  ) : (
    <DateField
      label="Facture le"
      size="xs"
      w={200}
      minDate={parisToday()}
      value={change.startDate ?? change.date}
      onChange={(day) => day && onChange({ ...change, startDate: day === change.date ? null : day })}
    />
  );

/**
 * Opens the exceptions of a recurring invoice in their modal (`openRuleExceptions`): its days and periods
 * « supprimées », « annulées » (no invoice issued) or « modifiées » (its invoice issued on another day, « Facture le »),
 * with a « Motif ». Opened from an occurrence (`opened`), its card starts unfolded.
 * @param {{ rule: Recurrence, start: string, onApply: (rule: Recurrence) => void, opened?: string }} options Rule, its first day, applying, day of the occurrence (optional).
 * @returns {() => void} Closes it.
 */
export function openRecurringExceptions({ rule, start, onApply, opened }: { rule: Recurrence; start: string; onApply: (rule: Recurrence) => void; opened?: string }): () => void {
  return openRuleExceptions({ rule, start, onApply, opened, kinds: RECURRING_INVOICE_EXCEPTION_KINDS, changeFields, movedOnDayOnly: true });
}
