import { alarmRule, dayExceptionOn, withException, withoutException, type AlarmOccurrence, type Recurrence } from '@ordo/shared';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { askScope } from '../../../components/recurrence/ask-scope';
import { askOccurrenceDeletion } from '../../../components/recurrence/ask-occurrence-deletion';
import { notifyWithUndo, ON_ERROR, onMutationError } from '../../../lib/notify';
import * as fmt from '../../../lib/format';
import { useAlarmMutations, type Alarm } from '../api';
import { toAlarmInput } from '../lib/alarm-input';
import { openAlarmExceptions } from '../lib/open-alarm-exceptions';
import { PencilSimpleIcon } from '@phosphor-icons/react';

/**
 * Menu of an occurrence of a repeated alarm (its next one on its card), with the words of every occurrence:
 * « Modifier » asking which ones (`askScope`, never « Celle-ci et les suivantes »): this one alone (another day or
 * time: its card in the exceptions modal, `openAlarmExceptions`) or all of them (the alarm itself, `onEditAll`);
 * « Annuler » (it stays shown, struck through, and does not ring) or « Rétablir », with a toast to undo it;
 * « Supprimer » asking which ones (`askScope`): this one (a « rien » exception of its rule), it and the following ones
 * (its rule ends before it; not offered on its first nor its last one), or all of them (the alarm itself, its usual
 * confirmation, `onDeleteAll`). An alarm that does not repeat has none.
 * @param {(alarm: Alarm) => void} onDeleteAll Deletes the alarm itself (its confirmation).
 * @param {(alarm: Alarm) => void} onEditAll Edits the alarm itself (« Toutes »).
 * @returns {(alarm: Alarm, occurrence: AlarmOccurrence) => RowMenuEntry[]} Entries of an occurrence.
 */
export function useAlarmOccurrenceMenu(onDeleteAll: (alarm: Alarm) => void, onEditAll: (alarm: Alarm) => void): (alarm: Alarm, occurrence: AlarmOccurrence) => RowMenuEntry[] {
  const { update } = useAlarmMutations();
  /**
   * Saves another repetition of an alarm.
   * @param {Alarm} alarm Alarm.
   * @param {Recurrence} recurrence Repetition.
   * @param {string} done Toast, with « Annuler » back to the repetition it had.
   * @param {Recurrence} before Repetition it had.
   * @returns {void}
   */
  const save = (alarm: Alarm, recurrence: Recurrence, done: string, before: Recurrence) =>
    update.mutate(
      { id: alarm.id, input: toAlarmInput(alarm, { recurrence }) },
      { onError: onMutationError, onSuccess: () => notifyWithUndo(done, () => update.mutate({ id: alarm.id, input: toAlarmInput(alarm, { recurrence: before }) }, ON_ERROR)) },
    );
  return (alarm, occurrence) => {
    const rule = alarmRule(alarm);
    if (!rule || !alarm.startDate) return [];
    const { date } = occurrence;
    // Its change alone, if any (cancelled, another day or time; that of a period read as that day's).
    const found = dayExceptionOn(rule, date);
    const own = found && found.kind !== 'NONE' ? found : undefined;
    const day = fmt.dayLong(date);
    /**
     * Deletes this occurrence, it and the following ones, or the alarm, as answered (`askOccurrenceDeletion`).
     * @returns {Promise<void>} Done.
     */
    const remove = () =>
      askOccurrenceDeletion({
        rule,
        start: alarm.startDate!,
        date,
        title: 'Supprimer une occurrence d’alarme',
        label: alarm.label,
        save: (recurrence, done) => save(alarm, recurrence, done, rule),
        removeAll: () => onDeleteAll(alarm),
      });
    /**
     * Changes this occurrence alone (another day or time: its card in the exceptions modal), or all of them (the alarm
     * itself, `onEditAll`), as answered.
     * @returns {Promise<void>} Done.
     */
    const edit = async () => {
      const scope = await askScope({ action: 'update', title: 'Modifier une alarme', allowFollowing: false });
      if (scope === 'ALL') return onEditAll(alarm);
      if (scope !== 'THIS') return;
      openAlarmExceptions({
        rule: withException(rule, own ?? { date, kind: 'MOVED' }),
        start: alarm.startDate!,
        opened: date,
        time: alarm.time ?? '09:00',
        onApply: (next) => save(alarm, next, `Occurrence du ${day} modifiée.`, rule),
      });
    };
    return [
      {
        label: 'Modifier',
        icon: <PencilSimpleIcon aria-hidden />,
        onClick: () => void edit(),
      },
      // Cancelled, a moved one keeps its other day and time: given back, it is there again.
      occurrence.cancelled
        ? occurrenceEntry('restore', () => save(alarm, own?.startDate || own?.time ? withException(rule, { ...own, kind: 'MOVED' }) : withoutException(rule, date), `Occurrence du ${day} rétablie.`, rule), update.isPending)
        : occurrenceEntry('cancel', () => save(alarm, withException(rule, { ...own, date, kind: 'CANCELLED' }), `Occurrence du ${day} annulée.`, rule), update.isPending),
      occurrenceEntry('delete', () => void remove(), update.isPending),
    ];
  };
}
