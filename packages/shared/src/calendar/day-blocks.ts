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
  /**
   * To place in the free zones of the day (`placeInFreeZones`) rather than chained: « N’importe quand » (a task without
   * « Horaires », a moment of a routine without hours of its own), or late today. Its `windows` then limit its zones
   * (null: the whole day); without « Durée », a block with no length. Optional. Default = false.
   */
  anytime?: boolean;
  /** Late (placed in the free zones before the others of its priority). Optional. Default = false. */
  late?: boolean;
  /** Its due day (YYYY-MM-DD): among those to place in the free zones, the closest first. Optional. Default = none. */
  dueDate?: string | null;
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
  /** First minute of the free zones (now, today): the items to place in them go from it on. Optional. Default = 0. */
  from?: number;
}

/** Tries to skip what is in the way, at most (a safety limit). */
const MAX_TRIES = 500;

/**
 * Interval of a window of a day, in minutes (no start: midnight; no end: the midnight after).
 * @param {TimeWindow} window Window.
 * @returns {DayInterval} Interval.
 */
export const windowMinutes = (window: TimeWindow): DayInterval => ({ start: window.fromTime ? timeToMinutes(window.fromTime) : 0, end: window.dueTime ? timeToMinutes(window.dueTime) : DAY_MINUTES });

/**
 * Whether windows leave an item free all day: none, or a single one of the whole day (no start, no end).
 * @param {readonly TimeWindow[] | null} windows Windows.
 * @returns {boolean} No limit.
 */
export const noWindowLimit = (windows: readonly TimeWindow[] | null): boolean => !windows || (windows.length === 1 && windows[0].fromTime === null && windows[0].dueTime === null);

/**
 * Windows of an item as the free zones of a day read them, in minutes (« Ma journée », the agenda); null: the whole day
 * (`noWindowLimit`); empty: none that day.
 * @param {readonly TimeWindow[] | null} windows Windows.
 * @returns {DayInterval[] | null} Windows, in order.
 */
export const zoneWindows = (windows: readonly TimeWindow[] | null): DayInterval[] | null => (noWindowLimit(windows) ? null : windows!.map(windowMinutes));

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
 * Whether the start of the block of a moment placed by hand (`at`, HH:MM) falls in the range of the moment, as the
 * agenda takes a block dropped in it: from its start (included), over its length (`minutes`, over several days too;
 * none: up to its end time, a range that passes midnight read on to the day after), 24 hours at most; no start: from
 * midnight up to its end time; no hours: any time.
 * @param {string} at Start of the block (HH:MM).
 * @param {{ fromTime: string | null, dueTime: string | null, minutes?: number | null }} moment Range of the moment.
 * @returns {boolean} True when in it.
 */
