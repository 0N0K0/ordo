import { DAY_REMINDER_KINDS, EVENT_REMINDER_ANCHORS, REMINDER_KINDS, ROUTINE_REMINDER_ANCHORS, type Reminder, type ReminderFields } from '@ordo/shared';
import type { ReactNode } from 'react';
import { RemindersSelect } from './RemindersSelect';

/** Props of the « Rappels » of an item: its reminders, their change, the error of the list, disabled. */
interface ItemRemindersProps {
  value: readonly ReminderFields[];
  onChange: (reminders: Reminder[]) => void;
  error?: ReactNode;
  disabled?: boolean;
}

interface TaskRemindersFieldProps extends ItemRemindersProps {
  /** « Ouverture », « Début » and « Échéance » of the task (YYYY-MM-DD). */
  minDate: string | null | undefined;
  startDate: string | null | undefined;
  deadline: string | null | undefined;
  /** Its « Horaires » allow no day before its « Échéance » (no real one): nothing rings, the field disabled. Optional. */
  noDueDay?: boolean;
}

/** Why the reminders of a task with an « Échéance » but no real one are disabled. */
export const NO_DUE_DAY_REMINDERS = 'Aucun jour possible selon ses horaires : rien ne sonnera.';

/**
 * « Rappels » of a task (its creation form, its panel, the panel of its reminders): times of the day, rung every day
 * it is to do, from its « Ouverture » or its « Début » (`taskOpensOn`) to its « Échéance » (the « Échéance » day only
 * without either), or once some days
 * before its « Échéance » (« N jours avant, à HH:MM »); disabled without « Échéance », or without a real one
 * (`noDueDay`: `NO_DUE_DAY_REMINDERS`).
 * @param {TaskRemindersFieldProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function TaskRemindersField({ value, minDate, startDate, deadline, noDueDay = false, onChange, error, disabled = false }: TaskRemindersFieldProps) {
  return (
    <RemindersSelect
      kinds={DAY_REMINDER_KINDS}
      day=""
      dayLabel="Chaque jour"
      label="Rappels"
      description={
        !deadline
          ? 'Donnez-lui une échéance pour recevoir des rappels.'
          : noDueDay
            ? NO_DUE_DAY_REMINDERS
            : minDate || startDate
            ? 'Chaque jour où elle est à faire, de l’ouverture ou du début à l’échéance, à ces heures ; ou quelques jours avant l’échéance.'
            : 'Le jour de l’échéance, à ces heures ; ou quelques jours avant.'
      }
      disabled={disabled || !deadline || noDueDay}
      value={value}
      onChange={onChange}
      error={error}
    />
  );
}

/**
 * « Rappels » of a routine (its panel, the panel of its reminders): before its moments or at a time of its days; at a
 * time only when it has no hour.
 * @param {ItemRemindersProps & { timed: boolean }} props Component props, and whether the routine has hours
 *   (`routineHasHours`).
 * @returns {JSX.Element} Field.
 */
export function RoutineRemindersField({ timed, value, onChange, error, disabled }: ItemRemindersProps & { timed: boolean }) {
  return (
    <RemindersSelect
      label="Rappels"
      description={
        timed
          ? 'Pour chaque occurrence : avant le début ou la fin de chaque moment obligatoire non coché (un moment facultatif ne sonne jamais), le jour de l’ouverture ou celui de l’échéance (« dès » / « jusqu’à », l’autre heure selon la durée du moment), 24 h au plus ; ou à une heure de l’un de ces jours ou de quelques jours avant.'
          : 'À une heure du jour de l’ouverture ou de l’échéance, ou de quelques jours avant : donnez une heure « dès » ou « jusqu’à » à ses moments (ou un créneau) pour des rappels avant eux.'
      }
      kinds={timed ? REMINDER_KINDS : DAY_REMINDER_KINDS}
      anchors={ROUTINE_REMINDER_ANCHORS}
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
    />
  );
}

/**
 * « Rappels » of an event, for its whole series (its panel, the panel of its reminders): before its start or its end,
 * or at a time of its first or last day or of some days before.
 * @param {ItemRemindersProps & { allDay: boolean }} props Component props, and whether the event lasts whole days.
 * @returns {JSX.Element} Field.
 */
export function EventRemindersField({ allDay, value, onChange, error, disabled }: ItemRemindersProps & { allDay: boolean }) {
  return (
    <RemindersSelect
      label="Rappels"
      description={
        allDay
          ? 'Avant minuit le premier jour (« 6 h avant » : la veille à 18 h), 24 h au plus ; ou à une heure du premier jour ou de quelques jours avant ; ou de même depuis la fin (minuit après le dernier jour).'
          : 'Avant le début, 24 h au plus ; ou à une heure du premier jour ou de quelques jours avant ; ou de même depuis la fin.'
      }
      anchors={EVENT_REMINDER_ANCHORS}
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
    />
  );
}

/**
 * « Rappels » of an éphéméride (its panel): counted from the first day of each run of days it covers (midnight for a
 * whole day): before its start, 24 h at most; or at a time of that day or of some days before.
 * @param {ItemRemindersProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function EphemerisRemindersField({ value, onChange, error, disabled }: ItemRemindersProps) {
  return (
    <RemindersSelect
      label="Rappels"
      description="Comptés depuis le premier jour de chaque suite de jours qu’elle couvre (minuit pour une journée entière) : avant son début, 24 h au plus ; ou à une heure de ce jour ou de quelques jours avant."
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
    />
  );
}
