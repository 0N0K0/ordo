import { parisParts } from '../dates/days';
import { DAY_MINUTES } from '../dates/time-slot';
import { minutesToTime, timeToMinutes } from '../dates/times';
import { freeZones, windowMinutes, type DayInterval } from './day-blocks';
import { slotSpan, type TimeWindow } from './slot-conditions';
import type { PlannedSlot } from './work-schedules';

/**
 * What « Ma journée » lists, in the order the head of the day tells them and at equal times: éphémérides, events,
 * birthdays, parent routines (above their sub-routines), routines, tasks, deliveries and pickups of the orders.
 */
export const MY_DAY_KINDS = ['ephemeris', 'event', 'birthday', 'routineGroup', 'routine', 'task', 'delivery'] as const;
export type MyDayKind = (typeof MY_DAY_KINDS)[number];

/** Times of an item on a day, HH:MM (null: none): its start and its end (on the last day of an event over several days). */
export interface MyDayTime {
  start: string | null;
  end: string | null;
}

/** An item of « Ma journée », as far as its place in the day goes (an occurrence, a moment of a routine, a task…). */
export interface MyDayItem {
  /** Unique key in the day. */
  key: string;
  kind: MyDayKind;
  /** First and last days it lasts (YYYY-MM-DD, the last one included): an event over several days. Optional. Default = the day alone. */
  startDate?: string;
  endDate?: string;
  /** All day (an event: at the head of the day). Optional. Default = false. */
  allDay?: boolean;
  /** Its times (an event, a moment of a routine with hours, a delivery). Optional. Default = none. */
  time?: MyDayTime | null;
  /**
   * Hours of its own that day (a task with « Horaires »): at fixed hours, placed by its windows, even without times.
   * Optional. Default = when it has times.
   */
  ownHours?: boolean;
  /**
   * Windows of the day it can be done in (`itemWindowsOn`, or the windows of a moment of a routine); null: no limit;
   * none: it cannot be done that day and is not in it. Optional. Default = null.
   */
  windows?: readonly TimeWindow[] | null;
  /** « Durée »: minutes doing it takes (a task, a moment of a routine); null: none (a line with no length). Optional. Default = none. */
  duration?: number | null;
  /** Rank of its priority (common to routines and tasks, 0 first); null: none (after the others). Optional. Default = none. */
  priority?: number | null;
  /** Its due day (YYYY-MM-DD): the closest placed first among equals. Optional. Default = none (after the others). */
  dueDate?: string | null;
  /**
   * Late (a routine whose occurrence is past due, a task past its « Échéance », a delivery not received after its
   * period): placed in the free zones of today, before the others of its priority. Optional. Default = false.
   */
  late?: boolean;
  /** Done (a task, a moment of a routine, a delivery received): at the bottom. Optional. Default = false. */
  done?: boolean;
  /** Time it was done, HH:MM in Paris (the order of those done). Optional. */
  doneAt?: string | null;
  /** Cancelled: a task or a routine at the bottom, after those done; an event stays at its place. Optional. Default = false. */
  cancelled?: boolean;
  /** Its hours stay free (an event « Libre »): they make no free zone busy. Optional. Default = false. */
  free?: boolean;
  /** Events it is linked to (their keys): shown under the first one shown that day, not on its own. Optional. Default = none. */
  eventKeys?: readonly string[];
  /** Its parent (the key of another item of the day: a parent routine, a parent task): shown above it. Optional. Default = none. */
  parentKey?: string;
  /** Only the parent of other items (a parent routine, a parent task not in the day): shown above them, never placed itself. Optional. Default = false. */
  parentOnly?: boolean;
  /**
   * Left out by the settings of the page (a kind hidden, a filter): not shown, but placed all the same, its hours and
   * its place in the free zones kept (the settings never change where the others go). Optional. Default = false.
   */
  hidden?: boolean;
}

