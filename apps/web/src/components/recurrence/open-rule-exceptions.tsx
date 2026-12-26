import type { ReactNode } from 'react';
import { exceptionOverlapError, mappedExceptions, ruleExceptions, type Recurrence, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import { openRepetitionModal } from './open-repetition-modal';
import { RuleExceptions } from './RuleExceptions';
import { OpenedExceptionContext } from './exceptions-focus';
import type { ExceptionEntry } from './ExceptionsList';

/** What the exceptions modal of a rule offers, the same for an alarm, a forecast, a recurring invoice. */
export interface RuleExceptionsOptions {
  /** Kinds an exception may take. Optional. Default = every one. */
  kinds?: readonly RuleExceptionKind[];
  /** Fields of what an exception « modifiée » changes (its day and time, its amount, its issue date…). Optional. */
  changeFields?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode;
  /** « Modifiée » offered on a single day only, never on a period (a recurring invoice: another issue date). Optional. Default = false. */
  movedOnDayOnly?: boolean;
  /** Other exceptions shown among them, changed elsewhere (a forecast's occurrences realized), their days taken. Optional. */
  others?: readonly ExceptionEntry[];
}

/**
 * Rule without its exceptions « modifiée » that change nothing (neither another day, nor another time, nor another
 * amount, nor another month of debit on a deferred debit card).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Rule.
 */
export const withoutEmptyChanges = (rule: Recurrence): Recurrence =>
  mappedExceptions(rule, (change) => (change.kind === 'MOVED' && !change.startDate && !change.time && (change.amount === null || change.amount === undefined) && !change.debitMonth ? null : change));

/**
 * Opens the exceptions of a single rule in their modal (`openRepetitionModal`, « Exceptions de la répétition »): its
 * days and periods « supprimées », « annulées » or « modifiées » among the kinds offered (`RuleExceptions`), each
 * restored, a « modifiée » one changed in its card (`changeFields`); applied on « Appliquer » (refused while two share a
 * day, those of `others` included), those « modifiées » that change nothing left out. Opened from an occurrence (`opened`, its day), the card of
 * its exception starts unfolded; other exceptions changed elsewhere (`others`) are shown among them, read only. The same
 * modal for alarms, forecasts and recurring invoices.
 * @param {RuleExceptionsOptions & { rule: Recurrence, start: string, onApply: (rule: Recurrence) => void, opened?: string }} options Rule, its first day, applying, day of the occurrence it is opened on (optional), kinds and fields of a « modifiée » one, other exceptions (optional).
 * @returns {() => void} Closes it.
 */
export function openRuleExceptions({ rule, start, onApply, opened, kinds, changeFields, movedOnDayOnly, others }: RuleExceptionsOptions & { rule: Recurrence; start: string; onApply: (rule: Recurrence) => void; opened?: string }): () => void {
  return openRepetitionModal<Recurrence>({
    title: 'Exceptions de la répétition',
    value: rule,
    editor: (draft, setDraft) => (
      <OpenedExceptionContext.Provider value={opened ?? null}>
        <RuleExceptions rule={draft} onChange={setDraft} start={start} others={others} kinds={kinds} changeFields={changeFields} movedOnDayOnly={movedOnDayOnly} />
      </OpenedExceptionContext.Provider>
    ),
    // The days of the other exceptions are taken too.
    valid: (draft) => !exceptionOverlapError([...(others ?? []).filter((other) => !other.dayFree).map((other) => ({ date: other.day, to: other.to })), ...ruleExceptions(draft)]),
    onApply: (next) => onApply(withoutEmptyChanges(next)),
  });
}
