import {
  addDays,
  dayLoad,
  minutesToTime,
  occurrenceKey,
  periodBlocks,
  timeToMinutes,
  uniqueByKey,
  type DayBlock,
  type DayLoad,
  type PeriodBlocks,
  type PeriodTask,
  type SlotsOn,
} from '@ordo/shared';
import { createContext, useContext, useDeferredValue, useEffect, useMemo } from 'react';
import { parisInstant, parisParts } from '../../../lib/dates';
import { useNow } from '../../../hooks/use-now';
import { useRoutineOccurrences, useRoutinesData, type Routine, type RoutineOccurrence } from '../../routines/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useCalendarEvents, type EventOccurrence } from '../api';
import { dayBlockRoutines, dayBlockTasks, daysWithin, lateRoutineMoments, taskDaysRange, type LateRoutineMoment } from '../lib/day-block-items';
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
  /** Moments of the routines late now, placed today (`lateRoutineMoments`, their blocks by `lateRoutineBlockKey`). */
  late: readonly LateRoutineMoment[];
  /** Today the blocks were placed for (the day of `late`). */
  today: string;
}

/** Blocks of the days placed, by day and all together. */
interface PlacedDays extends PeriodBlocks {
  /** Blocks of all the days, by key. */
  blocks: Map<string, DayBlock>;
  /** Moments of the routines late now, today. */
  late: readonly LateRoutineMoment[];
}

/** The placement of the days ahead, one for the whole app (`DayBlocksProvider`). */
export interface DaysAhead {
  /** Days read: from the day before today to the last day of the tasks looking for a day; null: no such task. */
  range: { from: string; to: string } | null;
  /** Tasks looking for a day, with their days (`dayBlockTasks`). */
  tasks: readonly PeriodTask[];
  /** Occurrences of the routines and events of the days read. */
  occurrences: readonly RoutineOccurrence[];
  events: readonly EventOccurrence[];
  /** Blocks placed (as soon as the tasks are there, the routines joining them once loaded). */
  placed: PlacedDays;
  /** Everything read is loaded: the alerts are true. */
  ready: boolean;
  /** Today, and the minute of now (the free zones of today start there; the tasks looking for their day today are tried from it). */
  today: string;
  minute: number;
}

/** Readers of the days ahead (the placement is computed only while one is shown), and the tasks with no day. */
interface DayBlocksReaders {
  /**
   * Counts a reader in while it is shown.
   * @returns {() => void} Counts it out.
   */
  read: () => () => void;
  /** Tasks none of whose days up to their « Échéance » has time for them; the same set while the same tasks are. */
  alerts: ReadonlySet<string>;
}

/** Readers of the days ahead (`DayBlocksProvider`). */
export const DayBlocksReadersContext = createContext<DayBlocksReaders | null>(null);
/** The days ahead placed, while a reader is shown (`DayBlocksProvider`). */
export const DaysAheadContext = createContext<DaysAhead | null>(null);

/** Nothing (a stable empty list). */
const NONE: never[] = [];
/** No task. */
const NONE_SET: ReadonlySet<string> = new Set();

/**
 * Whether the routines, their occurrences and the events of some days are read: each one loaded (not the events of the
 * days read before, kept while loading) or failed (it is waited for no more).
 * @param {[unknown, boolean]} routines Routines loaded, their load failed.
 * @param {[unknown, boolean]} occurrences Occurrences loaded, their load failed.
 * @param {[unknown, boolean, boolean]} events Events loaded, those of the days read before (kept while loading), their load failed.
 * @returns {boolean} All read.
 */
const loaded = (routines: [unknown, boolean], occurrences: [unknown, boolean], events: [unknown, boolean, boolean]): boolean =>
  Boolean(routines[0] || routines[1]) && Boolean(occurrences[0] || occurrences[1]) && Boolean((events[0] && !events[1]) || events[2]);

/** What the blocks of some days are placed from. */
interface PlaceSources {
  tasks: readonly PeriodTask[];
  routines: readonly Routine[];
  occurrences: readonly RoutineOccurrence[];
  events: readonly EventOccurrence[];
  priorities: readonly { id: string }[];
  slotsOn: SlotsOn;
  meId: string | null;
  today: string;
  /** Minute of now: the free zones of today start there, and the tasks looking for their day today are tried from it. */
  minute: number;
}

/**
 * Blocks of the routines and tasks for « Moi » placed day by day (`periodBlocks`, around the events), today from now on,
 * with the moments of the routines late now placed today (`lateRoutineMoments`).
 * @param {PlaceSources} sources Tasks, routines, occurrences, events, priorities, slots, « Moi », now.
 * @returns {PlacedDays} Blocks by day and all together, days of the tasks, tasks with no day.
 */