/** A slot of the day as « Ma journée » colours its hours: a planned slot, « Indisponible » or not. */
export interface MyDaySlot extends Pick<PlannedSlot, 'scheduleId' | 'start' | 'end' | 'allDay'> {
  /** Of a schedule « Indisponible ». Optional. Default = false. */
  unavailable?: boolean;
}

/** Day of an event over several days its row stands for: its first day (at its start) or its last day (at its end). */
export type MyDayPart = 'start' | 'end';

/** Row of « Ma journée »: an item, where it is placed, and the items under it (linked to an event, its children). */
export interface MyDayRow<T extends MyDayItem> {
  item: T;
  /** Time it is placed at (HH:MM; done: the time it was done); null: none. */
  time: string | null;
  /** Day of an event over several days it stands for; null: neither its first nor its last day apart. */
  part: MyDayPart | null;
  /** Window it is placed in; null: not placed by its windows. */
  window: TimeWindow | null;
  /** Its other windows that day, in order (an item at fixed hours cut by slots). */
  otherWindows: TimeWindow[];
  /** A parent shown above its items there only (its own row elsewhere, or not in the day), without time. */
  context: boolean;
  /** Items under it (linked to an event, its children), in the order of the day, those done or cancelled last. */
  children: MyDayRow<T>[];
}

/** An hour of « Ma journée » shown: its rows, and the slots met during it. */
export interface MyDayHour<T extends MyDayItem, S extends MyDaySlot> {
  /** 0 to 23. */
  hour: number;
  /** The hour of now (today only). */
  current: boolean;
  /** Slots met during the hour (those of the whole day apart), in the order given. */
  slots: S[];
  /** A slot « Indisponible » is met during the hour (one of the whole day too). */
  unavailable: boolean;
  rows: MyDayRow<T>[];
}

/** « Ma journée » in blocks: its head, the hours, the items with no free zone, those done or cancelled. */
export interface MyDayLayout<T extends MyDayItem, S extends MyDaySlot> {
  /** What lasts all day: éphémérides, events of the whole day (and middle days of those over several days), birthdays. */
  header: MyDayRow<T>[];
  /** Slots of the whole day (at the head of the day). */
  daySlots: S[];
  /** Hours with a row or a slot (not of the whole day), and the hour of now, in order. */
  hours: MyDayHour<T, S>[];
  /** Items to place with no free zone long enough that day (« Sans place »), in the order they were placed. */
  unplaced: MyDayRow<T>[];
  /** Done (in the order they were done), then cancelled. */
  finished: MyDayRow<T>[];
}

/** Day shown, now, the slots of the day and its time out of the slots « Indisponible ». */
export interface MyDayOptions<S extends MyDaySlot> {
  /** Day shown (YYYY-MM-DD). */
  day: string;
  /** Now (today and the time of now are read in Paris). */
  now: Date;
  /** Slots of the day shown (those hidden left out). Optional. Default = none. */
  slots?: readonly S[];
  /** Time of the day out of the slots « Indisponible », hidden or not (`freeWindows`). Optional. Default = the whole day. */
  open?: readonly DayInterval[];
}

type Block = 'header' | 'hour' | 'anytime' | 'unplaced' | 'finished';

/** Where an item goes in the day (`anytime`: in the free zones, `placeInZones`, then at its hour or `unplaced`). */
interface Placement {
  block: Block;
  time: string | null;
  part: MyDayPart | null;
  window: TimeWindow | null;
  otherWindows: TimeWindow[];
}

/** An item placed, its rank in the items and its block. */
interface Entry<T extends MyDayItem> {
  block: Block;
  index: number;
  row: MyDayRow<T>;
}

/** The whole day, in minutes. */
const WHOLE_DAY: readonly DayInterval[] = [{ start: 0, end: DAY_MINUTES }];

/**
 * Start of an hour, HH:MM ("24:00" after the last one).
 * @param {number} hour 0 to 24.
 * @returns {string} HH:MM.
 */
