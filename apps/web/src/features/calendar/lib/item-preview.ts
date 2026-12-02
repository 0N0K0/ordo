import { formatDuration, readReminders, storedRecurrence, windowText, type ItemLink } from '@ordo/shared';
import { CheckSquareIcon } from '@phosphor-icons/react';
import type { DataColumn, YesNoIcons } from '../../../components/data-table/table/data-table';
import { previewLine, type PreviewGroup, type PreviewLine } from '../../../components/dialogs/item-preview';
import { alarmWords, type ReminderTarget } from '../../../components/inputs/reminder-presets';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { describeRecurrence } from '../../../components/recurrence/describe-recurrence';
import * as fmt from '../../../lib/format';
import type { Routine } from '../../routines/api';
import type { Task } from '../../tasks/api';
import type { TaskTableRow } from '../../tasks/lib/task-columns';
import type { CalendarSubscription, EventOccurrence } from '../api';
import type { RoutineOccurrenceRef } from '../hooks/calendar-edits';
import { columnValues, yesNoValue, type BlockFieldColumns } from './block-fields';
import { occurrenceMomentText } from './event-moment';
import { inWorkspace } from './layer-label';

/** What a click in the calendar opens in its read preview: an event, an occurrence of a routine, a task, an event of another workspace. */
export type PreviewTarget =
  | { kind: 'event'; occurrence: EventOccurrence }
  | { kind: 'routine'; occurrence: RoutineOccurrenceRef; movedFrom: string | null }
  | { kind: 'task'; task: Task }
  | { kind: 'subscribed'; occurrence: EventOccurrence; subscription: CalendarSubscription };

/**
 * Item an element of the calendar shows in its read preview (its `extendedProps`): an event, or its travel there and
 * back (the event); an occurrence of a routine, or its travel; a task (its block, its period, its « Échéance »); an
 * event of a calendar of another workspace. Null for the others (chronos, birthdays, slots), which open as before.
 * @param {Record<string, unknown>} props `extendedProps` of the element clicked.
 * @returns {PreviewTarget | null} Item previewed.
 */
export function previewTarget(props: Record<string, unknown>): PreviewTarget | null {
  switch (props.kind) {
    case 'event':
    case 'travel':
      return { kind: 'event', occurrence: props.occurrence as EventOccurrence };
    case 'routine':
    case 'routineTravel':
      return { kind: 'routine', occurrence: props.occurrence as RoutineOccurrenceRef, movedFrom: (props.movedFrom as string | null | undefined) ?? null };
    case 'task':
      return { kind: 'task', task: props.task as Task };
    case 'subscribed':
      return { kind: 'subscribed', occurrence: props.occurrence as EventOccurrence, subscription: props.subscription as CalendarSubscription };
    default:
      return null;
  }
}

/**
 * Icons of « Occupé(e) » / « Libre » in the preview of an event: an orange square for « Occupé(e) » (its assignees do
 * nothing else), a green square for « Libre ».
 */
export const BUSY_PREVIEW_ICONS: YesNoIcons = { yes: { icon: CheckSquareIcon, tone: 'warning' }, no: 'check' };

/**
 * Lines of columns of the table of an item, in the order given: each with its values as its table writes them; a yes /
 * no by its square read icon and the name of its value, without the name of its field (the icons of its column, or
 * those given for it in `icons`); an empty value, or a column not found, has none.
 * @param {readonly DataColumn<R>[]} columns Columns of its table.
 * @param {R} row Row of the item.
 * @param {readonly string[]} ids Columns shown.
 * @param {Readonly<Record<string, YesNoIcons>>} [icons] Icons of yes / no columns, by id, instead of theirs. Optional.
 * @returns {PreviewLine[]} Lines.
 */
export function columnPreviewLines<R>(columns: readonly DataColumn<R>[], row: R, ids: readonly string[], icons: Readonly<Record<string, YesNoIcons>> = {}): PreviewLine[] {
  return ids.flatMap((id): PreviewLine[] => {
    const column = columns.find((item) => item.id === id);
    if (!column) return [];
    const values = columnValues(column, row);
    if (!values.length) return [];
    const yesNo = yesNoValue(column, row);
    if (yesNo !== undefined) return yesNo === null ? [] : [{ label: null, values: [yesNo.name], yesNo: { value: yesNo.value, labels: column.groupLabels, icons: icons[id] ?? column.yesNoIcons } }];
    return [{ label: column.label, values }];
  });
}

/**
 * Travel there and back of an item (minutes): « Trajet aller », « Trajet retour » in the words of the durations.
 * @param {{ travelBefore: number, travelAfter: number }} item Item.
 * @returns {PreviewLine[]} Lines.
 */
const travelLines = ({ travelBefore, travelAfter }: { travelBefore: number; travelAfter: number }): PreviewLine[] => [
  previewLine('Trajet aller', [travelBefore > 0 && formatDuration(travelBefore * 60)]),
  previewLine('Trajet retour', [travelAfter > 0 && formatDuration(travelAfter * 60)]),
];

