import { NoticeAlert } from '../../../components/feedback/NoticeAlert';

import { plannedSlots, scheduleExceptionOn, withinSlots, type WorkScheduleRule } from '@ordo/shared';
import { parisInstant } from '../../../lib/dates';

import { useWorkingHours } from '../api';
import { useActiveWorkspace } from '../../workspaces/api';
import { useSlotRules } from '../hooks/use-slot-rules';
import { unavailableWarning } from '../lib/schedule-text';

interface AvailabilityHintProps {
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
}

/**
 * Warning of a timed event of one day outside the planned working hours of that day, with the reason of the exception
 * a schedule follows that day when it has one (« Congés »), PRO only; null when none.
 * @param {WorkScheduleRule[]} rules Working hours (`useWorkingHours`).
 * @param {string} date Day of the event.
 * @param {string} startTime Start.
 * @param {string} endTime End.
 * @returns {string | null} Message.
 */
function workingHoursWarning(rules: readonly WorkScheduleRule[], date: string, startTime: string, endTime: string): string | null {
  const slots = plannedSlots(rules, date, date);
  // Within the slots of a schedule working that day (another one may have its occurrences « supprimées »): fine.
  if (withinSlots(slots, date, startTime, endTime)) return null;
  // The reason of the exception a schedule follows that day (« Congés », « Formation »), when it has one.
  // Only of the schedules without slot that day.
  const working = new Set(slots.map((slot) => slot.scheduleId));
  const reason = rules
    .filter((schedule) => !working.has(schedule.id))
    .map((schedule) => scheduleExceptionOn(schedule.exceptions, date))
    .find((exception) => exception?.reason)?.reason;
  const told = reason ? ` : ${reason}` : '';
  if (slots.length) return `En dehors de vos créneaux de travail ce jour-là (${slots.map((slot) => `${slot.start}–${slot.end}`).join(', ')})${told}.`;
  // A day « supprimée »: no slot that day; none planned otherwise.
  const deleted = rules.some((schedule) => scheduleExceptionOn(schedule.exceptions, date)?.kind === 'NONE');
  return deleted ? `Pas de créneau de travail ce jour-là${told}.` : 'Pas de créneau de travail prévu ce jour-là.';
}

/**
 * Warnings of a timed event, saved all the same: during a slot « Indisponible » of the workspace (« Pendant
 * « Sommeil » (indisponible). », any workspace, over several days too), and, in a PRO workspace, for an event of one
 * day, outside the planned working hours of that day. The working hours leave out the éphémérides, the archived
 * créneaux and those of an archived kind. Nothing for an all-day event.
 * @param {AvailabilityHintProps} props Dates and times of the event.
 * @returns {JSX.Element | null} Warnings.
 */
export function AvailabilityHint({ allDay, startDate, startTime, endDate, endTime }: AvailabilityHintProps) {
  // The working hours: the créneaux counted (no éphéméride; none archived).
  const { data: rules } = useWorkingHours();
  const slotRules = useSlotRules();
  // In a personal workspace, slots are no working hours: nothing to warn about.
  const { perso } = useActiveWorkspace();
  if (allDay || !startTime || !endTime || !startDate || !endDate) return null;
  const messages = [
    unavailableWarning(slotRules.unavailable(parisInstant(startDate, startTime), parisInstant(endDate, endTime))),
    !perso && rules?.length && startDate === endDate ? workingHoursWarning(rules, startDate, startTime, endTime) : null,
  ].filter((message): message is string => Boolean(message));
  if (!messages.length) return null;
  return (
    <NoticeAlert kind="warning" py="xs">
      {messages.join(' ')}
    </NoticeAlert>
  );
}
