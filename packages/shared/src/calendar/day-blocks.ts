import { groupBy } from '../core/collections';
import { addDays, daysBetween, dayIn, PARIS_ZONE, timeIn } from '../dates/days';
import { minutesToTime, timeToMinutes } from '../dates/times';
import { DAY_MINUTES } from '../dates/time-slot';
import { ROUTINE_DEFAULT_MINUTES } from '../routines/routines';
import { keepsBusy, type BusyEvent } from './event-busy';
import { conditionConstrains, itemWindowsOn, readSlotCondition, type SlotsOn, type TimeWindow } from './slot-conditions';
import { readTaskHours } from '../tasks/task-hours';

/** Interval of a day, in minutes from its midnight (its end may pass midnight: a night up to 06:00 the day after ends at 1800). */
export interface DayInterval {
  start: number;
  end: number;
}

/** Shortest block of an item without « Durée » sharing the free time of its range, in minutes. */
export const MIN_BLOCK_MINUTES = 5;

/** What a block is: a routine, or a task. */
export type DayBlockKind = 'routine' | 'task';

/** A routine (a moment of one of its occurrences) or a task to place on a day, as a block. */
export interface DayBlockItem {
  /** Unique key in the day. */
  key: string;
  kind: DayBlockKind;
  /** Routine or task it is (what the dependencies name; an event about it does not keep it busy). */
  itemId: string;
  /** Who does it; none: « Moi ». */
  assigneeIds: readonly string[];
  /** « Durée »: minutes doing it takes; null: none (it shares the free time of its range). */
  duration: number | null;
  /**
   * Its range that day, in order: the window of a moment of a routine, the windows of a task its « Horaires » and its
   * condition on calendar schedules allow (`taskRange`); null: none (a task anywhere free that day); empty: not that day.
   */
  windows: readonly DayInterval[] | null;
  /** Rank of its priority in the list of the priorities (common to routines and tasks); null: none (after the others). */
  priority: number | null;
  /** Rank in the manual order of its kind. */
  position: number;
  /** Items done before it (their `itemId`: the routines it requires, the tasks blocking it). */
  after: readonly string[];
  /** Minutes to go there and to come back. Optional. Default = 0. */
  travelBefore?: number;
  travelAfter?: number;
  /** Its travel stays within its range (a range from calendar schedules: it leaves at its start). Optional. Default = false. */
  travelWithin?: boolean;
  /** Earliest start of its block, in minutes from midnight (now, for a task whose day is chosen today). Optional. Default = 0. */
  from?: number;
  /** Start of its block placed by hand (`at` of its exception, in minutes from midnight); none: chained. Optional. */
  at?: number | null;
}

/** Block placed on a day, in minutes from its midnight. */
export interface DayBlock {
  start: number;
  end: number;
  /** Start of the way there (its start without any). */
  leave: number;
  /** End of the way back (its end without any). */
  back: number;
  /** Range it was placed in; null: the free time of a task without range. */
  range: DayInterval | null;
  /** It goes past the end of its range (placed after the others all the same). */
  overflow: boolean;
  /** Minutes of the block during the events « Occupé(e) » about its item (done during them: counted once). */
  withinEvents: number;
}

/** Event occurrence around the blocks of a day: being busy, and its travel (a timed event). */
export interface DayEvent extends BusyEvent {
  /** Minutes to go there and to come back. Optional. Default = 0. */
  travelBefore?: number;
  travelAfter?: number;
}

/** What the blocks of a day are placed around. */
export interface DayBlocksContext {
  /** Day (YYYY-MM-DD, Paris). */
  day: string;
  /** « Moi »: the blocks are those of the items assigned to me or to nobody. */
  meId: string | null;
  /** Event occurrences around the day: those « Occupé(e) » keeping me busy are skipped, with their travel (`keepsBusy`, `eventSpan`). */
  events: readonly DayEvent[];
  /** Slots of the schedules on a day: a task without range never goes on a slot « Indisponible ». */
  slotsOn: SlotsOn;
  /** Blocks of the day before running past its midnight (a night), from this day's midnight: skipped too. Optional. Default = none. */
  carried?: readonly DayInterval[];
}

/** Tries to skip what is in the way, at most (a safety limit). */
const MAX_TRIES = 500;

/**
 * Interval of a window of a day, in minutes (no start: midnight; no end: the midnight after).
 * @param {TimeWindow} window Window.
 * @returns {DayInterval} Interval.
 */
