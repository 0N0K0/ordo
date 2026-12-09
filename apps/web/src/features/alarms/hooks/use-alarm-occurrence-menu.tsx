import { alarmRule, dayExceptionOn, followingScopeOffered, withException, withoutException, type AlarmOccurrence, type Recurrence } from '@ordo/shared';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { askScope } from '../../../components/recurrence/ask-scope';
import { askOccurrenceDeletion } from '../../../components/recurrence/ask-occurrence-deletion';
import { undoableRepetitionSave } from '../../../components/recurrence/undoable-save';
import * as fmt from '../../../lib/format';
import { useAlarmMutations, type Alarm } from '../api';
import { alarmPatch } from '../lib/alarm-input';
import { openAlarmExceptions } from '../components/open-alarm-exceptions';
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { notifyWithUndo, ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { useAlarmPage } from './use-alarm-page';

/**
 * Menu of an occurrence of a repeated alarm (its next one on its card), with the words of every occurrence:
 * « Modifier » asking which ones (`askScope`): this one alone (another day or time: its card in the exceptions modal,
 * `openAlarmExceptions`), it and the following ones (the alarm stops before it and a new one goes on from it:
 * `splitAlarm`, its toast with « Annuler » giving the alarm back as it was and deleting the new one: `undoSplit`; offered
 * neither on its first nor on its last one, as everywhere), or all of them (the alarm itself);
 * the alarm edited opened in its card on the page « Alarmes » (`useAlarmPage`); « Modifier » disabled while a split is
 * being saved (a double click splits once);
 * « Annuler » (it stays shown, struck through, and does not ring) or « Rétablir », with a toast to undo it;
 * « Supprimer » asking which ones (`askScope`): this one (a « rien » exception of its rule), it and the following ones
 * (its rule ends before it; not offered on its first nor its last one), or all of them (the alarm itself, its usual
 * confirmation, `onDeleteAll`). An alarm that does not repeat has none.
 * @param {(alarm: Alarm) => void} onDeleteAll Deletes the alarm itself (its confirmation).
 * @returns {(alarm: Alarm, occurrence: AlarmOccurrence) => RowMenuEntry[]} Entries of an occurrence.
 */
export function useAlarmOccurrenceMenu(onDeleteAll: (alarm: Alarm) => void): (alarm: Alarm, occurrence: AlarmOccurrence) => RowMenuEntry[] {
  const { patch, split, undoSplit } = useAlarmMutations();
  const { edit: onEdit } = useAlarmPage();
  /**
   * Saves another repetition of an alarm, its toast with « Annuler » back to the repetition it had
   * (`undoableRepetitionSave`).
   * @param {Alarm} alarm Alarm.
   * @param {Recurrence} recurrence Repetition.
   * @param {string} done Toast.
   * @param {Recurrence} before Repetition it had.
   * @returns {void}
   */
  const save = (alarm: Alarm, recurrence: Recurrence, done: string, before: Recurrence) =>
    undoableRepetitionSave((rule, callbacks) => patch.mutate({ id: alarm.id, input: alarmPatch({ recurrence: rule }, alarm) }, callbacks), before)(recurrence, done);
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
     * Changes this occurrence alone (another day or time: its card in the exceptions modal), it and the following ones
     * (a new alarm from it, opened in its card), or all of them (the alarm itself, opened in its card), as answered.
     * @returns {Promise<void>} Done.
     */
    const edit = async () => {
      const scope = await askScope({ action: 'update', title: 'Modifier une alarme', allowFollowing: followingScopeOffered(rule, alarm.startDate!, date) });
      if (scope === 'ALL') return onEdit(alarm.id);
      if (scope === 'FOLLOWING') {
        // A split already being saved (the menu opened again meanwhile): it alone.
        if (split.isPending) return;
        // Its toast with « Annuler »: the alarm back as the page had it, the new one deleted; the new alarm opened in its card.
        return split.mutate({ id: alarm.id, date }, { onError: onMutationError, onSuccess: (created) => {
            // The alarm itself (its first occurrence: « Toutes »): nothing split, it is opened.
            if (created.id === alarm.id) return onEdit(alarm.id);
            const { recurrence, exceptions } = alarm;
            notifyWithUndo(`« ${alarm.label} » s’arrête avant le ${day} : la suite est une nouvelle alarme.`, () =>
              undoSplit.mutate({ id: alarm.id, splitId: created.id, date, recurrence, exceptions }, ON_ERROR),
            );
            onEdit(created.id);
          },
        });
      }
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
        disabled: split.isPending,
      },
      // Cancelled, a moved one keeps its other day and time: given back, it is there again.
      occurrence.cancelled
        ? occurrenceEntry('restore', () => save(alarm, own?.startDate || own?.time ? withException(rule, { ...own, kind: 'MOVED' }) : withoutException(rule, date), `Occurrence du ${day} rétablie.`, rule), patch.isPending)
        : occurrenceEntry('cancel', () => save(alarm, withException(rule, { ...own, date, kind: 'CANCELLED' }), `Occurrence du ${day} annulée.`, rule), patch.isPending),
      occurrenceEntry('delete', () => void remove(), patch.isPending),
    ];
  };
}
