import type { Recurrence, RuleChange } from '@ordo/shared';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { openRepetitionModal } from '../../../components/recurrence/open-repetition-modal';
import { RuleExceptions } from '../../../components/recurrence/RuleExceptions';

/**
 * Fields of an occurrence of an alarm changed alone, in the exceptions modal: its day and its time (those of the alarm
 * not written: a change back to them is none).
 * @param {string} time Time of the alarm.
 * @param {RuleChange} change Change.
 * @param {(change: RuleChange) => void} onChange Its change.
 * @returns {JSX.Element} Fields.
 */
const changeFields = (time: string, change: RuleChange, onChange: (change: RuleChange) => void) => (
  <DateTimeField
    label="Date et heure"
    size="xs"
    day={change.startDate ?? change.date}
    time={change.time ?? time}
    onChange={(startDate, changed) => startDate && onChange({ date: change.date, startDate: startDate === change.date ? null : startDate, time: changed === time ? null : changed })}
  />
);

/**
 * Rule without its changes alone that change nothing (neither cancelled, nor another day or time).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Rule.
 */
const withoutEmptyChanges = (rule: Recurrence): Recurrence => (rule.changed ? { ...rule, changed: rule.changed.filter((change) => change.cancelled || change.startDate || change.time) } : rule);

/**
 * Opens the exceptions of an alarm in their modal (`openRepetitionModal`, « Exceptions de la répétition »): its
 * « rien » days and its occurrences cancelled or changed alone (`RuleExceptions`), each restored, a moved one changed
 * in its card (its date and time); applied on « Appliquer », those that change nothing left out.
 * @param {{ rule: Recurrence, start: string, time: string, onApply: (rule: Recurrence) => void }} options Rule, its first day, time of the alarm, applying.
 * @returns {() => void} Closes it.
 */
export function openAlarmExceptions({ rule, start, time, onApply }: { rule: Recurrence; start: string; time: string; onApply: (rule: Recurrence) => void }): () => void {
  return openRepetitionModal<Recurrence>({
    title: 'Exceptions de la répétition',
    value: rule,
    editor: (draft, setDraft) => <RuleExceptions rule={draft} onChange={setDraft} start={start} changeBody={(change, set) => changeFields(time, change, set)} />,
    onApply: (next) => onApply(withoutEmptyChanges(next)),
  });
}
