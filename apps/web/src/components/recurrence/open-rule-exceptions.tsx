import type { ReactNode } from 'react';
import { exceptionOverlapError, mappedExceptions, ruleExceptions, type Recurrence, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import { openRepetitionModal } from './open-repetition-modal';
import { RuleExceptions } from './RuleExceptions';
import { OpenedExceptionContext } from './exceptions-focus';

/** What the exceptions modal of a rule offers, the same for an alarm, a forecast, a recurring invoice. */
export interface RuleExceptionsOptions {
  /** Kinds an exception may take. Optional. Default = every one. */
  kinds?: readonly RuleExceptionKind[];
  /** Fields of what an exception « modifiée » changes (its day and time, its amount, its issue date…). Optional. */
  changeFields?: (change: RuleException, onChange: (change: RuleException) => void) => ReactNode;
  /** « Modifiée » offered on a single day only, never on a period (a recurring invoice: another issue date). Optional. Default = false. */
  movedOnDayOnly?: boolean;
}

/**
 * Rule without its exceptions « modifiée » that change nothing (neither another day, nor another time, nor another
 * amount).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Rule.
 */
const withoutEmptyChanges = (rule: Recurrence): Recurrence =>
  mappedExceptions(rule, (change) => (change.kind === 'MOVED' && !change.startDate && !change.time && (change.amount === null || change.amount === undefined) ? null : change));

/**
 * Opens the exceptions of a single rule in their modal (`openRepetitionModal`, « Exceptions de la répétition »): its
 * days and periods « supprimées », « annulées » or « modifiées » among the kinds offered (`RuleExceptions`), each
 * restored, a « modifiée » one changed in its card (`changeFields`); applied on « Appliquer » (refused while two share a
 * day), those « modifiées » that change nothing left out. Opened from an occurrence (`opened`, its day), the card of
 * its exception starts unfolded. The same modal for alarms, forecasts and recurring invoices.
 * @param {RuleExceptionsOptions & { rule: Recurrence, start: string, onApply: (rule: Recurrence) => void, opened?: string }} options Rule, its first day, applying, day of the occurrence it is opened on (optional), kinds and fields of a « modifiée » one.
 * @returns {() => void} Closes it.
 */
export function openRuleExceptions({ rule, start, onApply, opened, kinds, changeFields, movedOnDayOnly }: RuleExceptionsOptions & { rule: Recurrence; start: string; onApply: (rule: Recurrence) => void; opened?: string }): () => void {
  return openRepetitionModal<Recurrence>({
    title: 'Exceptions de la répétition',
    value: rule,
    editor: (draft, setDraft) => (
      <OpenedExceptionContext.Provider value={opened ?? null}>
        <RuleExceptions rule={draft} onChange={setDraft} start={start} kinds={kinds} changeFields={changeFields} movedOnDayOnly={movedOnDayOnly} />
      </OpenedExceptionContext.Provider>
    ),
    valid: (draft) => !exceptionOverlapError(ruleExceptions(draft)),
    onApply: (next) => onApply(withoutEmptyChanges(next)),
  });
}