const hourStart = (hour: number): string => minutesToTime(hour * 60);

/**
 * Hour of a time of the day.
 * @param {string} time HH:MM.
 * @returns {number} 0 to 23.
 */
const hourOf = (time: string): number => Math.floor(timeToMinutes(time) / 60);

/**
 * Whether a slot lasts the whole day (`slotSpan`: from "00:00" to "24:00").
 * @param {MyDaySlot} slot Slot.
 * @returns {boolean} Whole day.
 */
function wholeDay(slot: MyDaySlot): boolean {
  const { start, end } = slotSpan(slot);
  return start === '00:00' && end === '24:00';
}

/**
 * Whether windows leave an item free all day (none, or a single one of the whole day).
 * @param {readonly TimeWindow[] | null} windows Windows.
 * @returns {boolean} No limit.
 */
const noLimit = (windows: readonly TimeWindow[] | null): boolean => !windows || (windows.length === 1 && windows[0].fromTime === null && windows[0].dueTime === null);

/**
 * Whether an item is placed in the free zones of the day rather than at fixed hours: a task or a routine without hours
 * of its own (« N’importe quand », its windows from its condition only), and today a late task, routine or delivery.
 * @param {MyDayItem} item Item.
 * @param {boolean} today The day shown is today.
 * @returns {boolean} In the free zones.
 */
function anytime(item: MyDayItem, today: boolean): boolean {
  if (item.kind !== 'task' && item.kind !== 'routine' && item.kind !== 'delivery') return false;
  if (item.late && today) return true;
  return item.kind !== 'delivery' && !item.ownHours && !item.time?.start && !item.time?.end;
}

/**
 * Where an item goes on a day; null when it does not show that day.
 * @param {MyDayItem} item Item.
 * @param {string} day Day shown.
 * @param {string} today Today in Paris.
 * @param {string} nowTime Time of now in Paris.
 * @returns {Placement | null} Placement.
 */
function placementOf(item: MyDayItem, day: string, today: string, nowTime: string): Placement | null {
  const none = { time: null, part: null, window: null, otherWindows: [] };
  const startDate = item.startDate ?? day;
  const endDate = item.endDate ?? startDate;
  if (day < startDate || day > endDate) return null;
  if (item.kind === 'ephemeris' || item.kind === 'birthday' || (item.kind === 'event' && item.allDay)) return { block: 'header', ...none };
  if (startDate < day && day < endDate) return { block: 'header', ...none };
  if (startDate < day) {
    // Last day of an event over several days: at its end; one ending at midnight ended the day before.
    const end = item.time?.end ?? null;
    if (end === '00:00') return null;
    return { block: end ? 'hour' : 'header', ...none, time: end, part: 'end' };
  }
  const part = day < endDate ? 'start' : null;
  if (item.done) return { block: 'finished', ...none, time: item.doneAt ?? null };
  if (finished(item)) return { block: 'finished', ...none };
  const windows = item.windows ?? null;
  // No window that day: it cannot be done, it is not in the day.
  if (windows && !windows.length) return null;
  if (anytime(item, day === today)) return { block: 'anytime', ...none, part };
  if (!noLimit(windows)) {
    // At fixed hours cut by slots: the next window still to come today (the last one once all are past), the first one
    // another day; one under way today is placed at the time of now.
    const list = windows!;
    const next = day === today ? list.findIndex((window) => (window.dueTime ?? '24:00') > nowTime) : 0;
    const index = next === -1 ? list.length - 1 : next;
    const window = list[index];
    const start = window.fromTime ?? '00:00';
    const time = next !== -1 && day === today && start < nowTime ? nowTime : start;
    return { block: 'hour', time, part, window, otherWindows: list.filter((_, other) => other !== index) };
  }
  // A time « jusqu’à » alone places it at that time; a task or a routine with nothing to place it by, in the free zones.
  const time = item.time?.start ?? item.time?.end ?? null;
  if (time) return { block: 'hour', ...none, time, part };
  return { block: item.kind === 'task' || item.kind === 'routine' ? 'anytime' : 'header', ...none, part };
}