export function atInWindow(at: string, { fromTime, dueTime, minutes }: { fromTime: string | null; dueTime: string | null; minutes?: number | null }): boolean {
  const minute = timeToMinutes(at);
  if (!fromTime) return !dueTime || minute < timeToMinutes(dueTime);
  const from = timeToMinutes(fromTime);
  const length = minutes && minutes > 0 ? minutes : dueTime ? (timeToMinutes(dueTime) - from + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES : DAY_MINUTES - from;
  return (minute - from + DAY_MINUTES) % DAY_MINUTES < Math.min(length, DAY_MINUTES);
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
 * Free zones of a day: the parts of some windows (the time out of the slots « Indisponible », `freeWindows`) that
 * nothing busy covers, from a minute on (now, today), in order; none empty.
 * @param {readonly DayInterval[]} windows Windows, in order, not overlapping.
 * @param {readonly DayInterval[]} busy Intervals taken, in any order, overlapping or not.
 * @param {number} [from] First minute free (now, today). Optional. Default = 0.
 * @returns {DayInterval[]} Free zones, in order.
 */
export function freeZones(windows: readonly DayInterval[], busy: readonly DayInterval[], from = 0): DayInterval[] {
  const taken = [...busy].sort((a, b) => a.start - b.start);
  const zones: DayInterval[] = [];
  for (const window of windows) {
    let at = Math.max(window.start, from);
    for (const interval of taken) {
      if (interval.start >= window.end) break;
      if (interval.end <= at) continue;
      if (interval.start > at) zones.push({ start: at, end: interval.start });
      at = Math.max(at, interval.end);
    }
    if (window.end > at) zones.push({ start: at, end: window.end });
  }
  return zones;
}

/** An item to place in the free zones of a day (`placeInFreeZones`): « N’importe quand », or late today. */
export interface ZoneItem {
  /** « Durée »: minutes it keeps busy; none: a line with no length (nothing kept busy). Optional. Default = none. */
  duration?: number | null;
  /** Windows it can be done in that day, in minutes, in order; null: the whole day. Optional. Default = null. */
  windows?: readonly DayInterval[] | null;
  /** Rank of its priority (common to routines and tasks, 0 first); null: none (after the others). Optional. Default = none. */
  priority?: number | null;
  /** Late: before the others of its priority; none of its windows with a free zone long enough: any free zone of the day. Optional. Default = false. */
  late?: boolean;
  /** Its due day (YYYY-MM-DD): the closest placed first among equals. Optional. Default = none (after the others). */
  dueDate?: string | null;
  /** Minutes kept busy before and after it (the way there and back of a routine). Optional. Default = 0. */
  before?: number;
  after?: number;
}

/** What orders the items to place in the free zones. */
export type ZoneRank = Pick<ZoneItem, 'priority' | 'late' | 'dueDate'>;

/**
 * Order of the items to place in the free zones: priority (none last), late first, due day closest first (none last),
 * then as given.
 * @param {{ item: ZoneRank, index: number }} a Item and its rank.
 * @param {{ item: ZoneRank, index: number }} b Item and its rank.
 * @returns {number} Comparison.
 */
export function byUrgency(a: { item: ZoneRank; index: number }, b: { item: ZoneRank; index: number }): number {
  const [x, y] = [a.item, b.item];
  return (
    (x.priority ?? Number.MAX_SAFE_INTEGER) - (y.priority ?? Number.MAX_SAFE_INTEGER) ||
    Number(!x.late) - Number(!y.late) ||
    (x.dueDate ?? '9999-99-99').localeCompare(y.dueDate ?? '9999-99-99') ||
    a.index - b.index
  );
}

/**
 * Places items in the free zones of a day, the one placement of « Ma journée » and of the agenda, in the order of
 * `byUrgency` (priority, late, due day, as given): each at the start of the first free zone within its windows (none:
 * anywhere) long enough for its « Durée » and its way there and back, which it then keeps busy; without « Durée », a
 * line with no length at the start of the first one (nothing kept busy but its way there and back); a late one with no
 * such zone within its windows (passed, or full) in the first free zone of the day long enough; none: no place (null).
 * @param {readonly ZoneItem[]} items Items to place.
 * @param {readonly DayInterval[]} zones Free zones of the day, in order, not overlapping (`freeZones`).
 * @returns {(number | null)[]} Start of each item (minutes from midnight, its way there before it), in the order given; null: no place.
 */
export function placeInFreeZones(items: readonly ZoneItem[], zones: readonly DayInterval[]): (number | null)[] {
  const starts: (number | null)[] = items.map(() => null);
  let free: readonly DayInterval[] = zones;
  /**
   * First free part within some windows long enough for some minutes.
   * @param {readonly DayInterval[]} windows Windows, in order.
   * @param {number} length Minutes.
   * @returns {DayInterval | undefined} Part.
   */
  const spotIn = (windows: readonly DayInterval[], length: number) =>
    free
      .flatMap((zone) => windows.map((window) => ({ start: Math.max(zone.start, window.start), end: Math.min(zone.end, window.end) })))
      .find((part) => part.end > part.start && part.end - part.start >= length);
  const ranked = items.map((item, index) => ({ item, index })).sort(byUrgency);
  for (const { item, index } of ranked) {
    const length = (item.before ?? 0) + (item.duration ?? 0) + (item.after ?? 0);
    const windows = item.windows ?? [{ start: 0, end: Number.MAX_SAFE_INTEGER }];
    const spot = spotIn(windows, length) ?? (item.late && item.windows ? spotIn([{ start: 0, end: Number.MAX_SAFE_INTEGER }], length) : undefined);
    if (!spot) continue;
    starts[index] = spot.start + (item.before ?? 0);
    if (length) free = freeZones(free, [{ start: spot.start, end: spot.start + length }]);
  }
  return starts;
}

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
  // Items still to chain, by `itemId` (the moments of a routine share it).
  const left = new Map<string, number>();
  for (const item of pending) left.set(item.itemId, (left.get(item.itemId) ?? 0) + 1);
  /**
   * An item waits for another one still to chain.
   * @param {DayBlockItem} item Item.
   * @returns {boolean} It waits.
   */
  const waits = (item: DayBlockItem) => item.after.some((id) => (left.get(id) ?? 0) - (item.itemId === id ? 1 : 0) > 0);
  // Nobody waiting for an item to chain: the sorted order.
  if (!pending.some(waits)) return pending;
  const result: DayBlockItem[] = [];
  while (pending.length) {
    const [next] = pending.splice(Math.max(0, pending.findIndex((item) => !waits(item))), 1);
    left.set(next.itemId, left.get(next.itemId)! - 1);
    result.push(next);
  }
  return result;
}

/** An order of the chaining items are left out of one by one, each kept in its place (skipped). */
interface ChainList {
  /** Items, in the order given (what their order is computed from again: the ties keep it). */
  items: readonly DayBlockItem[];
  /** Items, in order (`chainOrder`), those left out too. */
  order: DayBlockItem[];
  /** Items left out. */
  out: Set<DayBlockItem>;
  /** Place of each item in `order`. */
  rank: Map<DayBlockItem, number>;
  /** Items some item waits for (their `itemId`): leaving one of them out may change the order. */
  waited: ReadonlySet<string>;
}

/**
 * Order of the chaining of items, to leave them out one by one (`leaveOut`).
 * @param {readonly DayBlockItem[]} items Items.
 * @returns {ChainList} Order.
 */
function chainList(items: readonly DayBlockItem[]): ChainList {
  const order = chainOrder(items);
  return { items, order, out: new Set(), rank: new Map(order.map((item, index) => [item, index])), waited: new Set(items.flatMap((item) => item.after)) };
}

/**
 * Leaves an item of an order of the chaining out: skipped in its place when nothing waits for it (the order of the
 * others stays the same), else the others ordered again from the first place their order changes.
 * @param {ChainList} list Order.
 * @param {DayBlockItem} item Item (in it).
 * @returns {number} Place from which the order changed.
 */
function leaveOut(list: ChainList, item: DayBlockItem): number {
  list.out.add(item);
  const at = list.rank.get(item)!;
  if (!list.waited.has(item.itemId)) return at;
  const next = chainOrder(list.items.filter((other) => !list.out.has(other)));
  // The first place where the order without it differs (those left out before kept in their place).
  let place = 0;
  let kept = 0;
  for (; place < list.order.length; place += 1) {
    const other = list.order[place];
    if (other === item) break;
    if (list.out.has(other)) continue;
    if (next[kept] !== other) break;
    kept += 1;
  }
  list.order = [...list.order.slice(0, place), ...next.slice(kept)];
  for (let index = place; index < list.order.length; index += 1) list.rank.set(list.order[index], index);
  return place;
}

/**
 * First index of a list of intervals sorted by start whose start is a minute or later.
 * @param {readonly DayInterval[]} list Intervals, by start.
 * @param {number} minute Minute.
 * @returns {number} Index (the length when none).
 */
function firstFrom(list: readonly DayInterval[], minute: number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle].start < minute) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** What placing an item in the chaining changed (to undo it); nothing for an item left out. */
interface ChainStep {
  /** Intervals taken before it. */
  taken: number;
  /** Its block, the block of its key it replaced, and the block of its `itemId` it replaced (those it waits for read the last one). */
  put?: { key: string; itemId: string; replaced: DayBlock | undefined; previous: DayBlock | undefined };
  /** Ranges whose share it set. */
  shares: string[];
  /** Items whose range it chose (those sharing the range it set the share of). */
  chosen: string[];
}

