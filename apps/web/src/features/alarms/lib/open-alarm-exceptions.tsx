import { TimePicker } from '@mantine/dates';
import { exceptionEnd, exceptionOverlapError, mappedExceptions, ruleExceptions, type Recurrence, type RuleException } from '@ordo/shared';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { openRepetitionModal } from '../../../components/recurrence/open-repetition-modal';
import { RuleExceptions } from '../../../components/recurrence/RuleExceptions';

/**
 * Fields of what an occurrence « modifiée » of an alarm changes, in the exceptions modal: a day its day and its time,
 * a period its time only (it never moves its days); those of the alarm not written: a change back to them is none.
 * @param {string} time Time of the alarm.
 * @param {RuleException} change Exception « modifiée ».
 * @param {(change: RuleException) => void} onChange Its change.
 * @returns {JSX.Element} Fields.
 */
const changeFields = (time: string, change: RuleException, onChange: (change: RuleException) => void) =>
  exceptionEnd(change) > change.date ? (
    <TimePicker size="xs" label="Heure" w={120} value={change.time ?? time} onChange={(changed) => changed && onChange({ ...change, time: changed === time ? null : changed })} />
  ) : (
    <DateTimeField
      label="Date et heure"
      size="xs"
      day={change.startDate ?? change.date}
      time={change.time ?? time}
      onChange={(startDate, changed) => startDate && onChange({ ...change, startDate: startDate === change.date ? null : startDate, time: changed === time ? null : changed })}
    />
  );

/**
 * Rule without its exceptions « modifiée » that change nothing (neither another day nor another time).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Rule.
 */
const withoutEmptyChanges = (rule: Recurrence): Recurrence => mappedExceptions(rule, (change) => (change.kind === 'MOVED' && !change.startDate && !change.time ? null : change));

/**
 * Opens the exceptions of an alarm in their modal (`openRepetitionModal`, « Exceptions de la répétition »): its days
 * and periods « supprimées », « annulées » or « modifiées » (`RuleExceptions`), each restored, a « modifiée » one
 * changed in its card (a day: its date and time; a period: its time); applied on « Appliquer » (refused while two share
 * a day), those that change nothing left out.
 * @param {{ rule: Recurrence, start: string, time: string, onApply: (rule: Recurrence) => void }} options Rule, its first day, time of the alarm, applying.
 * @returns {() => void} Closes it.
 */
export function openAlarmExceptions({ rule, start, time, onApply }: { rule: Recurrence; start: string; time: string; onApply: (rule: Recurrence) => void }): () => void {
  return openRepetitionModal<Recurrence>({
    title: 'Exceptions de la répétition',
    value: rule,
    editor: (draft, setDraft) => <RuleExceptions rule={draft} onChange={setDraft} start={start} changeFields={(change, set) => changeFields(time, change, set)} />,
    valid: (draft) => !exceptionOverlapError(ruleExceptions(draft)),
    onApply: (next) => onApply(withoutEmptyChanges(next)),
  });
}
