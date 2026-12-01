import { sumOf } from '../core/collections';
import { DAY_MINUTES } from '../dates/time-slot';
import { eventInterval, freeWindows, type DayBlock } from './day-blocks';
import { keepsBusy, type BusyEvent } from './event-busy';
import type { SlotsOn } from './slot-conditions';

/** Event occurrence as far as the busy time of a day goes: being busy, and its travel. */
export interface LoadEvent extends BusyEvent {
  /** Minutes to go there and to come back (a timed event). Optional. Default = 0. */
  travelBefore?: number;
  travelAfter?: number;
}

/** How overloaded a day is: more busy time than its hours available (`warning`), or than 24 hours (`error`). */
export type DayLoadLevel = 'warning' | 'error';

/** Busy time of a day for « Moi », its hours available, and how overloaded it is. */
export interface DayLoad {
  /** Busy minutes: the events « Occupé(e) » and the blocks of the routines and tasks, travel included. */
  busy: number;
  /** Minutes available: 24 hours less the slots « Indisponible » that day. */
  available: number;
  /** Overloaded; null: not. */
  level: DayLoadLevel | null;
}

/** What the busy time of a day is read from. */
export interface DayLoadContext {
  /** Day (YYYY-MM-DD, Paris). */
  day: string;
  /** « Moi »: the events where I am, or with nobody. */
  meId: string | null;
  /** Event occurrences around the day. */
  events: readonly LoadEvent[];
  /** Slots of the schedules on a day: the slots « Indisponible » are not available. */
  slotsOn: SlotsOn;
}

/**
 * Minutes of a day out of its slots « Indisponible » (the night, for instance): 24 hours without any.
 * @param {SlotsOn} slotsOn Slots of the schedules on a day.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {number} Minutes.
 */
export function availableMinutes(slotsOn: SlotsOn, day: string): number {
  return sumOf(freeWindows(slotsOn, day), (window) => Math.max(0, window.end - window.start));
}

/**
 * Minutes of an event within a day: its part of that day (`eventInterval`; an all-day one: the whole day), its travel
 * around a timed one.
 * @param {LoadEvent} event Event occurrence.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {number} Minutes.
 */
function eventMinutesOn(event: LoadEvent, day: string): number {
  const { start, end } = eventInterval(event, day);
  const travel = event.allDay ? { before: 0, after: 0 } : { before: event.travelBefore ?? 0, after: event.travelAfter ?? 0 };
  return Math.max(0, Math.min(end + travel.after, DAY_MINUTES) - Math.max(start - travel.before, 0));
}

/**
 * Busy time of a day for « Moi » and how overloaded it is: the events « Occupé(e) » where I am or with nobody
 * (`keepsBusy`: neither cancelled, nor free; none without « Moi »), their part of that day with their travel, added up even when they
 * overlap; plus the blocks of the routines and tasks of the day (`dayBlocks`: those with a « Durée » for it, those
 * without « Durée » with a range for the free time they take in it, 5 minutes at least; none for those without
 * either), each from its way there to its way back, whole on its day. Overloaded past the hours available
 * (`warning`: 24 hours less the slots « Indisponible »), past 24 hours (`error`).
 * @param {Iterable<DayBlock>} blocks Blocks of the day (`dayBlocks`).
 * @param {DayLoadContext} context Day, « Moi », events, slots.
 * @returns {DayLoad} Busy time, hours available, level.
 */
export function dayLoad(blocks: Iterable<DayBlock>, { day, meId, events, slotsOn }: DayLoadContext): DayLoad {
  let busy = 0;
  for (const event of events) if (keepsBusy(event, { assigneeIds: [] }, meId, day)) busy += eventMinutesOn(event, day);
  for (const block of blocks) busy += block.back - block.leave;
  const available = availableMinutes(slotsOn, day);
  return { busy, available, level: busy > DAY_MINUTES ? 'error' : busy > available ? 'warning' : null };
}