/** What placing the items in the free zones changed (to undo it): the intervals taken before, each block put. */
interface ZonesPut {
  taken: number;
  put: { key: string; itemId: string; replaced: DayBlock | undefined; previous: DayBlock | undefined }[];
}

/** The blocks of a day placed item by item, in the order of the chaining; an item may be left out on the way. */
interface DayPlacer {
  /** Blocks placed so far, by key. */
  blocks: Map<string, DayBlock>;
  /**
   * Places the items of the chaining up to an item (all of them without one), if not done yet.
   * @param {DayBlockItem} [item] Last item to place. Optional. Default = all of them.
   * @returns {void}
   */
  placeTo: (item?: DayBlockItem) => void;
  /**
   * Whether an item is placed in the order of the chaining (not by hand, and counted: mine, with a block to have).
   * @param {DayBlockItem} item Item.
   * @returns {boolean} Chained.
   */
  chains: (item: DayBlockItem) => boolean;
  /**
   * Whether an item is placed by hand (`at`): leaving it out places the day again.
   * @param {DayBlockItem} item Item.
   * @returns {boolean} Placed by hand.
   */
  fixes: (item: DayBlockItem) => boolean;
  /**
   * Place in the order of the chaining of an item placed in it.
   * @param {DayBlockItem} item Item.
   * @returns {number} Place; -1: none.
   */
  rank: (item: DayBlockItem) => number;
  /**
   * Leaves an item of the chaining out: what was placed from the first item whose place it may change is undone (the
   * first change of the order without it, the share of its range it was counted in), to be placed again.
   * @param {DayBlockItem} item Item (chained).
   * @returns {number} Rank from which the items are placed again.
   */
  drop: (item: DayBlockItem) => number;
}