export const windowMinutes = (window: TimeWindow): DayInterval => ({ start: window.fromTime ? timeToMinutes(window.fromTime) : 0, end: window.dueTime ? timeToMinutes(window.dueTime) : DAY_MINUTES });

/** A day of the window of a moment of a routine: its first day, then each day after it its window runs to. */
export interface MomentPart {
  /** Days after its first day (0: its first day). */
  part: number;
  /** Its window that day (HH:MM, null: none on that side). */
  window: TimeWindow;
  /** Its window that day goes on to midnight (a window over several days). */
  whole: boolean;
}

/**
 * Hours a window of a moment of a routine shows on a day, in minutes: from its start to its end (to midnight when it
 * goes on the day after); with one bound only, 30 minutes from it or up to it (`ROUTINE_DEFAULT_MINUTES`); null: no
 * hours (the whole day).
 * @param {TimeWindow} window Window that day.
 * @param {boolean} whole It goes on to midnight.
 * @returns {DayInterval | null} Interval.
 */
export function partInterval(window: TimeWindow, whole: boolean): DayInterval | null {
  if (window.fromTime === null && window.dueTime === null) return null;
  if (window.fromTime === null) {
    const end = timeToMinutes(window.dueTime!);
    return { start: Math.max(0, end - ROUTINE_DEFAULT_MINUTES), end };
  }
  const start = timeToMinutes(window.fromTime);
  return { start, end: window.dueTime ? timeToMinutes(window.dueTime) : whole ? DAY_MINUTES : start + ROUTINE_DEFAULT_MINUTES };
}

/**
 * Range of a moment of a routine from its first day, in minutes from its midnight: from the start of its window on its
 * first day to its end, on a later day too (a night « 22:00–06:00 »: 1320 to 1800); null: no hours.
 * @param {readonly MomentPart[]} parts Its days, the first one first.
 * @returns {DayInterval | null} Range.
 */
export function momentRange(parts: readonly MomentPart[]): DayInterval | null {
  const first = parts[0] && partInterval(parts[0].window, parts[0].whole);
  if (!first) return null;
  const last = parts[parts.length - 1];
  if (last === parts[0]) return first;
  return { start: first.start, end: last.part * DAY_MINUTES + (last.window.dueTime ? timeToMinutes(last.window.dueTime) : DAY_MINUTES) };
}

/**
 * Minute of the block of a moment placed by hand (`at`, HH:MM) in its range, from the midnight of its first day: a time
 * before the start of its range falls on the day after (a night « 22:00–06:00 », placed at 01:00: 1500).
 * @param {string} at Start (HH:MM).
 * @param {DayInterval | null} range Its range.
 * @returns {number} Minutes.
 */
export function placedMinute(at: string, range: DayInterval | null): number {
  const minutes = timeToMinutes(at);
  return range && minutes < range.start && range.end > DAY_MINUTES ? minutes + DAY_MINUTES : minutes;
}

/**
 * Range of a task on a day: the windows its « Horaires » and its condition on calendar schedules allow that day, out of
 * the slots « Indisponible » (`itemWindowsOn`); null when it has neither (anywhere free); empty: none that day.
 * @param {{ slotCondition?: unknown, hours?: unknown }} task Task (its condition and its « Horaires », JSON).
 * @param {SlotsOn} slotsOn Slots of the schedules on a day.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {DayInterval[] | null} Windows, in order.
 */
export function taskRange(task: { slotCondition?: unknown; hours?: unknown }, slotsOn: SlotsOn, day: string): DayInterval[] | null {
  const condition = readSlotCondition(task.slotCondition);
  const hours = readTaskHours(task.hours);
  if (!conditionConstrains(condition) && !hours.cases.length) return null;
  return (itemWindowsOn(condition, slotsOn, day, hours) ?? [{ fromTime: null, dueTime: null }]).map(windowMinutes);
}

/**
 * Minutes from the midnight of a day to an instant, in Paris (a day after: from 1440 on).
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} instant Instant.
 * @returns {number} Minutes.
 */
const minutesFrom = (day: string, instant: Date): number => daysBetween(day, dayIn(instant, PARIS_ZONE)) * DAY_MINUTES + timeToMinutes(timeIn(instant, PARIS_ZONE));