/**
 * Minutes of the day an item placed at fixed hours keeps busy: an event « Occupé(e) » not cancelled from its start to
 * its end (its first day to midnight, its last day from midnight, the middle days all day); a task or a routine from
 * the time it is placed at for its « Durée » (placed at its « jusqu’à » alone: its « Durée » up to it; none: a line
 * with no length, nothing busy); a delivery nothing.
 * @param {MyDayItem} item Item.
 * @param {Placement} placement Its place.
 * @param {string} day Day shown.
 * @returns {DayInterval | null} Minutes; null: none.
 */
function busyOf(item: MyDayItem, placement: Placement, day: string): DayInterval | null {
  if (item.kind === 'event') {
    if (item.free || item.cancelled || item.allDay) return null;
    const startDate = item.startDate ?? day;
    const endDate = item.endDate ?? startDate;
    const start = startDate < day ? 0 : item.time?.start ? timeToMinutes(item.time.start) : 0;
    const end = endDate > day ? DAY_MINUTES : item.time?.end ? timeToMinutes(item.time.end) : start;
    return end > start ? { start, end } : null;
  }
  if ((item.kind !== 'task' && item.kind !== 'routine') || placement.block !== 'hour' || !item.duration || !placement.time) return null;
  const at = timeToMinutes(placement.time);
  // Placed at its « jusqu’à » alone: its « Durée » up to it.
  if (!item.time?.start && item.time?.end && placement.time === item.time.end && !placement.window) return { start: Math.max(0, at - item.duration), end: at };
  return { start: at, end: Math.min(DAY_MINUTES, at + item.duration) };
}

/**
 * Order of the items to place in the free zones: priority (none last), late first, due day closest first (none last),
 * then as given.
 * @param {Entry<MyDayItem>} a Item placed.
 * @param {Entry<MyDayItem>} b Item placed.
 * @returns {number} Comparison.
 */
function byUrgency(a: Entry<MyDayItem>, b: Entry<MyDayItem>): number {
  const [x, y] = [a.row.item, b.row.item];
  return (
    (x.priority ?? Number.MAX_SAFE_INTEGER) - (y.priority ?? Number.MAX_SAFE_INTEGER) ||
    Number(!x.late) - Number(!y.late) ||
    (x.dueDate ?? '9999-99-99').localeCompare(y.dueDate ?? '9999-99-99') ||
    a.index - b.index
  );
}

/**
 * Places the items to place in the free zones of the day, in the order of `byUrgency`: each at the start of the first
 * free zone within its windows (none: anywhere) long enough for its « Durée », which it then keeps busy; without
 * « Durée », a line with no length at the start of the first one (nothing kept busy); with no zone long enough, in
 * « Sans place » (`unplaced`).
 * @param {Entry<T>[]} entries Items to place (block `anytime`).
 * @param {DayInterval[]} zones Free zones of the day, in order.
 * @returns {void}
 */
function placeInZones<T extends MyDayItem>(entries: Entry<T>[], zones: DayInterval[]): void {
  let free = zones;
  for (const entry of [...entries].sort(byUrgency)) {
    const { item } = entry.row;
    const windows = noLimit(item.windows ?? null) ? WHOLE_DAY : item.windows!.map(windowMinutes);
    const length = item.duration ?? 0;
    // Each free zone within its windows, in order.
    const spots = free.flatMap((zone) => windows.map((window) => ({ start: Math.max(zone.start, window.start), end: Math.min(zone.end, window.end) })));
    const spot = spots.find((part) => part.end > part.start && part.end - part.start >= length);
    if (!spot) {
      entry.block = 'unplaced';
      continue;
    }
    entry.block = 'hour';
    entry.row.time = minutesToTime(spot.start);
    if (length) free = freeZones(free, [{ start: spot.start, end: spot.start + length }]);
  }
}

