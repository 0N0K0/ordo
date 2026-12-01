import type { DayBlockItem, DayInterval } from '../../src/calendar/day-blocks';
import type { BusyEvent } from '../../src/calendar/event-busy';
import type { WorkScheduleRule } from '../../src/calendar/work-schedules';
import { minutesToTime, timeToMinutes } from '../../src/dates/times';
import { schedule, scheduleCase } from './schedules';

export const ME = 'me';
/** A Monday in winter (Paris = UTC+1). */
export const DAY = '2026-11-23';

/**
 * Daily schedule with some hours.
 * @param {string} id Id.
 * @param {[string, string][]} ranges Hours.
 * @param {Partial<WorkScheduleRule>} [other] Other fields. Optional.
 * @returns {WorkScheduleRule} Schedule.
 */
export const daily = (id: string, ranges: [string, string][], other: Partial<WorkScheduleRule> = {}): WorkScheduleRule =>
  schedule([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: ranges.map(([start, end]) => ({ start, end })) } })], { id, ...other });

/**
 * Range from HH:MM to HH:MM.
 * @param {string} from Start.
 * @param {string} to End.
 * @returns {DayInterval} Interval.
 */
export const range = (from: string, to: string): DayInterval => ({ start: timeToMinutes(from), end: timeToMinutes(to) });

/**
 * Item of a test: a task of mine, without « Durée », range, priority nor dependency.
 * @param {string} key Key (and id).
 * @param {Partial<DayBlockItem>} fields Fields changed.
 * @returns {DayBlockItem} Item.
 */
export const item = (key: string, fields: Partial<DayBlockItem> = {}): DayBlockItem => ({
  key,
  kind: 'task',
  itemId: key,
  assigneeIds: [],
  duration: null,
  windows: null,
  priority: null,
  position: 0,
  after: [],
  ...fields,
});

/**
 * Timed event of a test on DAY, Paris times, « Occupé(e) », with nobody (« Moi »).
 * @param {string} from Start (HH:MM, Paris).
 * @param {string} to End.
 * @param {Partial<BusyEvent>} [fields] Fields changed. Optional.
 * @returns {BusyEvent} Event.
 */
export const event = (from: string, to: string, fields: Partial<BusyEvent> = {}): BusyEvent => ({
  label: 'Réunion',
  allDay: false,
  startDate: DAY,
  endDate: DAY,
  start: `${DAY}T${minutesToTime(timeToMinutes(from) - 60)}:00.000Z`,
  end: `${DAY}T${minutesToTime(timeToMinutes(to) - 60)}:00.000Z`,
  contributorIds: [],
  taskIds: [],
  calledOff: false,
  busy: true,
  ...fields,
});