/**
 * Interval of an event occurrence from the midnight of a day, in minutes (an all-day one from the midnight of its first
 * day to the one after its last day; before that day: negative, after it: past 1440).
 * @param {BusyEvent} event Event occurrence.
 * @param {string} day Day (YYYY-MM-DD, Paris).
 * @returns {DayInterval} Interval.
 */
export const eventInterval = (event: BusyEvent, day: string): DayInterval =>
  event.allDay
    ? { start: daysBetween(day, event.startDate) * DAY_MINUTES, end: (daysBetween(day, event.endDate) + 1) * DAY_MINUTES }
    : { start: minutesFrom(day, new Date(event.start)), end: minutesFrom(day, new Date(event.end)) };

/**
 * Interval of an event within a day with its travel around it (a timed one; an all-day one has none).
 * @param {DayEvent} event Event occurrence.
 * @param {string} day Day (YYYY-MM-DD, Paris).
 * @returns {DayInterval} Interval.
 */
export const eventSpan = (event: DayEvent, day: string): DayInterval => {
  const { start, end } = eventInterval(event, day);
  return event.allDay ? { start, end } : { start: start - (event.travelBefore ?? 0), end: end + (event.travelAfter ?? 0) };
};

/**
 * Minutes of an interval within others (merged: each minute once).
 * @param {DayInterval} interval Interval.
 * @param {readonly DayInterval[]} others Intervals.
 * @returns {number} Minutes.
 */
const minutesWithin = (interval: DayInterval, others: readonly DayInterval[]): number => {
  let minutes = 0;
  let at = interval.start;
  for (const other of [...others].sort((a, b) => a.start - b.start)) {
    const from = Math.max(at, other.start);
    const to = Math.min(interval.end, other.end);
    if (to > from) minutes += to - from;
    at = Math.max(at, to);
  }
  return minutes;
};

/**
 * Windows of a day out of its slots « Indisponible », in minutes (the whole day without any).
 * @param {SlotsOn} slotsOn Slots of the schedules on a day.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {DayInterval[]} Windows, in order.
 */
export const freeWindows = (slotsOn: SlotsOn, day: string): DayInterval[] => (itemWindowsOn(null, slotsOn, day) ?? [{ fromTime: null, dueTime: null }]).map(windowMinutes);

/**
 * Place of a block in the day as a date and a time (minutes past midnight on the days after).
 * @param {string} day Day (YYYY-MM-DD).
 * @param {number} minutes Minutes from its midnight.
 * @returns {{ date: string, time: string }} Day and time (HH:MM).
 */
export function dayMinute(day: string, minutes: number): { date: string; time: string } {
  const days = Math.floor(minutes / DAY_MINUTES);
  return { date: addDays(day, days), time: minutesToTime(minutes - days * DAY_MINUTES) };
}

/**
 * Whether a block is mine: assigned to « Moi », or to nobody.
 * @param {DayBlockItem} item Item.
 * @param {string | null} meId « Moi ».
 * @returns {boolean} Mine.
 */
const isMine = (item: DayBlockItem, meId: string | null): boolean => item.assigneeIds.length === 0 || (meId !== null && item.assigneeIds.includes(meId));

/**
 * Items in the order they are chained: those another one waits for first (a loop is broken in the order), then those
 * with a « Durée » and a range, those without « Durée » (sharing what their range has left), those without range; then
 * the rank of their priority (none last), the routines before the tasks, the manual order.
 * @param {readonly DayBlockItem[]} items Items.
 * @returns {DayBlockItem[]} Items, in order.
 */
function chainOrder(items: readonly DayBlockItem[]): DayBlockItem[] {
  /**
   * Group of an item in the order: with a range and a « Durée », without « Durée », without range.
   * @param {DayBlockItem} item Item.
   * @returns {number} Group.
   */
  const group = (item: DayBlockItem) => (item.windows === null ? 2 : item.duration ? 0 : 1);
  const pending = [...items].sort(
    (a, b) =>
      group(a) - group(b) ||
      (a.priority ?? Number.MAX_SAFE_INTEGER) - (b.priority ?? Number.MAX_SAFE_INTEGER) ||
      Number(a.kind === 'task') - Number(b.kind === 'task') ||
      a.position - b.position,
  );
  const result: DayBlockItem[] = [];
  while (pending.length) {
    const index = Math.max(
      0,
      pending.findIndex((item) => !item.after.some((id) => pending.some((other) => other !== item && other.itemId === id))),
    );
    result.push(...pending.splice(index, 1));
  }
  return result;
}

