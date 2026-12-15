import { openFormPanel } from '../../../components/panels/panels';
import { changedScheduleSlot, changedWholeDaysPeriod, movedScheduleSeries, scheduleFollowingOffered, slotWords, UserError, type ScheduleSlotTime, type WorkScheduleRule } from '@ordo/shared';
import { ActionDeclined, notifyFailure, revertOnError, toastCallbacks } from '../../../components/feedback/notify';
import type { GiveUp } from '../../../hooks/use-group-close';
import { useRoutineMutations, type Routine } from '../../routines/api';
import * as fmt from '../../../lib/format';
import { useWorkScheduleMutations, type CalendarEventScope } from '../api';
import { askScope } from '../../../components/recurrence/ask-scope';
import { withMovedRuleChoice } from '../../../components/recurrence/ask-moved-rule';
import { fetchLostOnDelete } from '../../time/api';
import { scopeLostNote } from '../../time/lib/lost-on-delete';
import { RoutineOccurrenceForm, SlotEditForm } from '../components/CalendarEditForms';
import { routineFollowingOffered, skippedRepetition } from '../../routines/lib/skipped-repetition';
import { useRoutineRowsActions } from '../../routines/components/RoutineBulkBar';
import { useDeleteSchedules } from './use-delete-schedules';
import { runAction } from '../../../components/data-table/selection/selection-actions';
import { useCancelOccurrence } from '../../routines/hooks/use-cancel-occurrence';

/**
 * Error handler of a change asked from a panel whose change was given up (`GiveUp`): a question declined is told (the
 * change of the panel dropped), then the usual handler.
 * @param {GiveUp | undefined} giveUp Change given up, if any.
 * @param {(error: Error) => void} onError Usual handler.
 * @returns {(error: Error) => void} Handler.
 */
const declinedTold =
  (giveUp: GiveUp | undefined, onError: (error: Error) => void) =>
  (error: Error): void => {
    if (error instanceof ActionDeclined) giveUp?.declined();
    onError(error);
  };

/** Note of the question of the scope asked when the panel of a slot or of an occurrence of a routine opens. */
const SCOPE_NOTE = 'Les modifications faites dans le panneau, enregistrées par « Enregistrer » ou à sa fermeture, s’y appliqueront.';

/** Time of the day of a routine occurrence shown in the calendar. */
interface RoutineSlotTimes {
  index: number;
  fromTime: string | null;
  dueTime: string | null;
}

/** Occurrence of a routine shown in the calendar: its day now, and one of its times of the day. */
export interface RoutineOccurrenceRef {
  routine: Routine;
  /** Day that identifies it (its ticks, comments, changes): its due day, or the day of its rule when moved and kept apart. */
  date: string;
  /** Its real due day (the day it shows on once past). */
  dueDate: string;
  /** Its due day by its rule (or the day it was moved to): what a change keeping its day sends. Optional. Default = `dueDate`. */
  ruleDueDate?: string;
  /** Day it shows on (its due day once past, today while it runs, its first day before): a drag moves it from there. Optional. Default = its due day. */
  shownDate?: string;
  slot: RoutineSlotTimes;
  /** Cancelled (shown struck through): only given back. Optional. Default = false. */
  cancelled?: boolean;
  /** « Motif » of its exception, cancelled. Optional. Default = none. */
  reason?: string | null;
  /** Of an archived routine, before its archiving: read only. Optional. Default = false. */
  archived?: boolean;
}

/**
 * Toast of an exception added to a routine from the calendar (this occurrence only).
 * @param {{ label: string }} routine Routine.
 * @param {string} day Day of the occurrence.
 * @returns {string} Text.
 */
const exceptionAdded = (routine: { label: string }, day: string): string => `Exception ajoutée : « ${routine.label} » le ${fmt.dayLong(day)}, la règle ne change pas.`;

/**
 * Changes of the slots of the schedules and of the occurrences of the routines from the calendar, as those of the
 * recurring events: each asks whether it is an exception (this occurrence), applies to it and the following ones, or
 * to all of them.
 * @returns {object} Changers and form openers.
 */