/**
 * Order of rows: by time (none first), then kind (`MY_DAY_KINDS`), then as given.
 * @param {{ row: MyDayRow<MyDayItem>, index: number }} a Row and its rank in the items.
 * @param {{ row: MyDayRow<MyDayItem>, index: number }} b Row and its rank.
 * @returns {number} Comparison.
 */
function byTime(a: { row: MyDayRow<MyDayItem>; index: number }, b: { row: MyDayRow<MyDayItem>; index: number }): number {
  return (a.row.time ?? '').localeCompare(b.row.time ?? '') || MY_DAY_KINDS.indexOf(a.row.item.kind) - MY_DAY_KINDS.indexOf(b.row.item.kind) || a.index - b.index;
}

/**
 * Order of rows done or cancelled: done first, in the order they were done (time unknown last), then cancelled.
 * @param {{ row: MyDayRow<MyDayItem>, index: number }} a Row and its rank in the items.
 * @param {{ row: MyDayRow<MyDayItem>, index: number }} b Row and its rank.
 * @returns {number} Comparison.
 */
function byDone(a: { row: MyDayRow<MyDayItem>; index: number }, b: { row: MyDayRow<MyDayItem>; index: number }): number {
  return Number(!a.row.item.done) - Number(!b.row.item.done) || (a.row.time ?? '99:99').localeCompare(b.row.time ?? '99:99') || a.index - b.index;
}

/**
 * Whether an item is done or cancelled, apart from the others (an event cancelled stays at its place).
 * @param {MyDayItem} item Item.
 * @returns {boolean} Finished.
 */
function finished(item: MyDayItem): boolean {
  return Boolean(item.done) || (Boolean(item.cancelled) && item.kind !== 'event');
}

/**
 * Parent of each item, a loop in the parents cut (an item its own ancestor has none).
 * @param {ReadonlyMap<string, T>} byKey Items, by key.
 * @returns {Map<string, T>} Parent, by key of the item.
 */
function parentsOf<T extends MyDayItem>(byKey: ReadonlyMap<string, T>): Map<string, T> {
  const parents = new Map<string, T>();
  for (const item of byKey.values()) {
    const parent = item.parentKey ? byKey.get(item.parentKey) : undefined;
    if (!parent) continue;
    // Up the parents: back to the item itself, a loop.
    const seen = new Set([item.key]);
    let up: T | undefined = parent;
    while (up && !seen.has(up.key)) {
      seen.add(up.key);
      up = up.parentKey ? byKey.get(up.parentKey) : undefined;
    }
    if (!up) parents.set(item.key, parent);
  }
  return parents;
}

/**
 * Rows of a list (an hour, a block, the items under an event) as a tree: each under its parent, its own row when it is
 * in the list, else a parent row there (`context`, its own row elsewhere or not in the day), placed where its first
 * item is, and so on up to the top; the others in the order given.
 * @param {MyDayRow<T>[]} rows Rows, in order.
 * @param {ReadonlyMap<string, T>} parents Parent of each item (`parentsOf`).
 * @returns {MyDayRow<T>[]} Rows at the top, the others under them.
 */
function nest<T extends MyDayItem>(rows: MyDayRow<T>[], parents: ReadonlyMap<string, T>): MyDayRow<T>[] {
  const present = new Map(rows.map((row) => [row.item.key, row]));
  const shown = new Map<string, MyDayRow<T>>();
  const top: MyDayRow<T>[] = [];
  /**
   * Puts a row under its parent (its parent row made once), or at the top.
   * @param {MyDayRow<T>} row Row.
   * @returns {void}
   */
  const attach = (row: MyDayRow<T>): void => {
    const parent = parents.get(row.item.key);
    if (!parent) {
      top.push(row);
      return;
    }
    let node = present.get(parent.key) ?? shown.get(parent.key);
    if (!node) {
      node = { item: parent, time: null, part: null, window: null, otherWindows: [], context: true, children: [] };
      shown.set(parent.key, node);
      attach(node);
    }
    node.children.push(row);
  };
  for (const row of rows) attach(row);
  return top;
}