/**
 * Blocks of a day for « Moi » (the routines and tasks assigned to me or to nobody): each as long as its « Durée », one
 * after the other in its range, skipping the events « Occupé(e) » keeping me busy (`keepsBusy`; the others do not
 * count) and the blocks placed by hand, the travel of a routine around it. Those placed by hand first, at their start;
 * then in order (`chainOrder`): those another one waits for first, each after the end of those it waits for (their way
 * back included); those with a « Durée » at the earliest point of their range they fit in; those without « Durée »
 * share equally what their range (the first of its windows with 5 free minutes, else its first one) has left, 5 minutes each at least; a task without range at the
 * earliest free point of the day out of the slots « Indisponible ». A block that does not fit in its range goes after
 * what is in it, past its end (`overflow`); a task without range that fits nowhere has no block. Items without
 * « Durée » nor range, those of others, and those with no window that day have none.
 * @param {readonly DayBlockItem[]} items Routines and tasks of the day.
 * @param {DayBlocksContext} context Day, « Moi », events, slots.
 * @returns {Map<string, DayBlock>} Blocks, by key.
 */
export function dayBlocks(items: readonly DayBlockItem[], { day, meId, events, slotsOn, carried = [] }: DayBlocksContext): Map<string, DayBlock> {
  const blocks = new Map<string, DayBlock>();
  const placedById = new Map<string, DayBlock>();
  const taken: DayInterval[] = [...carried];
  const counted = items.filter((item) => isMine(item, meId) && (item.duration || item.windows) && item.windows?.length !== 0);
  // Out of the slots « Indisponible »: where a task without range may go.
  const free = freeWindows(slotsOn, day);
  /**
   * The item as an event keeps it busy or not (one about it does not).
   * @param {DayBlockItem} item Item.
   * @returns {import('./event-busy').BusyItem} Item.
   */
  const busyItem = (item: DayBlockItem) => ({ assigneeIds: [], ...(item.kind === 'task' ? { taskId: item.itemId } : { routineId: item.itemId }) });
  /**
   * Events keeping me busy while doing an item (one about it does not), as intervals of the day with their travel.
   * @param {DayBlockItem} item Item.
   * @returns {DayInterval[]} Intervals.
   */
  const busyFor = (item: DayBlockItem): DayInterval[] => events.filter((event) => keepsBusy(event, busyItem(item), meId, day)).map((event) => eventSpan(event, day));
  /**
   * Events « Occupé(e) » about an item (it is done during them), as intervals of the day.
   * @param {DayBlockItem} item Item.
   * @returns {DayInterval[]} Intervals.
   */
  const aboutIt = (item: DayBlockItem): DayInterval[] =>
    events.filter((event) => keepsBusy(event, { assigneeIds: [] }, meId, day) && !keepsBusy(event, busyItem(item), meId, day)).map((event) => eventInterval(event, day));
  /**
   * Places a block: busy from its way there to its way back.
   * @param {DayBlockItem} item Item.
   * @param {number} start Its start.
   * @param {number} length Its minutes.
   * @param {DayInterval | null} range Its range.
   * @param {boolean} [past] It goes past the free time of the day (a task without range fitting nowhere). Optional. Default = false.
   * @returns {void}
   */
  const put = (item: DayBlockItem, start: number, length: number, range: DayInterval | null, past = false) => {
    const block: DayBlock = {
      start,
      end: start + length,
      leave: start - (item.travelBefore ?? 0),
      back: start + length + (item.travelAfter ?? 0),
      range,
      overflow: past || (range !== null && (start < range.start || start + length + (item.travelWithin ? (item.travelAfter ?? 0) : 0) > range.end)),
      withinEvents: minutesWithin({ start, end: start + length }, aboutIt(item)),
    };
    taken.push({ start: block.leave, end: block.back });
    blocks.set(item.key, block);
    placedById.set(item.itemId, block);
  };
  /**
   * First interval in the way of a block (with its travel) at a start.
   * @param {DayBlockItem} item Item.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @param {number} start Start.
   * @param {number} length Minutes.
   * @returns {DayInterval | undefined} Interval.
   */
  const clash = (item: DayBlockItem, busy: DayInterval[], start: number, length: number) => {
    const from = start - (item.travelBefore ?? 0);
    const to = start + length + (item.travelAfter ?? 0);
    return [...busy, ...taken].find((interval) => interval.start < to && from < interval.end);
  };
  /**
   * Earliest start of a block in a window from a time on, past what is in the way; with `bound`, only within the window.
   * @param {DayBlockItem} item Item.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @param {DayInterval} window Window.
   * @param {number} length Minutes.
   * @param {number} notBefore Earliest start (those it waits for done).
   * @param {boolean} bound Within the window.
   * @returns {number | null} Start, null: none within the window.
   */
  const earliest = (item: DayBlockItem, busy: DayInterval[], window: DayInterval, length: number, notBefore: number, bound: boolean): number | null => {
    const within = item.travelWithin ? 1 : 0;
    const last = window.end - within * (item.travelAfter ?? 0);
    let start = Math.max(window.start + within * (item.travelBefore ?? 0), notBefore);
    for (let tries = 0; tries < MAX_TRIES; tries += 1) {
      if (bound && start + length > last) return null;
      const other = clash(item, busy, start, length);
      if (!other) return start;
      start = other.end + (item.travelBefore ?? 0);
    }
    return null;
  };
  /**
   * Free minutes of a window, out of what is in the way.
   * @param {DayInterval} window Window.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @returns {number} Minutes.
   */
  const freeMinutes = (window: DayInterval, busy: DayInterval[]): number => {
    let minutes = 0;
    let at = window.start;
    for (const interval of [...busy, ...taken].filter((item) => item.end > window.start && item.start < window.end).sort((a, b) => a.start - b.start)) {
      minutes += Math.max(0, interval.start - at);
      at = Math.max(at, interval.end);
    }
    return minutes + Math.max(0, window.end - at);
  };

  // Placed by hand: at their start; those without « Durée » up to what comes next in their range.
  const fixed = counted.filter((item) => item.at != null);
  for (const item of fixed.filter((entry) => entry.duration)) put(item, item.at!, item.duration!, item.windows?.[0] ?? null);
  for (const item of fixed.filter((entry) => !entry.duration)) {
    const start = item.at!;
    const range = item.windows?.find((window) => window.start <= start && start < window.end) ?? item.windows?.[0] ?? null;
    const next = [...busyFor(item), ...taken].filter((interval) => interval.start > start).map((interval) => interval.start);
    put(item, start, Math.max(MIN_BLOCK_MINUTES, Math.min(range?.end ?? DAY_MINUTES, ...next) - start), range);
  }

  // Share of the free time of a range among those without « Durée » in it, once those with one are placed.
  const shares = new Map<string, number>();
  /**
   * Key of a range (those without « Durée » in it share it).
   * @param {DayInterval} window Range.
   * @returns {string} Key.
   */
  const rangeKey = (window: DayInterval) => `${window.start}-${window.end}`;
  /**
   * Longest free part of a window, out of what is in the way.
   * @param {DayInterval} window Window.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @param {number} notBefore Earliest start.
   * @returns {number} Minutes.
   */
  const longestFree = (window: DayInterval, busy: DayInterval[], notBefore: number): number => {
    let longest = 0;
    let at = Math.max(window.start, notBefore);
    for (const interval of [...busy, ...taken].filter((other) => other.end > at && other.start < window.end).sort((a, b) => a.start - b.start)) {
      longest = Math.max(longest, interval.start - at);
      at = Math.max(at, interval.end);
    }
    return Math.max(longest, window.end - at);
  };
  /**
   * Range of an item without « Durée »: the first of its windows with 5 free minutes at least (a full morning leaves
   * its afternoon), else its first one.
   * @param {DayBlockItem} item Item (with windows).
   * @returns {DayInterval} Range.
   */
  const rangeOf = (item: DayBlockItem): DayInterval => {
    const busy = busyFor(item);
    return item.windows!.find((window) => freeMinutes(window, busy) >= MIN_BLOCK_MINUTES) ?? item.windows![0];
  };
  // Range chosen for each item sharing it, kept once its share is set.
  const chosen = new Map<string, DayInterval>();
  const order = chainOrder(counted.filter((item) => item.at == null));
  for (const item of order) {
    const busy = busyFor(item);
    const notBefore = Math.max(item.from ?? 0, ...item.after.map((id) => (placedById.get(id)?.back ?? 0) + (item.travelBefore ?? 0)));
    if (item.windows === null) {
      // Anywhere free that day, out of the slots « Indisponible »; nowhere: a task at the first free moment, after
      // everything if need be, past the free time (`overflow`), a routine no block.
      let placedFree = false;
      for (const window of free) {
        const start = earliest(item, busy, window, item.duration!, notBefore, true);
        if (start === null) continue;
        put(item, start, item.duration!, null);
        placedFree = true;
        break;
      }
      if (!placedFree && item.kind === 'task') {
        const from = Math.max(free[0]?.start ?? 0, notBefore);
        put(item, earliest(item, busy, { start: from, end: DAY_MINUTES }, item.duration!, notBefore, false) ?? from, item.duration!, null, true);
      }
      continue;
    }
    let windows = item.windows;
    let length = item.duration;
    if (!length) {
      // Its range: its first window with free time left, shared with those without « Durée » in it.
      const range = chosen.get(item.key) ?? rangeOf(item);
      const key = rangeKey(range);
      if (!shares.has(key)) {
        const sharing = order.filter((other) => !other.duration && other.windows?.length && !blocks.has(other.key) && rangeKey(chosen.get(other.key) ?? rangeOf(other)) === key);
        for (const other of sharing) chosen.set(other.key, range);
        shares.set(key, Math.max(MIN_BLOCK_MINUTES, Math.floor(freeMinutes(range, busy) / Math.max(1, sharing.length))));
      }
      windows = [range];
      length = shares.get(key)!;
    }
    // Free time cut by what is in the way: a share that fits in no free part takes the longest one.
    // (its travel within its range left out of it).
    const travel = item.travelWithin ? (item.travelBefore ?? 0) + (item.travelAfter ?? 0) : 0;
    if (!item.duration) length = Math.min(length, Math.max(MIN_BLOCK_MINUTES, longestFree(windows[0], busy, notBefore) - travel));
    const fits = windows.map((window) => ({ window, start: earliest(item, busy, window, length, notBefore, true) })).find((place) => place.start !== null);
    if (fits) {
      put(item, fits.start!, length, fits.window);
      continue;
    }
    // Not within its range: after what is in it, past its end.
    const range = windows[0];
    put(item, earliest(item, busy, range, length, notBefore, false) ?? Math.max(range.start, notBefore), length, range);
  }
  return blocks;
}