/**
 * « Alarmes » of an item, in the words of the summary of the group in its form (`alarmWords`): « Rappels », « Minuteurs ».
 * @param {unknown} reminders Reminders.
 * @param {ReminderTarget} target What they count from.
 * @param {number} countdowns Saved timers it launches.
 * @returns {PreviewLine[]} Lines.
 */
const alarmLines = (reminders: unknown, target: ReminderTarget, countdowns: number): PreviewLine[] => {
  const words = alarmWords(readReminders(reminders), target, countdowns);
  return [previewLine('Rappels', words.reminders), previewLine('Minuteurs', [words.countdowns])];
};

/**
 * « Liens » of an item, opened in a new tab.
 * @param {readonly ItemLink[]} links Links.
 * @returns {PreviewLine} Line.
 */
const linksLine = (links: readonly ItemLink[]): PreviewLine => ({ label: 'Liens', values: [], links });

/**
 * Lines of the preview of an occurrence of an event of the workspace, grouped as its form: its project, its day and
 * hours, where it was postponed to or comes from, under its title; « Relations » (tasks, routines of its days), « Classement », « Parties prenantes », « Dates et
 * heures » (repetition, time spent), « Lieu » (place, travel), « Alarmes », « Ressources » (links, documents). The values
 * are those of the columns the calendar filters events by (`eventFilterColumns`).
 * @param {Extract<TaskTableRow, { kind: 'event' }>} row Row of the occurrence in the words of the task table (`eventRow`).
 * @param {BlockFieldColumns['events']} columns Columns of the events.
 * @param {(id: string) => string | undefined} routineLabel Label of a routine (none: not found).
 * @returns {PreviewGroup[]} Groups.
 */
export function eventPreviewGroups(row: Extract<TaskTableRow, { kind: 'event' }>, columns: BlockFieldColumns['events'], routineLabel: (id: string) => string | undefined): PreviewGroup[] {
  const occurrence = row.event;
  const lines = (ids: readonly string[]) => columnPreviewLines<TaskTableRow>(columns, row, ids, { busy: BUSY_PREVIEW_ICONS });
  const rule = storedRecurrence(occurrence.recurrence);
  return [
    {
      title: null,
      lines: [
        ...lines(['project']),
        previewLine(null, [occurrenceMomentText(occurrence)]),
        // Where it was postponed to (each postponement on its own line), where it comes from.
        previewLine(
          'Reporté au',
          occurrence.postponedTo.map((next) => `${fmt.dayLong(next.startDate)}${next.startTime ? ` à ${next.startTime}` : ''}`),
        ),
        previewLine('Report de', [occurrence.postponedFrom && `« ${occurrence.postponedFrom.label} »${occurrence.postponedFrom.date ? ` du ${fmt.dayLong(occurrence.postponedFrom.date)}` : ''}`]),
      ],
    },
    { title: PANEL_GROUPS.relations, lines: [...lines(['tasks']), previewLine('Routines', [...new Set(occurrence.routineLinks.map((link) => routineLabel(link.routineId)))])] },
    { title: PANEL_GROUPS.ranking, lines: lines(['calendar', 'categories']) },
    { title: PANEL_GROUPS.people, lines: lines(['assignees', 'busy', 'beneficiaries']) },
    { title: PANEL_GROUPS.dates, lines: [previewLine('Répétition', [rule && fmt.capitalize(describeRecurrence(rule, occurrence.seriesStartDate ?? occurrence.startDate))]), ...lines(['trackedTime'])] },
    { title: PANEL_GROUPS.place, lines: [...lines(['location']), ...travelLines(occurrence)] },
    { title: PANEL_GROUPS.alarms, lines: alarmLines(occurrence.reminders, 'event', occurrence.savedCountdownIds.length) },
    { title: PANEL_GROUPS.resources, lines: [linksLine(occurrence.links)] },
  ];
}

/**
 * Lines of the preview of an event of a calendar of another workspace: its calendar « Libellé · Espace » and its day and
 * hours under its title, « Lieu », « Ressources » (links); its other values are those of its own workspace.
 * @param {EventOccurrence} occurrence Occurrence.
 * @param {CalendarSubscription} subscription Calendar it comes from.
 * @returns {PreviewGroup[]} Groups.
 */
export function subscribedPreviewGroups(occurrence: EventOccurrence, subscription: CalendarSubscription): PreviewGroup[] {
  return [
    { title: null, lines: [previewLine('Calendrier', [inWorkspace(subscription.label, subscription.workspace.label)]), previewLine(null, [occurrenceMomentText(occurrence)])] },
    { title: PANEL_GROUPS.place, lines: [previewLine('Lieu', [occurrence.location]), ...travelLines(occurrence)] },
    { title: PANEL_GROUPS.resources, lines: [linksLine(occurrence.links)] },
  ];
}

/**
 * Day and hours of an occurrence of a routine: « Lundi 3 novembre 2026, 07:00–08:00 » (the hours of its time of the
 * day; none without hours), « (facultatif) » for an optional one.
 * @param {RoutineOccurrenceRef} occurrence Occurrence.
 * @param {boolean} [optional] Optional time of the day. Optional. Default = false.
 * @returns {string} Text.
 */
