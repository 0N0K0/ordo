import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import { CheckSquareIcon } from '@phosphor-icons/react';
import { multiValues, withArchived, type DataColumn, type YesNoIcons } from '../../../components/data-table/table/data-table';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { itemChoices } from '../../../components/items/item-look';
import { categoryOptions, categoryPaths } from '../../../components/tree/category-tree';
import { EVENT_STATES, eventState } from '../../tasks/lib/event-format';
import { eventRowKey, type TaskTableRow } from '../../tasks/lib/task-columns';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import type { Calendar, CalendarCategory, EventOccurrence } from '../api';

/** Columns of the task table an event fills, filtered as there (label, project, people, place, dates, time, documents). */
const EVENT_TASK_COLUMNS = ['label', 'project', 'assignees', 'beneficiaries', 'location', 'startDate', 'endDate', 'trackedTime', 'description', 'documents'];

/**
 * Icons of « Occupé(e) » / « Libre », everywhere the value shows (the filter, the preview of an event): an orange checked
 * square for « Occupé(e) » (its assignees do nothing else), a green one for « Libre ».
 */
export const BUSY_ICONS: YesNoIcons = { yes: { icon: CheckSquareIcon, tone: 'warning' }, no: 'check' };

/** States of an event (to come, ongoing, past, cancelled, postponed), with their badges. */
const EVENT_STATE_BADGES = Object.entries(EVENT_STATES).map(([id, look]) => ({ id, ...look })) as ColumnState<keyof typeof EVENT_STATES>[];

/**
 * Row of an event in the words of the task table (where the events are listed with the tasks).
 * @param {EventOccurrence} event Occurrence.
 * @returns {TaskTableRow} Row.
 */
export const eventRow = (event: EventOccurrence): Extract<TaskTableRow, { kind: 'event' }> => ({ kind: 'event', key: eventRowKey(event), event });

/**
 * Event of a row of the task table, none for a task.
 * @param {TaskTableRow} row Row.
 * @returns {EventOccurrence | null} Event.
 */
const eventOf = (row: TaskTableRow): EventOccurrence | null => (row.kind === 'event' ? row.event : null);

/**
 * Fields the events of the calendar are filtered by: the columns of the task table an event fills (the same filters as
 * there), then those of the events alone: calendar, categories, linked tasks, state, all day, « Occupé(e) », recurring.
 * Each has a text (its categories and linked tasks one under the other), read by the blocks of the events too.
 * @param {readonly DataColumn<TaskTableRow>[]} taskColumns Columns of the task table.
 * @param {TaskContext} context Task context (the tasks offered).
 * @param {readonly Calendar[]} calendars Calendars of the workspace.
 * @param {readonly CalendarCategory[]} categories Categories of the calendar.
 * @param {number} now Moment the state is read at (ms): to come, ongoing or past.
 * @returns {DataColumn<TaskTableRow>[]} Columns.
 */
export function eventFilterColumns(
  taskColumns: readonly DataColumn<TaskTableRow>[],
  context: TaskContext,
  calendars: readonly Calendar[],
  categories: readonly CalendarCategory[],
  now: number,
): DataColumn<TaskTableRow>[] {
  const shared = EVENT_TASK_COLUMNS.flatMap((id) => taskColumns.filter((column) => column.id === id));
  const categoryLabel = categoryPaths(categories);
  return [
    ...shared,
    {
      id: 'calendar',
      label: 'Calendrier',
      size: 160,
      required: true,
      text: (row) => calendars.find((calendar) => calendar.id === eventOf(row)?.calendarId)?.label ?? '',
      filter: { kind: 'choice', value: (row) => eventOf(row)?.calendarId ?? null, options: itemChoices(calendars) },
    },
    {
      id: 'categories',
      label: 'Catégories',
      size: 180,
      ...multiValues((row) => (eventOf(row)?.categoryIds ?? []).map((id) => categoryLabel.get(id) ?? '').filter(Boolean)),
      filter: { kind: 'choices', value: (row) => eventOf(row)?.categoryIds ?? [], options: withArchived(categoryOptions(categories), categories) },
    },
    {
      id: 'tasks',
      label: 'Tâches',
      size: 200,
      ...multiValues((row) =>
        (eventOf(row)?.taskIds ?? []).flatMap((id) => {
          const task = context.taskById.get(id);
          return task ? [context.taskLabel(task)] : [];
        }),
      ),
      filter: { kind: 'choices', value: (row) => eventOf(row)?.taskIds ?? [], options: context.taskOptions(context.tasks) },
    },
    stateColumn<TaskTableRow, keyof typeof EVENT_STATES>({
      id: 'state',
      required: true,
      label: 'État',
      size: 110,
      states: EVENT_STATE_BADGES,
      value: (row) => {
        const event = eventOf(row);
        return event ? eventState(event, now) : null;
      },
    }),
    booleanColumn<TaskTableRow>({ id: 'allDay', label: 'Journée entière', size: 110, groupLabels: { yes: 'Journée entière', no: 'À heures' }, value: (row) => eventOf(row)?.allDay ?? null }),
    booleanColumn<TaskTableRow>({ id: 'busy', label: 'Occupé(e)', size: 110, groupLabels: { yes: 'Occupé(e)', no: 'Libre' }, icons: BUSY_ICONS, value: (row) => eventOf(row)?.busy ?? null }),
    booleanColumn<TaskTableRow>({ id: 'recurring', label: 'Récurrent', size: 110, groupLabels: { yes: 'Récurrent', no: 'Ponctuel' }, value: (row) => Boolean(eventOf(row)?.recurrence) }),
  ];
}