/** A task to place once in a period: on the first of its days with time for it. */
export interface PeriodTask {
  /** The task as an item (its key, `itemId`: the task); its windows are those of each of its days. */
  item: DayBlockItem;
  /** Days it may go to, in order, each with its range that day (`taskRange`). */
  days: readonly { day: string; windows: readonly DayInterval[] | null }[];
  /** Its last day is its « Échéance »: none of its days with time for it is an alert. */
  due: boolean;
}

/** Blocks of the days of a period, the day of each task placed, and the tasks with no day having time for them. */
export interface PeriodBlocks {
  /** Blocks of each day with items, by key. */
  byDay: Map<string, Map<string, DayBlock>>;
  /** Day of the block of each task placed, by task (`itemId`; one with no day having time for it: its last day). */
  taskDays: Map<string, string>;
  /** Tasks of « Moi » none of whose days up to their « Échéance » has time for them (`itemId`). */
  unplaced: Set<string>;
}

/** What the blocks of a period are placed around: « Moi », events, slots, and now. */
export interface PeriodContext extends Omit<DayBlocksContext, 'day' | 'carried'> {
  /** Now: its day (YYYY-MM-DD, Paris) and minute from its midnight; a task tried that day only from it on. Optional. Default = none. */
  now?: { day: string; minute: number };
}