function placeDays({ tasks, routines, occurrences, events, priorities, slotsOn, meId, today, minute }: PlaceSources): PlacedDays {
  const late = lateRoutineMoments({ routines, today, now: parisInstant(today, minutesToTime(minute)), slotsOn });
  const entries = dayBlockRoutines({ routines, occurrences, priorities, late, today });
  const placed = periodBlocks(entries, { meId, events, slotsOn, now: { day: today, minute } }, tasks);
  const blocks = new Map<string, DayBlock>();
  for (const day of placed.byDay.values()) for (const [key, block] of day) blocks.set(key, block);
  return { ...placed, blocks, late };
}

/**
 * The days ahead placed, the one computation of the app (`DayBlocksProvider`, while a reader is shown): the tasks
 * looking for a day (`dayBlockTasks`: with a « Durée » or a range), each placed once on the first of its days with time
 * for it, today from now on; the routines and events (not archived, nor of an archived calendar, up to the day after:
 * the way there of an event just after midnight) read from the day before today to the last day of these tasks only
 * (none without such a task). Computed after the screen is drawn (`useDeferredValue`: a click or a keystroke never
 * waits for it), again only when what it is placed from changes, or each minute (the free zones of today start now).
 * Null without tasks.
 * @returns {DaysAhead | null} Days ahead.
 */
export function useDaysAheadSource(): DaysAhead | null {
  const { date, time } = parisParts(new Date(useNow(true, 60_000)));
  const { context } = useTaskContext();
  const { data: routinesData, isError: routinesFailed } = useRoutinesData();
  const { slotsOn } = useSlotRules();
  // The tasks and what they are read with, not the whole context of the tasks (it changes with their labels too); after
  // the screen is drawn.
  const allTasks = useDeferredValue(context?.tasks);
  const priorities = useDeferredValue(context?.priorities);
  const meId = useDeferredValue(context?.meId ?? null);
  const slots = useDeferredValue(slotsOn);
  const today = useDeferredValue(date);
  const tasks = useMemo(() => (allTasks && priorities ? dayBlockTasks({ tasks: allTasks, priorities, meId, slotsOn: slots, today }) : null), [allTasks, priorities, meId, slots, today]);
  const range = useMemo(() => (tasks ? taskDaysRange(tasks, today) : null), [tasks, today]);
  const from = range?.from;
  const to = range?.to;
  // Those done within the days too: a moment done shows on the day it was done.
  const occurrences = useRoutineOccurrences(useMemo(() => (from && to ? { from, to, doneInPeriod: true } : null), [from, to]));
  const events = useCalendarEvents(useMemo(() => (from && to ? { from, to: addDays(to, 1) } : null), [from, to]));
  // The free zones of today start now.
  const minute = timeToMinutes(time);
  const sources = useMemo(
    () =>
      tasks && priorities
        ? {
            tasks,
            routines: routinesData?.routines ?? NONE,
            occurrences: occurrences.data ?? NONE,
            // The events of the days read before, kept while loading, left out.
            events: (!events.isPlaceholderData && events.data) || NONE,
            priorities,
            slotsOn: slots,
            meId,
            today,
            minute,
            range,
            // Everything loaded; a load that failed waits no more (the last placement loaded is not kept for ever).
            ready: !range || loaded([routinesData, routinesFailed], [occurrences.data, occurrences.isError], [events.data, events.isPlaceholderData, events.isError]),
          }
        : null,
    [tasks, priorities, slots, meId, today, routinesData, routinesFailed, occurrences.data, occurrences.isError, events.data, events.isPlaceholderData, events.isError, minute, range],
  );
  const deferred = useDeferredValue(sources);
  return useMemo(
    () =>
      deferred && {
        range: deferred.range,
        tasks: deferred.tasks,
        occurrences: deferred.occurrences,
        events: deferred.events,
        placed: placeDays(deferred),
        ready: deferred.ready,
        today: deferred.today,
        minute: deferred.minute,
      },
    [deferred],
  );
}

/**
 * Counts the component in as a reader of the days ahead while it is shown (they are placed only while one is).
 * @returns {DayBlocksReaders | null} Readers; null out of `DayBlocksProvider`.
 */
function useDaysAheadReader(): DayBlocksReaders | null {
  const readers = useContext(DayBlocksReadersContext);
  const read = readers?.read;
  useEffect(() => read?.(), [read]);
  return readers;
}

