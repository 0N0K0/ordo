import { addDays, dayLoad, occurrenceKey, periodBlocks, TASK_DAYS_AHEAD, timeToMinutes, uniqueByKey, type DayBlock, type DayLoad } from '@ordo/shared';
import { useMemo } from 'react';
import { parisParts } from '../../../lib/dates';
import { useNow } from '../../../lib/use-now';
import { useRoutineOccurrences, useRoutinesData, type RoutineOccurrence } from '../../routines/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useCalendarEvents, type EventOccurrence } from '../api';
import { dayBlockItems, daysWithin } from '../lib/day-block-items';
import { useSlotRules } from './use-slot-rules';

/** Blocks of the routines and tasks for « Moi », the load of each day of a period, and the tasks with no day. */
export interface DayBlocksData {
  /** Blocks, by key (`taskBlockKey`, `routineBlockKey`). */
  blocks: Map<string, DayBlock>;
  /** Day of the block of each task placed (one in `alerts`: its last day), by task. */
  taskDays: Map<string, string>;
  /** Busy time of each day of the period and how overloaded it is (`dayLoad`), by day; none until everything is loaded. */
  loads: Map<string, DayLoad>;
  /** Tasks none of whose days up to their « Échéance » has time for them; none until everything is loaded. */
  alerts: ReadonlySet<string>;
}

/**
 * Blocks of the routines and tasks for « Moi » (`dayBlockItems`, placed day by day by `periodBlocks`, around the events
 * not archived, read up to the day after), over the days of a period from the day before (a night running past
 * midnight) and over the days a task may take, from the day before today to `TASK_DAYS_AHEAD` days after it (each task
 * once, on the first of its days with time for it, today from now on (read to the minute); those with none up to their
 * « Échéance »: `alerts`, put all the same on their last day, past their range); and the load of
 * each day of the period (`dayLoad`): the one computation of the agenda, of « Ma journée » and of the tasks, whatever
 * they show (their filters, their kinds of items). The blocks are placed as soon as the tasks are there (the routines
 * joining them once loaded); the loads and the alerts only once everything is loaded. Null without tasks.
 * @param {{ from: string, to: string } | null} period Period shown (both days included); null: none (the tasks only).
 * @returns {DayBlocksData | null} Blocks, days of the tasks, loads, alerts.
 */
export function useDayBlocks(period: { from: string; to: string } | null): DayBlocksData | null {
  const from = period?.from;
  const to = period?.to;
  // Now, read to the minute: today, a task takes its day only with time from now on.
  const clock = parisParts(new Date(useNow(true, 60_000)));
  const today = clock.date;
  const minute = timeToMinutes(clock.time);
  // From the day before: its night running past midnight.
  const range = useMemo(() => (from && to ? { from: addDays(from, -1), to } : null), [from, to]);
  const ahead = useMemo(() => ({ from: addDays(today, -1), to: addDays(today, TASK_DAYS_AHEAD) }), [today]);
  // The period read apart only when out of the days ahead.
  const own = range && (range.from < ahead.from || range.to > ahead.to) ? range : null;
  const { context } = useTaskContext();
  const { data: routinesData } = useRoutinesData();
  const occurrences = useRoutineOccurrences(own);
  const occurrencesAhead = useRoutineOccurrences(ahead);
  // Not archived (nor of an archived calendar), up to the day after: the way there of an event just after midnight.
  const eventsRange = useMemo(() => own && { from: own.from, to: addDays(own.to, 1) }, [own]);
  const eventsAheadRange = useMemo(() => ({ from: ahead.from, to: addDays(ahead.to, 1) }), [ahead]);
  const events = useCalendarEvents(eventsRange);
  const eventsAhead = useCalendarEvents(eventsAheadRange);
  const { slotsOn } = useSlotRules();

  const data = useMemo(() => {
    if (!context) return null;
    // Each occurrence once, the days ahead first (the events of the period before, kept while loading, left out).
    const busyEvents = uniqueByKey<EventOccurrence>([eventsAhead.data, events.isPlaceholderData ? undefined : events.data], (event) => event.key);
    const { entries, tasks } = dayBlockItems({
      tasks: context.tasks,
      routines: routinesData?.routines ?? [],
      occurrences: uniqueByKey<RoutineOccurrence>([occurrencesAhead.data, occurrences.data], (occurrence) => occurrenceKey(occurrence.routineId, occurrence.date)),
      priorities: context.priorities,
      slotsOn,
      today,
    });
    const placed = periodBlocks(entries, { meId: context.meId, events: busyEvents, slotsOn, now: { day: today, minute } }, tasks);
    const blocks = new Map<string, DayBlock>();
    for (const day of placed.byDay.values()) for (const [key, block] of day) blocks.set(key, block);
    // Everything loaded (not the events of the period before, kept while loading).
    const aheadReady = Boolean(routinesData && occurrencesAhead.data && eventsAhead.data && !eventsAhead.isPlaceholderData);
    const ready = aheadReady && Boolean(!own || (occurrences.data && events.data && !events.isPlaceholderData));
    const loads = new Map(
      ready && from && to
        ? daysWithin(from, to, { from, to }).map((day) => [day, dayLoad(placed.byDay.get(day)?.values() ?? [], { day, meId: context.meId, events: busyEvents, slotsOn })] as const)
        : [],
    );
    // The tasks with no day, as a key: the same set while the same tasks are alerts (what reads it is not computed again).
    const alertKey = aheadReady ? [...placed.unplaced].sort().join(' ') : '';
    return { blocks, taskDays: placed.taskDays, loads, alertKey };
  }, [own, from, to, context, routinesData, occurrences.data, occurrencesAhead.data, events.data, events.isPlaceholderData, eventsAhead.data, eventsAhead.isPlaceholderData, slotsOn, today, minute]);
  const alertKey = data?.alertKey ?? '';
  const alerts = useMemo<ReadonlySet<string>>(() => new Set(alertKey ? alertKey.split(' ') : []), [alertKey]);
  return useMemo(() => data && { blocks: data.blocks, taskDays: data.taskDays, loads: data.loads, alerts }, [data, alerts]);
}