export function useCalendarEdits() {
  const { update } = useWorkScheduleMutations();
  const { changeOccurrence, deleteOccurrence, patch } = useRoutineMutations();
  const cancelOccurrence = useCancelOccurrence();
  const routineRowsActions = useRoutineRowsActions();
  const deleteSchedules = useDeleteSchedules();

  /**
   * Moves, stretches or deletes (no change) a slot of a schedule (a créneau or an éphéméride: its own words); an
   * éphéméride of a single day moved to another day moves with its period without asking the scope.
   * @param {WorkScheduleRule} schedule Schedule.
   * @param {ScheduleSlotTime} slot Slot.
   * @param {ScheduleSlotTime | null} change New day and hours, or null: deleted.
   * @param {() => void} [revert] Puts the slot back in the calendar (cancelled or failed). Optional.
   * @param {GiveUp} [giveUp] Change of the panel it was asked from: given up once the days are chosen (the panel closes), a later question declined told. Optional.
   * @returns {Promise<void>}
   */
  const changeSlot = async (schedule: WorkScheduleRule, slot: ScheduleSlotTime, change: ScheduleSlotTime | null, revert?: () => void, giveUp?: GiveUp) => {
    const words = slotWords(schedule.ephemeris);
    // An éphéméride of a single day moved to another day moves with its period: nothing to choose.
    const wholePeriod = schedule.ephemeris && schedule.startDate === schedule.endDate && change && change.date !== slot.date;
    const scope = wholePeriod
      ? 'ALL'
      : await askScope({ action: change ? 'update' : 'delete', allowFollowing: scheduleFollowingOffered(schedule, slot), title: `${change ? 'Modifier' : 'Supprimer'} ${words.recurring}` });
    if (!scope) return revert?.();
    giveUp?.chosen();
    let next: ReturnType<typeof changedScheduleSlot>;
    try {
      // A case on the last day of the month moved to another day: its new rule is asked first (given up: put back).
      next = await withMovedRuleChoice((movedRule) => changedScheduleSlot(schedule, slot, change, scope, movedRule));
    } catch (error) {
      // Its last case deleted (« Toutes », or « Celle-ci et les suivantes » from its first day): the schedule itself goes,
      // after its usual confirmation (a schedule has a case at least); never archived.
      if (!change && error instanceof UserError && error.message === words.lastHours) return runAction(deleteSchedules([schedule]), giveUp?.declined);
      if (error instanceof ActionDeclined) giveUp?.declined();
      notifyFailure(error, 'Changement impossible.');
      return revert?.();
    }
    update.mutate(
      { id: schedule.id, input: next },
      {
        ...toastCallbacks(scope === 'THIS' ? `Exception ajoutée ${words.to} pour ce jour.` : change ? words.changed : `Horaires retirés ${words.of}.`),
        onError: declinedTold(giveUp, revertOnError(revert)),
      },
    );
  };

  /**
   * Moves or stretches a period of whole days (`isWholeDaysPeriod`, « Vacances » from 19 December to 3 January) to new
   * first and last days, as a whole: nothing to choose.
   * @param {WorkScheduleRule} schedule Schedule.
   * @param {string} from New first day.
   * @param {string} to New last day.
   * @param {() => void} [revert] Puts it back in the calendar (failed). Optional.
   * @returns {void}
   */
  const changePeriod = (schedule: WorkScheduleRule, from: string, to: string, revert?: () => void) => {
    let next: ReturnType<typeof changedWholeDaysPeriod>;
    try {
      next = changedWholeDaysPeriod(schedule, from, to);
    } catch (error) {
      notifyFailure(error, 'Changement impossible.');
      return revert?.();
    }
    update.mutate({ id: schedule.id, input: next }, { ...toastCallbacks(slotWords(schedule.ephemeris).changed), onError: revertOnError(revert) });
  };

  /**
   * Changes the day and the times of one time of the day of an occurrence of a routine.
   * @param {RoutineOccurrenceRef} occurrence Occurrence.
   * @param {string} to New day.
   * @param {{ fromTime: string | null, dueTime: string | null }} times New times.
   * @param {() => void} [revert] Puts it back in the calendar (cancelled or failed). Optional.
   * @param {string | null} [movedFrom] Day of the rule it was moved from, if any (« Celle-ci et les suivantes » is judged on the day of its rule). Optional.
   * @returns {Promise<void>}
   */
  const changeRoutine = async (occurrence: RoutineOccurrenceRef, to: string, times: { fromTime: string | null; dueTime: string | null }, revert?: () => void, movedFrom: string | null = null) => {
    const { routine, date, slot } = occurrence;
    const scope = await askScope({ action: 'update', title: 'Modifier une routine', allowFollowing: routineFollowingOffered(routine, movedFrom ?? date), allowAll: true });
    if (!scope) return revert?.();
    changeOccurrence.mutate(
      { id: routine.id, date, scope, to, slot: slot.index, ...times },
      {
        ...toastCallbacks(scope === 'THIS' ? exceptionAdded(routine, to) : `« ${routine.label} » modifiée.`),
        onError: revertOnError(revert),
      },
    );
  };

  /**
   * Places by hand the block of one time of the day of an occurrence of a routine within its range: this occurrence
   * only (its exception), its range and its day kept; nothing to choose.
   * @param {RoutineOccurrenceRef} occurrence Occurrence.
   * @param {string} to Its day kept (its due day by its rule).
   * @param {string} at Start of its block (HH:MM).
   * @param {() => void} [revert] Puts it back in the calendar (failed). Optional.
   * @returns {void}
   */
  const placeRoutineBlock = (occurrence: RoutineOccurrenceRef, to: string, at: string, revert?: () => void) => {
    const { routine, date, slot } = occurrence;
    changeOccurrence.mutate(
      { id: routine.id, date, scope: 'THIS', to, slot: slot.index, fromTime: slot.fromTime, dueTime: slot.dueTime, at },
      {
        ...toastCallbacks(exceptionAdded(routine, to)),
        onError: revertOnError(revert),
      },
    );
  };

  /**
   * Deletes an occurrence of a routine, asking which ones: this one (an occurrence « supprimée » on the day of its rule, on
   * every case that has that day: its comments, checklist and links go, once confirmed), it and the following ones
   * (the repetition stops before it, the previous ones untouched; not offered on its first nor its last one), or all
   * of them; all delete the routine itself (its usual confirmation: its
   * sub-routines, what is lost), never archive it.
   * @param {RoutineOccurrenceRef} occurrence Occurrence.
   * @param {string | null} movedFrom Day of the rule it was moved from, if any.
   * @param {GiveUp} [giveUp] Change of the panel it was asked from: given up once the occurrences deleted are chosen (the panel closes), a later question declined told. Optional.
   * @returns {Promise<void>}
   */
  const deleteRoutine = async (occurrence: RoutineOccurrenceRef, movedFrom: string | null, giveUp?: GiveUp) => {
    const { routine, date, dueDate } = occurrence;
    const ruleDay = movedFrom ?? date;
    const following = routineFollowingOffered(routine, ruleDay);
    const FOLLOWING = following ? await fetchLostOnDelete({ routineOccurrence: { id: routine.id, date, scope: 'FOLLOWING' } }) : undefined;
    const scope = await askScope({ action: 'delete', title: 'Supprimer une occurrence de routine', allowFollowing: following, note: FOLLOWING && scopeLostNote({ FOLLOWING }) });
    if (!scope) return;
    giveUp?.chosen();
    if (scope === 'THIS') {
      const callbacks = toastCallbacks(`Occurrence du ${fmt.dayLong(dueDate)} supprimée.`);
      patch.mutate({ id: routine.id, input: skippedRepetition(routine, ruleDay) }, { ...callbacks, onError: declinedTold(giveUp, callbacks.onError) });
      return;
    }
    // All of them, or from its first one: the routine itself (as « Supprimer la routine »).
    if (scope === 'ALL' || !routine.firstDate || ruleDay <= routine.firstDate) {
      runAction(routineRowsActions([routine]).remove, giveUp?.declined);
      return;
    }
    const callbacks = toastCallbacks(`« ${routine.label} » s’arrête avant le ${fmt.dayLong(dueDate)}.`);
    deleteOccurrence.mutate({ id: routine.id, date, scope }, { ...callbacks, onError: declinedTold(giveUp, callbacks.onError) });
  };

  /**
   * Opens the panel of a slot of a schedule (a créneau or an éphéméride), saved by « Enregistrer » or on closing: asks first, once,
   * which days its changes apply to (dismissed: it opens read only).
   * @param {WorkScheduleRule} schedule Schedule.
   * @param {string} label Label shown (its kind).
   * @param {ScheduleSlotTime} slot Slot.
   * @returns {Promise<void>}
   */
  const openSlot = async (schedule: WorkScheduleRule, label: string, slot: ScheduleSlotTime) => {
    // Dismissed: no scope, the panel opens read only.
    const words = slotWords(schedule.ephemeris);
    const scope = await askScope({ action: 'update', allowFollowing: scheduleFollowingOffered(schedule, slot), title: `Modifier ${words.recurring}`, note: SCOPE_NOTE });
    // An occurrence moved to another day, « Celle-ci et les suivantes » or « Toutes »: the values of its series on its
    // own day, as an event changed alone; the panel stays the one of that occurrence.
    const series = scope && scope !== 'THIS' ? movedScheduleSeries(schedule, slot)?.series : undefined;
    openFormPanel(`${words.title} du ${fmt.dayLong(slot.date)}`, (close) => (
      <SlotEditForm
        label={label}
        schedule={schedule}
        slot={series ?? slot}
        scope={scope}
        onClose={close}
        onDelete={(current, now, giveUp) => void changeSlot(current, now, null, undefined, giveUp)}
      />
    ));
  };

  /**
   * Opens the panel of an occurrence of a routine, saved by « Enregistrer » or on closing: asks first, once, which
   * occurrences its changes apply to (dismissed: it opens read only); a cancelled occurrence, or one of an archived
   * routine, opens without asking.
   * @param {RoutineOccurrenceRef} occurrence Occurrence.
   * @param {string | null} movedFrom Day of the rule it was moved from, if any.
   * @returns {Promise<void>}
   */
  const openRoutine = async (occurrence: RoutineOccurrenceRef, movedFrom: string | null) => {
    // Dismissed: no scope, the panel opens read only.
    const scope: CalendarEventScope | null =
      occurrence.cancelled || occurrence.archived
        ? 'THIS'
        : await askScope({ action: 'update', title: 'Modifier une routine', allowFollowing: routineFollowingOffered(occurrence.routine, movedFrom ?? occurrence.date), note: SCOPE_NOTE });
    openFormPanel(`« ${occurrence.routine.label} » du ${fmt.dayLong(occurrence.dueDate)}`, (close) => (
      <RoutineOccurrenceForm
        occurrence={occurrence}
        movedFrom={movedFrom}
        scope={scope}
        onClose={close}
        onCancel={(giveUp) => cancelOccurrence.cancel({ routineId: occurrence.routine.id, date: occurrence.date, dueDate: occurrence.dueDate, movedFrom }, giveUp.chosen)}
        onDelete={(giveUp) => void deleteRoutine(occurrence, movedFrom, giveUp)}
        onRestore={() => {
          close();
          // As before its cancel (its day, kept apart, its times), as « Annuler » of the cancel does.
          cancelOccurrence.restore({ routineId: occurrence.routine.id, date: occurrence.date, dueDate: occurrence.dueDate });
        }}
      />
    ));
  };

  return { changeSlot, changePeriod, changeRoutine, placeRoutineBlock, openSlot, openRoutine };
}