/**
 * « Ma journée » of a day in blocks (pure: the items, already chosen, are only placed):
 * - head: what lasts all day: éphémérides, events of the whole day and the middle days of an event over several days
 *   (its first day at its start, its last day at its end), birthdays; and the slots of the whole day (`daySlots`);
 * - hours: an item at fixed hours (an event, a moment of a routine with hours, a task with « Horaires », a delivery)
 *   at its time (a time « jusqu’à » alone: at it), cut by slots in one of its windows: the next one still to come today
 *   (one under way at the time of now; the last one once all are past), the first one another day, its other windows
 *   told with it; the others (« N’importe quand », and today the late ones) in the free zones of the day
 *   (`placeInZones`): the time out of the slots « Indisponible » (`open`) and of the items at fixed hours (an event
 *   « Occupé(e) », a task or a routine for its « Durée »), from now on today; only the hours with a row or a slot
 *   (a slot of the whole day only greys them when « Indisponible »), and the hour of now today;
 * - « Sans place »: those with no free zone long enough (nothing hidden);
 * - at the bottom: those done, in the order they were done, then those cancelled (an event cancelled stays at its
 *   place); those with no window that day are left out (done or cancelled that day, they stay at the bottom);
 * - an item linked to an event shown that day is under that event (the first of its linked events shown), nowhere
 *   else; one to place takes no free zone but the time of the first of its linked events, shown or hidden alike, its
 *   « Durée » busy from there;
 * - in each hour (and each block, under each event), an item is under its parent (`parentKey`), shown there as the
 *   head of its items of that hour (`context`) when its own row is elsewhere or it is not in the day (`parentOnly`):
 *   a parent is shown at each hour where it has items;
 * - the items hidden by the settings (`hidden`) are placed all the same (they keep their hours and their free zone),
 *   then left out; a hidden one may still head its items shown, as their parent.
 * @param {readonly T[]} items Items of the day.
 * @param {MyDayOptions<S>} options Day shown, now, slots of the day, time out of the slots « Indisponible ».
 * @returns {MyDayLayout<T, S>} Blocks.
 */