/**
 * Tasks none of whose days up to their « Échéance » has time for them (the days ahead, `DayBlocksProvider`): their
 * alert « Planning à réorganiser ». The same set while the same tasks are; none until everything is loaded.
 * @returns {ReadonlySet<string>} Tasks.
 */
export function useTaskDayAlerts(): ReadonlySet<string> {
  return useDaysAheadReader()?.alerts ?? NONE_SET;
}

/**
 * Blocks of the routines and tasks for « Moi » over the days of a period, and the load of each of its days (`dayLoad`):
 * the days ahead of the app (`useDaysAheadSource`, one computation shared by every screen) when the period, from its day
 * before (a night running past midnight), is within them; else the days ahead and the period read apart, placed
 * together (after the screen is drawn too). The alerts are always those of the days ahead. The loads only once
 * everything is loaded. Null until the days ahead are placed.
 * @param {{ from: string, to: string } | null} period Period shown (both days included); null: none (the days ahead only, no load).
 * @returns {DayBlocksData | null} Blocks, days of the tasks, loads, alerts.
 */
export function useDayBlocks(period: { from: string; to: string } | null): DayBlocksData | null {
  const readers = useDaysAheadReader();
  const ahead = useContext(DaysAheadContext);
  const from = period?.from;
  const to = period?.to;
  const range = useMemo(() => (from && to ? { from: addDays(from, -1), to } : null), [from, to]);
  // The period read apart only when out of the days ahead.
  const own = ahead && range && (!ahead.range || range.from < ahead.range.from || range.to > ahead.range.to) ? range : null;
  const { data: routinesData, isError: routinesFailed } = useRoutinesData();
  // Those done within the period too: a moment done shows on the day it was done.
  const occurrences = useRoutineOccurrences(useMemo(() => own && { ...own, doneInPeriod: true }, [own]));
  // Not archived (nor of an archived calendar), up to the day after: the way there of an event just after midnight.
  const events = useCalendarEvents(useMemo(() => own && { from: own.from, to: addDays(own.to, 1) }, [own]));
  const { slotsOn } = useSlotRules();
  const { context } = useTaskContext();
  const priorities = context?.priorities;
  const meId = context?.meId ?? null;
  const ownSources = useMemo(
    () =>
      own &&
      ahead &&
      priorities && {
        tasks: ahead.tasks,
        routines: routinesData?.routines ?? NONE,
        // Each occurrence once, the days ahead first (the events of the period before, kept while loading, left out).
        occurrences: uniqueByKey<RoutineOccurrence>([ahead.occurrences, occurrences.data], (occurrence) => occurrenceKey(occurrence.routineId, occurrence.date)),
        events: uniqueByKey<EventOccurrence>([ahead.events, events.isPlaceholderData ? undefined : events.data], (event) => event.key),
        priorities,
        slotsOn,
        meId,
        today: ahead.today,
        minute: ahead.minute,
        own,
        // Everything loaded (not the events of the period before, kept while loading; a load that failed waits no more).
        ready: loaded([routinesData, routinesFailed], [occurrences.data, occurrences.isError], [events.data, events.isPlaceholderData, events.isError]),
      },
    [own, ahead, priorities, meId, routinesData, routinesFailed, occurrences.data, occurrences.isError, events.data, events.isPlaceholderData, events.isError, slotsOn],
  );
  const deferredOwn = useDeferredValue(ownSources);
  const ownPlaced = useMemo(() => deferredOwn && placeDays(deferredOwn), [deferredOwn]);
  const alerts = readers?.alerts ?? NONE_SET;
  return useMemo(() => {
    if (!ahead) return null;
    // The period placed apart once its placement is there; until then, the days ahead (nothing vanishes meanwhile).
    const apart = own !== null && deferredOwn?.own === own && ownPlaced ? ownPlaced : null;
    const placed = apart ?? ahead.placed;
    const ready = ahead.ready && (!own || Boolean(apart && deferredOwn?.ready));
    const busyEvents = apart ? deferredOwn!.events : ahead.events;
    const loads = new Map(
      ready && from && to
        ? daysWithin(from, to, { from, to }).map((day) => [day, dayLoad(placed.byDay.get(day)?.values() ?? [], { day, meId, events: busyEvents, slotsOn })] as const)
        : [],
    );
    return { blocks: placed.blocks, taskDays: placed.taskDays, loads, alerts, late: placed.late, today: ahead.today };
  }, [own, ownPlaced, deferredOwn, ahead, from, to, meId, slotsOn, alerts]);
}