/**
 * Blocks of the days of a period, day by day in order (`dayBlocks`): a block of a day running past its midnight (a
 * night) is skipped by the blocks of the day after (`carried`). Each task of « Moi » (`tasks`) gets one block only, on
 * the first of its days where it has time: there, in the order of the chaining (`chainOrder`), it keeps a block of
 * `dayBlocks` within its range (without range: within the free time of the day), else it is left out of that day and
 * tried the day after; once placed, it is not tried again. Today (`now`), only the time from now on is free for it: a
 * task is tried there from now (`from`), its block then shown chained from midnight as the others. A task whose days
 * run to its « Échéance » with none having time for it is `unplaced` (an alert) and put all the same on its last day
 * (its « Échéance », today when late), after the tasks having time that day, past its range or the free time
 * (`overflow`, always): it counts in the busy time of that day. The tasks of others are neither placed nor alerts. A task waits for those blocking it on the same
 * day only. Each day reads the events from the day before to the day after the
 * end of its longest range only.
 * @param {readonly { day: string, item: DayBlockItem }[]} entries Routines (and items fixed on a day), each on its day.
 * @param {PeriodContext} context « Moi », events, slots, now.
 * @param {readonly PeriodTask[]} [tasks] Tasks to place once, each with its days. Optional. Default = none.
 * @returns {PeriodBlocks} Blocks by day, day of each task (those with no day: their last one), tasks with no day.
 */