export function routineMomentText(occurrence: RoutineOccurrenceRef, optional = false): string {
  const hours = windowText(occurrence.slot);
  return `${fmt.capitalize(fmt.dayLong(occurrence.dueDate))}${hours ? `, ${hours}` : ''}${optional ? ' (facultatif)' : ''}`;
}

/**
 * Lines of the preview of an occurrence of a routine, grouped as the routine form: its project and its day and hours
 * under its title; « Relations », « Classement », « Parties prenantes », « Planification » (repetition, first time,
 * opening, slots, time spent), « Lieu », « Alarmes », « Ressources ». The values are those of the columns of the routine
 * table.
 * @param {RoutineOccurrenceRef} occurrence Occurrence.
 * @param {BlockFieldColumns['routines']} columns Columns of the routines.
 * @param {{ optional?: boolean, repetition?: readonly string[] }} [options] Optional time of the day (default = false), and its repetition in words (`routineRepetitionWords`, a line each; default = none). Optional.
 * @returns {PreviewGroup[]} Groups.
 */
export function routinePreviewGroups(occurrence: RoutineOccurrenceRef, columns: BlockFieldColumns['routines'], { optional = false, repetition = [] }: { optional?: boolean; repetition?: readonly string[] } = {}): PreviewGroup[] {
  const { routine } = occurrence;
  const lines = (ids: readonly string[]) => columnPreviewLines<Routine>(columns, routine, ids);
  return [
    { title: null, lines: [...lines(['project']), previewLine(null, [routineMomentText(occurrence, optional)])] },
    { title: PANEL_GROUPS.relations, lines: lines(['parent', 'subRoutines', 'requires', 'blocks', 'related']) },
    { title: PANEL_GROUPS.ranking, lines: lines(['categories', 'priority', 'type']) },
    { title: PANEL_GROUPS.people, lines: lines(['assignees', 'beneficiaries']) },
    { title: PANEL_GROUPS.planning, lines: [previewLine('Répétition', repetition), ...lines(['startDate', 'opensOn', 'slots', 'trackedTime'])] },
    { title: PANEL_GROUPS.place, lines: lines(['location', 'travelBefore', 'travelAfter']) },
    { title: PANEL_GROUPS.alarms, lines: alarmLines(routine.reminders, 'routine', routine.savedCountdownIds.length) },
    { title: PANEL_GROUPS.resources, lines: [linksLine(routine.links)] },
  ];
}

/**
 * Lines of the preview of a task, grouped as its panel: its project under its title; « Relations », « Classement »,
 * « Parties prenantes », « Charge » (effort, duration, time spent), « Périodes », « Alarmes », « Lieu », « Ressources ».
 * The values are those of the columns of the task table.
 * @param {Extract<TaskTableRow, { kind: 'task' }>} row Row of the task (`taskRow`).
 * @param {BlockFieldColumns['tasks']} columns Columns of the tasks.
 * @returns {PreviewGroup[]} Groups.
 */
export function taskPreviewGroups(row: Extract<TaskTableRow, { kind: 'task' }>, columns: BlockFieldColumns['tasks']): PreviewGroup[] {
  const { task } = row;
  const lines = (ids: readonly string[]) => columnPreviewLines<TaskTableRow>(columns, row, ids);
  return [
    { title: null, lines: lines(['project']) },
    { title: PANEL_GROUPS.relations, lines: lines(['parent', 'subtasks', 'blockedBy', 'blocking', 'related']) },
    { title: PANEL_GROUPS.ranking, lines: lines(['status', 'priority', 'type', 'tags']) },
    { title: PANEL_GROUPS.people, lines: lines(['assignees', 'beneficiaries']) },
    { title: PANEL_GROUPS.workload, lines: [...lines(['effort']), previewLine('Durée', [task.duration != null && formatDuration(task.duration * 60)]), ...lines(['trackedTime'])] },
    { title: PANEL_GROUPS.periods, lines: lines(['milestone', 'sprint', 'startDate', 'endDate', 'minDate', 'deadline', 'slots', 'hours']) },
    { title: PANEL_GROUPS.alarms, lines: alarmLines(task.reminders, 'item', task.savedCountdownIds.length) },
    { title: PANEL_GROUPS.place, lines: lines(['location']) },
    { title: PANEL_GROUPS.resources, lines: [linksLine(task.links)] },
  ];
}

/**
 * Reason of a cancelled occurrence of a routine (its « Motif »), shown in its « Annulée » badge: that of the occurrence
 * as the cache holds it now, else that of the occurrence clicked; none when it is not cancelled.
 * @param {RoutineOccurrenceRef} occurrence Occurrence clicked.
 * @param {{ cancelled: boolean, reason?: string | null } | undefined} current The occurrence of the cache. Optional.
 * @returns {string | null} Reason.
 */
export function routineCancelReason(occurrence: RoutineOccurrenceRef, current?: { cancelled: boolean; reason?: string | null }): string | null {
  if (!(current?.cancelled ?? occurrence.cancelled)) return null;
  return (current ? current.reason : occurrence.reason) || null;
}