export function myDayRows<T extends MyDayItem, S extends MyDaySlot = MyDaySlot>(items: readonly T[], { day, now, slots = [], open = WHOLE_DAY }: MyDayOptions<S>): MyDayLayout<T, S> {
  const { date: today, time: nowTime } = parisParts(now);
  const byKey = new Map(items.map((item) => [item.key, item]));
  const parents = parentsOf(byKey);
  const placed: (Entry<T> & { placement: Placement })[] = items.flatMap((item, index) => {
    if (item.parentOnly) return [];
    const placement = placementOf(item, day, today, nowTime);
    if (!placement) return [];
    const { block, ...rest } = placement;
    return [{ block, index, placement, row: { item, ...rest, context: false, children: [] } as MyDayRow<T> }];
  });
  const events = new Map(placed.filter(({ row }) => row.item.kind === 'event' && !row.item.hidden).map((entry) => [entry.row.item.key, entry]));
  /**
   * Event shown that day an item is linked to: the first of its linked events, in the order it gives them.
   * @param {T} item Item.
   * @returns {(typeof placed)[number] | undefined} Event.
   */
  const eventOf = (item: T) => (item.kind === 'event' ? undefined : (item.eventKeys ?? []).map((key) => events.get(key)).find(Boolean));
  // Linked to an event of the day, shown or hidden alike (the settings never change where the others go): no free zone,
  // at the time of the first of its events, keeping its « Durée » busy from there; one linked to hidden events only is
  // shown on its own there.
  const allEvents = new Map(placed.filter(({ row }) => row.item.kind === 'event').map((entry) => [entry.row.item.key, entry]));
  const linked = new Set<(typeof placed)[number]>();
  for (const entry of placed) {
    const event = entry.row.item.kind === 'event' ? undefined : (entry.row.item.eventKeys ?? []).map((key) => allEvents.get(key)).find(Boolean);
    if (!event) continue;
    linked.add(entry);
    if (entry.block === 'anytime') {
      entry.block = event.block === 'hour' ? 'hour' : 'header';
      entry.row.time = event.row.time;
    }
  }
  // Free zones: out of the slots « Indisponible » and of what is at fixed hours, from now on today.
  // Read from where each one is now (one linked to an event moved to its time).
  const busy = placed.flatMap((entry) => (entry.block === 'finished' ? [] : (busyOf(entry.row.item, { ...entry.placement, block: entry.block, time: entry.row.time }, day) ?? [])));
  const from = day === today ? timeToMinutes(nowTime) : 0;
  placeInZones(
    placed.filter((entry) => entry.block === 'anytime' && !linked.has(entry)),
    freeZones(open, busy, from),
  );
  const own = placed.filter((entry) => {
    if (entry.row.item.hidden) return false;
    const event = eventOf(entry.row.item);
    if (event) event.row.children.push(entry.row);
    return !event;
  });
  const indexOf = new Map(placed.map(({ row, index }) => [row, index]));
  // Linked items in the order of the day, those done or cancelled last, each under its parent.
  for (const { row } of events.values()) {
    if (!row.children.length) continue;
    const ranked = row.children.map((child) => ({ row: child, index: indexOf.get(child) ?? 0 }));
    row.children = nest([...ranked.filter(({ row }) => !finished(row.item)).sort(byTime), ...ranked.filter(({ row }) => finished(row.item)).sort(byDone)].map(({ row }) => row), parents);
  }
  /**
   * Entries of a block (those under an event left out).
   * @param {Block} block Block.
   * @returns {typeof own} Entries.
   */
  const of = (block: Block) => own.filter((entry) => entry.block === block);
  const rowsAt = new Map<number, MyDayRow<T>[]>();
  for (const entry of of('hour').sort(byTime)) {
    // A time of 24:00 (a « jusqu’à » at midnight) in the last hour.
    const hour = Math.min(23, hourOf(entry.row.time ?? '00:00'));
    rowsAt.set(hour, [...(rowsAt.get(hour) ?? []), entry.row]);
  }
  const hours: MyDayHour<T, S>[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const met = slots.filter((slot) => {
      const { start, end } = slotSpan(slot);
      return start < hourStart(hour + 1) && end > hourStart(hour);
    });
    const current = day === today && hourOf(nowTime) === hour;
    const rows = nest(rowsAt.get(hour) ?? [], parents);
    // A slot of the whole day is at the head of the day: it neither shows the hours nor names itself in them.
    const own = met.filter((slot) => !wholeDay(slot));
    if (rows.length || own.length || current) hours.push({ hour, current, slots: own, unavailable: met.some((slot) => slot.unavailable), rows });
  }
  const header = of('header').sort((a, b) => MY_DAY_KINDS.indexOf(a.row.item.kind) - MY_DAY_KINDS.indexOf(b.row.item.kind) || a.index - b.index);
  return {
    header: nest(
      header.map(({ row }) => row),
      parents,
    ),
    daySlots: slots.filter(wholeDay),
    hours,
    unplaced: nest(
      of('unplaced')
        .sort(byUrgency)
        .map(({ row }) => row),
      parents,
    ),
    finished: nest(
      of('finished')
        .sort(byDone)
        .map(({ row }) => row),
      parents,
    ),
  };
}
