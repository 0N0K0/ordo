import { TimePicker } from '@mantine/dates';
import { exceptionEnd, type Recurrence, type RuleException } from '@ordo/shared';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { openRuleExceptions } from '../../../components/recurrence/open-rule-exceptions';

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
 * Opens the exceptions of an alarm in their modal (`openRuleExceptions`): its days and periods « supprimées »,
 * « annulées » or « modifiées », a « modifiée » one changed in its card (a day: its date and time; a period: its time).
 * Opened from an occurrence (`opened`), its card starts unfolded.
 * @param {{ rule: Recurrence, start: string, time: string, onApply: (rule: Recurrence) => void, opened?: string }} options Rule, its first day, time of the alarm, applying, day of the occurrence (optional).
 * @returns {() => void} Closes it.
 */
export function openAlarmExceptions({ rule, start, time, onApply, opened }: { rule: Recurrence; start: string; time: string; onApply: (rule: Recurrence) => void; opened?: string }): () => void {
  return openRuleExceptions({ rule, start, onApply, opened, changeFields: (change, set) => changeFields(time, change, set) });
}
