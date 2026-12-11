import { useSlotChoices } from '../../calendar/hooks/use-slot-sources';
import { useMemo } from 'react';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import { useTaskAlarmCounts } from '../../alarms/api';
import { useShoppingLists } from '../../shopping/api';
import { useDoableTaskIds } from '../api';
import { useRelationChoices } from '../../beneficiaries/hooks/use-beneficiaries';
import { withRelationChoices } from '../../beneficiaries/lib/relation-choices';
import { taskColumns, type TaskTableRow } from '../lib/task-columns';
import type { TaskContext } from './use-task-context';

/**
 * Columns of the tasks (their filters, sorts, groups), with what some filters need that the tasks do not hold: those
 * doable now (asked only when asked for), their alerts, their shopping, the calendar schedules, and, where events are listed,
 * the relations they can be assigned.
 * @param {TaskContext | null} context Task context.
 * @param {string} today Today, YYYY-MM-DD.
 * @param {{ doable?: boolean, eventComments?: ReadonlyMap<string, number>, events?: boolean }} [options] Whether the tasks doable now are asked (a filter on them), the comments of the events listed, and whether events are listed (the relations they can be assigned then offered by the « Assignés » filter; elsewhere they only name a value already chosen). Optional.
 * @returns {DataColumn<TaskTableRow>[]} Columns (none without context).
 */
export function useTaskColumns(
  context: TaskContext | null,
  today: string,
  { doable = true, eventComments, events = false }: { doable?: boolean; eventComments?: ReadonlyMap<string, number>; events?: boolean } = {},
): DataColumn<TaskTableRow>[] {
  const alarmCounts = useTaskAlarmCounts();
  const { data: shoppingLists } = useShoppingLists();
  const slotChoices = useSlotChoices();
  const doableIds = useDoableTaskIds(doable);
  // The relations an event can be assigned (the « Assignés » filter).
  const relations = useRelationChoices();
  return useMemo(() => {
    if (!context) return [];
    const shoppingTaskIds = new Set((shoppingLists ?? []).flatMap((list) => list.taskIds));
    const slotSchedules = slotChoices.all;
    const columns = taskColumns(context, today, { doableIds, shoppingTaskIds, alarmCounts, slotSchedules, eventComments });
    // Relations offered where events are listed; elsewhere only naming a value already chosen in a saved filter.
    return withRelationChoices(columns, relations, { offered: events });
  }, [context, today, doableIds, shoppingLists, alarmCounts, slotChoices, eventComments, events, relations]);
}
