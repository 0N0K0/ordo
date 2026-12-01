import { addDays, dayLoad, periodBlocks, type DayBlock, type DayLoad } from '@ordo/shared';
import { useMemo } from 'react';
import { parisToday } from '../../../lib/dates';
import { useRoutineOccurrences, useRoutinesData } from '../../routines/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useCalendarEvents } from '../api';
import { dayBlockItems, daysWithin } from '../lib/day-block-items';
import { useSlotRules } from './use-slot-rules';

/** Blocks of the routines and tasks of a period for « Moi », and the load of each of its days. */
export interface DayBlocksData {
  /** Blocks, by key (`taskBlockKey`, `routineBlockKey`). */
  blocks: Map<string, DayBlock>;
  /** Busy time of each day and how overloaded it is (`dayLoad`), by day; none until everything is loaded. */
  loads: Map<string, DayLoad>;
}

/**
 * Blocks of the routines and tasks of a period for « Moi » (`dayBlockItems`, placed day by day by `periodBlocks` from
 * the day before, so that a night of the day before running past midnight is skipped, around the events not archived, read up to the day after)
 * and the load of each of its days (`dayLoad`): the one computation of the agenda and of « Ma journée », whatever they
 * show (their filters, their kinds of items). The blocks are placed as soon as the tasks are there (the routines
 * joining them once loaded); the loads only once everything of the period is loaded. Null without period or tasks.
 * @param {{ from: string, to: string } | null} period Period (both days included); null: none.
 * @returns {DayBlocksData | null} Blocks and loads.
 */
export function useDayBlocks(period: { from: string; to: string } | null): DayBlocksData | null {
  const from = period?.from;
  const to = period?.to;
  // From the day before: its night running past midnight.
  const range = useMemo(() => (from && to ? { from: addDays(from, -1), to } : null), [from, to]);
  const { context } = useTaskContext();
  const { data: routinesData } = useRoutinesData();
  const occurrences = useRoutineOccurrences(range);
  // Not archived (nor of an archived calendar), up to the day after: the way there of an event just after midnight.
  const eventsRange = useMemo(() => range && { from: range.from, to: addDays(range.to, 1) }, [range]);
  const events = useCalendarEvents(eventsRange);
  const { slotsOn } = useSlotRules();
  const today = parisToday();

  return useMemo(() => {
    if (!range || !from || !to || !context) return null;
    const busyEvents = events.data ?? [];
    const items = dayBlockItems(
      { tasks: context.tasks, routines: routinesData?.routines ?? [], occurrences: occurrences.data ?? [], priorities: context.priorities, slotsOn, today },
      range,
    );
    const byDay = periodBlocks(items, { meId: context.meId, events: busyEvents, slotsOn });
    const blocks = new Map<string, DayBlock>();
    for (const placed of byDay.values()) for (const [key, block] of placed) blocks.set(key, block);
    // Everything of the period loaded (not the events of the period before, kept while loading).
    const ready = Boolean(routinesData && occurrences.data && events.data && !events.isPlaceholderData);
    const loads = new Map(
      ready ? daysWithin(from, to, { from, to }).map((day) => [day, dayLoad(byDay.get(day)?.values() ?? [], { day, meId: context.meId, events: busyEvents, slotsOn })] as const) : [],
    );
    return { blocks, loads };
  }, [range, from, to, context, routinesData, occurrences.data, events.data, events.isPlaceholderData, slotsOn, today]);
}