/**
 * Blocks of a day for « Moi », item by item (see `dayBlocks`): those placed by hand at once, then those of the chaining
 * one after the other as asked (`placeTo`), each undoable (`drop`), so that leaving an item out places again only what
 * comes after it.
 * @param {readonly DayBlockItem[]} items Routines and tasks of the day.
 * @param {DayBlocksContext} context Day, « Moi », events, slots.
 * @returns {DayPlacer} Placer.
 */
function dayPlacer(items: readonly DayBlockItem[], { day, meId, events, slotsOn, carried = [], from: zonesFrom = 0 }: DayBlocksContext): DayPlacer {
  const blocks = new Map<string, DayBlock>();
  const placedById = new Map<string, DayBlock>();
  const taken: DayInterval[] = [...carried];
  // The same intervals, by start (to find the earliest free start in one pass).
  const byStart = [...carried].sort((a, b) => a.start - b.start);
  const counted = items.filter((item) => isMine(item, meId) && (item.anytime || item.duration || item.windows) && item.windows?.length !== 0);
  // Out of the slots « Indisponible »: where a task without range may go.
  const free = freeWindows(slotsOn, day);
  // What the item placed now changed (none for those placed by hand).
  let step: ChainStep | null = null;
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
    if (step) step.put = { key: item.key, itemId: item.itemId, replaced: blocks.get(item.key), previous: placedById.get(item.itemId) };
    const interval = { start: block.leave, end: block.back };
    // A line with no length (in the free zones, without travel) keeps nothing busy.
    if (interval.end > interval.start) {
      taken.push(interval);
      byStart.splice(firstFrom(byStart, interval.start), 0, interval);
    }
    blocks.set(item.key, block);
    placedById.set(item.itemId, block);
  };
  /**
   * First interval in the way of a block (with its travel) at a start: the events first, then what is taken.
   * @param {DayBlockItem} item Item.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @param {number} start Start.
   * @param {number} length Minutes.
   * @returns {DayInterval | undefined} Interval.
   */
  const clash = (item: DayBlockItem, busy: DayInterval[], start: number, length: number) => {
    const from = start - (item.travelBefore ?? 0);
    const to = start + length + (item.travelAfter ?? 0);
    for (const list of [busy, taken]) for (const interval of list) if (interval.start < to && from < interval.end) return interval;
    return undefined;
  };
  /**
   * Earliest start of a block (with its travel) from a time on, past what is in the way, in one pass over it by start:
   * each interval met in the way moves it past its end, up to the first one starting after it. The start skipping each
   * interval in the way one after the other (`earliest`) is the same, as long as no interval ends before it starts.
   * @param {DayBlockItem} item Item.
   * @param {DayInterval[]} busy Events keeping me busy.
   * @param {number} from Earliest start.
   * @param {number} length Minutes.
   * @returns {number | null} Start; null: an interval ending before it starts (skipped one after the other then).
   */
  const sweep = (item: DayBlockItem, busy: DayInterval[], from: number, length: number): number | null => {
    const before = item.travelBefore ?? 0;
    const after = item.travelAfter ?? 0;
    const events = busy.length > 1 ? [...busy].sort((a, b) => a.start - b.start) : busy;
    let start = from;
    for (let event = 0, other = 0; event < events.length || other < byStart.length; ) {
      const interval = other >= byStart.length || (event < events.length && events[event].start <= byStart[other].start) ? events[event++] : byStart[other++];
      if (interval.end < interval.start) return null;
      if (interval.start >= start + length + after) break;
      if (interval.end > start - before) start = interval.end + before;
    }
    return start;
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
    // Fewer intervals than tries: the start skipping them all, in one pass over them by start.
    const swept = busy.length + taken.length < MAX_TRIES ? sweep(item, busy, start, length) : null;
    if (swept !== null) return bound && swept + length > last ? null : swept;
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
  // Range chosen for each item sharing it, kept once its share is set, and the place in the order that chose it.
  const chosen = new Map<string, DayInterval>();
  const chosenAt = new Map<string, number>();
  const list = chainList(counted.filter((item) => item.at == null && !item.anytime));
  // To place in the free zones once the chaining is placed, those left out, and what placing them changed.
  const zoned = counted.filter((item) => item.at == null && item.anytime);
  const zonedOut = new Set<DayBlockItem>();
  let zonesPut: ZonesPut | null = null;
  // What placing each item of the order changed, the first ones first.
  const steps: ChainStep[] = [];
  /**
   * Places the next item of the order.
   * @param {DayBlockItem} item Item.
   * @returns {void}
   */
  const place = (item: DayBlockItem) => {
    const busy = busyFor(item);
    const notBefore = Math.max(item.from ?? 0, ...item.after.map((id) => (placedById.get(id)?.back ?? 0) + (item.travelBefore ?? 0)));
    if (item.windows === null) {
      // Anywhere free that day, out of the slots « Indisponible »; nowhere: a task at the first free moment, after
      // everything if need be, past the free time (`overflow`), a routine no block.
      for (const window of free) {
        const start = earliest(item, busy, window, item.duration!, notBefore, true);
        if (start === null) continue;
        put(item, start, item.duration!, null);
        return;
      }
      if (item.kind === 'task') {
        const from = Math.max(free[0]?.start ?? 0, notBefore);
        put(item, earliest(item, busy, { start: from, end: DAY_MINUTES }, item.duration!, notBefore, false) ?? from, item.duration!, null, true);
      }
      return;
    }
    let windows = item.windows;
    let length = item.duration;
    if (!length) {
      // Its range: its first window with free time left, shared with those without « Durée » in it.
      const range = chosen.get(item.key) ?? rangeOf(item);
      const key = rangeKey(range);
      if (!shares.has(key)) {
        const sharing = list.order.filter((other) => !list.out.has(other) && !other.duration && other.windows?.length && !blocks.has(other.key) && rangeKey(chosen.get(other.key) ?? rangeOf(other)) === key);
        for (const other of sharing) chosen.set(other.key, range);
        shares.set(key, Math.max(MIN_BLOCK_MINUTES, Math.floor(freeMinutes(range, busy) / Math.max(1, sharing.length))));
        step!.shares.push(key);
        step!.chosen.push(...sharing.map((other) => other.key));
        for (const other of sharing) chosenAt.set(other.key, steps.length);
      }
      windows = [range];
      length = shares.get(key)!;
    }
    // Free time cut by what is in the way: a share that fits in no free part takes the longest one.
    // (its travel within its range left out of it).
    const travel = item.travelWithin ? (item.travelBefore ?? 0) + (item.travelAfter ?? 0) : 0;
    if (!item.duration) length = Math.min(length, Math.max(MIN_BLOCK_MINUTES, longestFree(windows[0], busy, notBefore) - travel));
    const fits = windows.map((window) => ({ window, start: earliest(item, busy, window, length, notBefore, true) })).find((spot) => spot.start !== null);
    if (fits) {
      put(item, fits.start!, length, fits.window);
      return;
    }
    // Not within its range: after what is in it, past its end.
    const range = windows[0];
    put(item, earliest(item, busy, range, length, notBefore, false) ?? Math.max(range.start, notBefore), length, range);
  };
  /**
   * Undoes the items placed from a rank of the order on, the last one first.
   * @param {number} rank First rank undone.
   * @returns {void}
   */
  const undoFrom = (rank: number) => {
    while (steps.length > rank) {
      const undone = steps.pop()!;
      for (const interval of taken.splice(undone.taken)) byStart.splice(byStart.indexOf(interval, firstFrom(byStart, interval.start)), 1);
      if (undone.put) {
        // A block of the same key placed before comes back in its place.
        if (undone.put.replaced) blocks.set(undone.put.key, undone.put.replaced);
        else blocks.delete(undone.put.key);
        if (undone.put.previous) placedById.set(undone.put.itemId, undone.put.previous);
        else placedById.delete(undone.put.itemId);
      }
      for (const key of undone.shares) shares.delete(key);
      for (const key of undone.chosen) {
        chosen.delete(key);
        chosenAt.delete(key);
      }
    }
  };
  /**
   * Events an item is done during that day (about it: its task, its routine that day), as intervals of the day.
   * @param {DayBlockItem} item Item.
   * @returns {DayInterval[]} Intervals, by start.
   */
  const linkedTo = (item: DayBlockItem): DayInterval[] =>
    events
      .filter((event) => (item.kind === 'task' ? event.taskIds.includes(item.itemId) : event.routineLinks?.some((link) => link.routineId === item.itemId && (link.shownDate ?? link.date) === day)))
      .map((event) => eventInterval(event, day))
      .filter((interval) => interval.end > 0 && interval.start < DAY_MINUTES)
      .sort((a, b) => a.start - b.start);
  /**
   * Places the items to place in the free zones, once the chaining is placed (as « Ma journée »): one linked to an event
   * that day at the start of the first one, keeping its « Durée » busy from there; the others by `placeInFreeZones` in
   * the time out of the slots « Indisponible », the events keeping me busy and the blocks placed, from `from` on; with
   * no zone long enough, one with a « Durée » as an item chained (`place`: a task after everything, past its range or
   * the free time; a routine without range none), one without « Durée » none.
   * @returns {void}
   */
  const placeZones = () => {
    if (zonesPut) return;
    const record: ZonesPut = { taken: taken.length, put: [] };
    /**
     * Puts the block of an item placed in the free zones, its change kept (to undo it).
     * @param {DayBlockItem} item Item.
     * @param {number} start Its start.
     * @param {number} length Its minutes.
     * @returns {void}
     */
    const putZoned = (item: DayBlockItem, start: number, length: number) => {
      record.put.push({ key: item.key, itemId: item.itemId, replaced: blocks.get(item.key), previous: placedById.get(item.itemId) });
      put(item, start, length, null);
    };
    const toPlace: DayBlockItem[] = [];
    for (const item of zoned) {
      if (zonedOut.has(item)) continue;
      const [event] = linkedTo(item);
      if (event) putZoned(item, Math.max(0, event.start), item.duration ?? 0);
      else toPlace.push(item);
    }
    const busy = events.filter((event) => keepsBusy(event, { assigneeIds: [] }, meId, day)).map((event) => eventSpan(event, day));
    const starts = placeInFreeZones(
      toPlace.map((item) => ({ ...item, before: item.travelBefore, after: item.travelAfter })),
      freeZones(free, [...busy, ...taken], zonesFrom),
    );
    toPlace.forEach((item, index) => {
      const start = starts[index];
      if (start !== null) putZoned(item, start, item.duration ?? 0);
      else if (item.duration) {
        // No zone long enough: as chained, past its range or the free time.
        const [replaced, previous] = [blocks.get(item.key), placedById.get(item.itemId)];
        place({ ...item, from: Math.max(item.from ?? 0, zonesFrom) });
        if (blocks.get(item.key) !== replaced) record.put.push({ key: item.key, itemId: item.itemId, replaced, previous });
      }
    });
    zonesPut = record;
  };
  /**
   * Undoes the items placed in the free zones, the last one first.
   * @returns {void}
   */
  const undoZones = () => {
    if (!zonesPut) return;
    for (const interval of taken.splice(zonesPut.taken)) byStart.splice(byStart.indexOf(interval, firstFrom(byStart, interval.start)), 1);
    for (const undone of zonesPut.put.reverse()) {
      if (undone.replaced) blocks.set(undone.key, undone.replaced);
      else blocks.delete(undone.key);
      if (undone.previous) placedById.set(undone.itemId, undone.previous);
      else placedById.delete(undone.itemId);
    }
    zonesPut = null;
  };
  return {
    blocks,
    placeTo: (item) => {
      const zone = !item || zoned.includes(item);
      const last = item && !zone ? list.rank.get(item)! : list.order.length - 1;
      // An item of the chaining placed again: those in the free zones after it.
      if (steps.length <= last) undoZones();
      while (steps.length <= last) {
        const next = list.order[steps.length];
        step = { taken: taken.length, shares: [], chosen: [] };
        if (!list.out.has(next)) place(next);
        steps.push(step);
        step = null;
      }
      if (zone) placeZones();
    },
    chains: (item) => (list.rank.has(item) && !list.out.has(item)) || (zoned.includes(item) && !zonedOut.has(item)),
    fixes: (item) => fixed.includes(item),
    rank: (item) => list.rank.get(item) ?? (zoned.includes(item) ? list.order.length : -1),
    drop: (item) => {
      undoZones();
      if (zoned.includes(item)) {
        zonedOut.add(item);
        return list.order.length;
      }
      // Placed again from the first change of the order, or from the share of its range it was counted in.
      const from = Math.min(leaveOut(list, item), chosenAt.get(item.key) ?? Infinity);
      undoFrom(from);
      return from;
    },
  };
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
export function dayBlocks(items: readonly DayBlockItem[], context: DayBlocksContext): Map<string, DayBlock> {
  const placer = dayPlacer(items, context);
  placer.placeTo();
  return placer.blocks;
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
 * Tasks of a day having time for them: in the order of the chaining (`chainOrder`), the first one without a block of
 * `dayBlocks` within its range (without range: within the free time of the day) is left out, and so on until each one
 * left has one. Each day is placed once: leaving a task out places again only the items its place may change (those
 * after it in the order, those sharing the free time of its range).
 * @param {readonly DayBlockItem[]} fixed Routines (and items fixed on the day).
 * @param {readonly DayBlockItem[]} tasks Tasks to try that day.
 * @param {DayBlocksContext} context Day, « Moi », events, slots, carried.
 * @param {number} from Earliest start of the tasks (now, today).
 * @returns {{ kept: DayBlockItem[], placed: Map<string, DayBlock> }} Tasks kept, and the blocks of the day with them.
 */
function dayWithTasks(fixed: readonly DayBlockItem[], tasks: readonly DayBlockItem[], context: DayBlocksContext, from: number): { kept: DayBlockItem[]; placed: Map<string, DayBlock> } {
  // Each task as placed that day: from now on, today.
  const placedAs = new Map(tasks.map((item) => [item, from ? { ...item, from } : item]));
  const list = chainList(tasks);
  /**
   * Tasks not left out, in the order given.
   * @returns {DayBlockItem[]} Tasks.
   */
  const kept = () => tasks.filter((item) => !list.out.has(item));
  let placer = dayPlacer([...fixed, ...placedAs.values()], context);
  // Tasks of the order already found having a block within their range, and the last place of the chaining they read.
  let checked = 0;
  let reach = -1;
  for (;;) {
    let failing: DayBlockItem | undefined;
    for (; checked < list.order.length; checked += 1) {
      if (list.out.has(list.order[checked])) continue;
      const item = placedAs.get(list.order[checked])!;
      // A task out of the chaining (placed by hand, or none of its windows that day) is known from the start.
      if (placer.chains(item)) placer.placeTo(item);
      const block = placer.blocks.get(item.key);
      if (!block || block.overflow) {
        failing = list.order[checked];
        break;
      }
      reach = Math.max(reach, placer.rank(item));
    }
    if (!failing) break;
    const item = placedAs.get(failing)!;
    const changed = leaveOut(list, failing);
    // Place from which the day is placed again (none for a task out of the chaining but placed by hand: all of it).
    let again = Infinity;
    if (placer.fixes(item)) {
      placer = dayPlacer([...fixed, ...kept().map((other) => placedAs.get(other)!)], context);
      again = 0;
    } else if (placer.chains(item)) again = placer.drop(item);
    // The tasks found having time stay so when their order is kept and none of them is placed again.
    if (changed < checked || reach >= again || again === 0) {
      checked = 0;
      reach = -1;
    }
  }
  placer.placeTo();
  return { kept: kept(), placed: placer.blocks };
}

/**
 * Blocks of the days of a period, day by day in order (`dayBlocks`): a block of a day running past its midnight (a
 * night) is skipped by the blocks of the day after (`carried`). Each task of « Moi » (`tasks`) gets one block only, on
 * the first of its days where it has time: there, in the order of the chaining (`chainOrder`), it keeps a block of
 * `dayBlocks` within its range (without range: within the free time of the day), else it is left out of that day and
 * tried the day after (`dayWithTasks`); once placed, it is not tried again. Today (`now`), only the time from now on is free for it: a
 * task is tried there from now (`from`), its block then shown chained from midnight as the others. A task whose days
 * run to its « Échéance » with none having time for it is `unplaced` (an alert) and put all the same on its last day
 * (its « Échéance », today when late), after the tasks having time that day, past its range or the free time
 * (`overflow`, always): it counts in the busy time of that day. The tasks of others are neither placed nor alerts. A task waits for those blocking it on the same
 * day only. Each day reads the events from the day before to the day after the
 * end of its longest range only. The keys of the items of a day are unique (`DayBlockItem.key`).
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
    const trying = (tryOn.get(day) ?? []).filter((item) => !taskDays.has(item.itemId));
    // The events around the day only: from the day before (its travel) to the day after the end of the longest range
    // (a night, a window over several days).
    const reach = Math.max(DAY_MINUTES, ...[...fixed, ...trying].flatMap((item) => item.windows ?? []).map((window) => window.end));
    const [before, after] = [addDays(day, -1), addDays(day, Math.ceil(reach / DAY_MINUTES))];
    const events = context.events.filter((event) => event.startDate <= after && event.endDate >= before);
    // Today, from now on (the tasks trying their day, the free zones).
    const from = now?.day === day ? now.minute : 0;
    const dayContext = { ...context, events, day, carried: carried.day === addDays(day, -1) ? carried.intervals : [], from };
    let { kept, placed } = dayWithTasks(fixed, trying, dayContext, from);
    // Those with no day having time for them up to this one, their last: put all the same, past their range.
    const forced = (dueOn.get(day) ?? []).filter((task) => !taskDays.has(task.item.itemId) && !kept.some((item) => item.itemId === task.item.itemId));
    // After the tasks having time that day, past their range or the free time all the same.
    const placedFirst = kept.map((item) => item.itemId);
    kept = [...kept, ...forced.map((task) => ({ ...task.item, windows: task.days[task.days.length - 1].windows, after: [...task.item.after, ...placedFirst] }))];
    // Shown chained from midnight, as the others.
    if (from || forced.length) placed = dayBlocks([...fixed, ...kept], dayContext);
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