export function periodBlocks(entries: readonly { day: string; item: DayBlockItem }[], { now, ...context }: PeriodContext, tasks: readonly PeriodTask[] = []): PeriodBlocks {
  const byDay = groupBy(entries, (entry) => entry.day);
  const mine = tasks.filter((task) => isMine(task.item, context.meId) && task.days.length);
  const tryOn = new Map<string, DayBlockItem[]>();
  for (const task of mine)
    for (const { day, windows } of task.days) {
      const list = tryOn.get(day) ?? [];
      list.push({ ...task.item, windows });
      tryOn.set(day, list);
    }
  // Last day of each task running to its « Échéance »: put there all the same when no day has time for it.
  const dueOn = groupBy(
    mine.filter((task) => task.due),
    (task) => task.days[task.days.length - 1].day,
  );
  const result = new Map<string, Map<string, DayBlock>>();
  const taskDays = new Map<string, string>();
  const forcedIds = new Set<string>();
  let carried: { day: string; intervals: DayInterval[] } = { day: '', intervals: [] };
  for (const day of [...new Set([...byDay.keys(), ...tryOn.keys()])].sort()) {
    const fixed = (byDay.get(day) ?? []).map((entry) => entry.item);
    let trying = (tryOn.get(day) ?? []).filter((item) => !taskDays.has(item.itemId));
    // The events around the day only: from the day before (its travel) to the day after the end of the longest range
    // (a night, a window over several days).
    const reach = Math.max(DAY_MINUTES, ...[...fixed, ...trying].flatMap((item) => item.windows ?? []).map((window) => window.end));
    const [before, after] = [addDays(day, -1), addDays(day, Math.ceil(reach / DAY_MINUTES))];
    const events = context.events.filter((event) => event.startDate <= after && event.endDate >= before);
    const dayContext = { ...context, events, day, carried: carried.day === addDays(day, -1) ? carried.intervals : [] };
    // Today, from now on.
    const from = now?.day === day ? now.minute : 0;
    /**
     * Places the day with some tasks.
     * @param {DayBlockItem[]} chosen Tasks.
     * @param {number} start Earliest start of the tasks.
     * @returns {Map<string, DayBlock>} Blocks.
     */
    const place = (chosen: DayBlockItem[], start: number) => dayBlocks([...fixed, ...chosen.map((item) => (start ? { ...item, from: start } : item))], dayContext);
    let placed = place(trying, from);
    for (;;) {
      // The first task in the chaining without a block within its range: left out, the others placed again.
      const failing = chainOrder(trying).find((item) => !placed.get(item.key) || placed.get(item.key)!.overflow);
      if (!failing) break;
      trying = trying.filter((item) => item !== failing);
      placed = place(trying, from);
    }
    // Those with no day having time for them up to this one, their last: put all the same, past their range.
    const forced = (dueOn.get(day) ?? []).filter((task) => !taskDays.has(task.item.itemId) && !trying.some((item) => item.itemId === task.item.itemId));
    // After the tasks having time that day, past their range or the free time all the same.
    const placedFirst = trying.map((item) => item.itemId);
    const kept = [...trying, ...forced.map((task) => ({ ...task.item, windows: task.days[task.days.length - 1].windows, after: [...task.item.after, ...placedFirst] }))];
    // Shown chained from midnight, as the others.
    if (from || forced.length) placed = place(kept, 0);
    for (const task of forced) {
      const block = placed.get(task.item.key);
      if (block) placed.set(task.item.key, { ...block, overflow: true });
    }
    for (const item of kept) taskDays.set(item.itemId, day);
    for (const task of forced) forcedIds.add(task.item.itemId);
    if (placed.size || fixed.length) result.set(day, placed);
    carried = { day, intervals: [...placed.values()].filter((block) => block.back > DAY_MINUTES).map((block) => ({ start: block.leave - DAY_MINUTES, end: block.back - DAY_MINUTES })) };
  }
  return { byDay: result, taskDays, unplaced: forcedIds };
}
