import type { DayBlockItem, DayEvent, DayInterval, PeriodContext, PeriodTask } from '../../src/calendar/day-blocks';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import { addDays } from '../../src/dates/days';
import { DAY, ME, daily, event, item } from './day-items';

/** Routines (on their day) and tasks of a period, and what they are placed around. */
export interface PeriodFixture {
  entries: { day: string; item: DayBlockItem }[];
  context: PeriodContext;
  tasks: PeriodTask[];
}

/** Days of the period of a fixture: the day before today, then 60 days ahead. */
export const PERIOD_DAYS = 62;

/**
 * Seeded pseudo-random numbers (mulberry32): the same fixture on every run.
 * @param {number} seed Seed.
 * @returns {() => number} Next number, in [0, 1).
 */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A busy week: 40 routines of 20 minutes a day, each in a range of 4 h 30 (07:00, 12:00 or 17:00), and tasks without
 * range open over 14 days each, all of the same length; now: 10:00 on the second day.
 * @param {number} taskCount Tasks.
 * @param {number} taskMinutes « Durée » of each task.
 * @returns {PeriodFixture} Fixture.
 */
export function busyFixture(taskCount: number, taskMinutes: number): PeriodFixture {
  const days = Array.from({ length: PERIOD_DAYS }, (_, index) => addDays(DAY, index));
  const starts = [7 * 60, 12 * 60, 17 * 60];
  const entries = days.flatMap((day) =>
    Array.from({ length: 40 }, (_, index) => {
      const start = starts[index % 3];
      return { day, item: item(`r${index}:${day}`, { kind: 'routine', itemId: `r${index}`, duration: 20, windows: [{ start, end: start + 270 }], position: index }) };
    }),
  );
  const tasks = Array.from({ length: taskCount }, (_, index): PeriodTask => {
    const first = 1 + (index % (PERIOD_DAYS - 14));
    return {
      item: item(`t${index}`, { duration: taskMinutes, priority: index % 4, position: index }),
      days: days.slice(first, first + 14).map((day) => ({ day, windows: null })),
      due: true,
    };
  });
  return { entries, tasks, context: { meId: ME, events: [], slotsOn: scheduleSlotsOn([]), now: { day: days[1], minute: 10 * 60 } } };
}

/**
 * A random fixture over some days: routines with or without « Durée », ranges over one window or several, nights past
 * midnight, moments placed by hand, travel (within the range or not), dependencies between routines and tasks (loops
 * too), priorities, items of others, events « Occupé(e) » (some about a task or a routine, some all day), slots
 * « Indisponible », tasks with or without « Durée », range or « Échéance », and now.
 * @param {number} seed Seed.
 * @param {number} [dayCount] Days. Optional. Default = 6.
 * @returns {PeriodFixture} Fixture.
 */
export function randomFixture(seed: number, dayCount = 6): PeriodFixture {
  const random = seeded(seed);
  /**
   * Random whole number.
   * @param {number} below Upper bound (excluded).
   * @returns {number} Number.
   */
  const int = (below: number) => Math.floor(random() * below);
  /**
   * Random choice of a list.
   * @param {readonly T[]} list List.
   * @returns {T} One of it.
   */
  const pick = <T>(list: readonly T[]): T => list[int(list.length)];
  /**
   * Random window, on the quarter hour, sometimes a night past midnight; half of them common ones (items sharing a range).
   * @returns {DayInterval} Window.
   */
  const window = (): DayInterval => {
    if (random() < 0.5) return pick([{ start: 540, end: 720 }, { start: 840, end: 1080 }, { start: 1320, end: 1800 }]);
    const start = int(88) * 15 + 120;
    const end = random() < 0.1 ? 1440 + int(32) * 15 : Math.min(1440, start + 15 + int(24) * 15);
    return { start, end };
  };
  /**
   * Random range: none, one window or several (in order, not overlapping).
   * @param {number} noneOdds Odds of none.
   * @returns {DayInterval[] | null} Range.
   */
  const ranges = (noneOdds: number): DayInterval[] | null => {
    if (random() < noneOdds) return null;
    const count = 1 + (random() < 0.3 ? int(3) : 0);
    const list = Array.from({ length: count }, window).sort((a, b) => a.start - b.start);
    return list.filter((each, index) => index === 0 || each.start >= list[index - 1].end);
  };
  const days = Array.from({ length: dayCount }, (_, index) => addDays(DAY, index));
  const durations = [null, 5, 15, 20, 30, 45, 60, 90, 120, 180, 240];
  const routineIds = Array.from({ length: 4 + int(10) }, (_, index) => `r${index}`);
  const taskIds = Array.from({ length: 3 + int(25) }, (_, index) => `t${index}`);
  const ids = [...routineIds, ...taskIds];
  /**
   * Random dependencies: none mostly.
   * @returns {string[]} Items done before.
   */
  const after = () => (random() < 0.2 ? Array.from({ length: 1 + int(2) }, () => pick(ids)) : []);
  /**
   * Random assignees: mostly « Moi » or nobody.
   * @returns {string[]} Assignees.
   */
  const assignees = () => pick([[], [], [], [ME], ['other'], [ME, 'other']]);
  const routineFields = routineIds.map((itemId) => ({
    itemId,
    priority: random() < 0.5 ? int(4) : null,
    position: int(10),
    after: after(),
    assigneeIds: assignees(),
    travelBefore: random() < 0.2 ? pick([5, 10, 30]) : 0,
    travelAfter: random() < 0.2 ? pick([5, 10, 30]) : 0,
    travelWithin: random() < 0.3,
  }));
  const entries = days.flatMap((day) =>
    routineFields.flatMap((fields) => {
      const count = random() < 0.2 ? 0 : 1 + (random() < 0.2 ? 1 : 0);
      return Array.from({ length: count }, (_, index) => {
        const windows = ranges(0.25);
        const duration = pick(durations) ?? (windows ? null : 30);
        const at = windows && random() < 0.1 ? windows[0].start + int(4) * 15 : null;
        return { day, item: item(`${fields.itemId}:${day}:${index}`, { kind: 'routine', ...fields, duration, windows: windows && windows.slice(0, 1), at }) };
      });
    }),
  );
  const tasks = taskIds.map((itemId, index): PeriodTask => {
    const own = ranges(0.5);
    const duration = own && random() < 0.3 ? null : (pick(durations) ?? (own ? null : 60));
    const first = int(dayCount);
    const span = days.slice(first, first + 1 + int(dayCount));
    return {
      item: item(itemId, { duration, priority: random() < 0.5 ? int(4) : null, position: index % 7, after: after(), assigneeIds: assignees() }),
      days: span.map((day) => ({ day, windows: own && random() < 0.15 ? own.slice(1) : own })),
      due: random() < 0.7,
    };
  });
  const events: DayEvent[] = days.flatMap((day) =>
    Array.from({ length: int(4) }, () => {
      const { start } = window();
      const from = Math.min(start, 22 * 60);
      const shift = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      const base = event(shift(from), shift(Math.min(from + 15 + int(12) * 15, 23 * 60 + 45)), {
        taskIds: random() < 0.15 ? [pick(taskIds)] : [],
        routineLinks: random() < 0.1 ? [{ routineId: pick(routineIds), date: day }] : [],
        busy: random() < 0.9,
        contributorIds: random() < 0.15 ? ['other'] : [],
      });
      const moved = (value: string | Date) => String(value).replace(DAY, day);
      return {
        ...base,
        ...(random() < 0.05 && { allDay: true }),
        startDate: day,
        endDate: day,
        start: moved(base.start),
        end: moved(base.end),
        travelBefore: random() < 0.2 ? 15 : 0,
        travelAfter: random() < 0.2 ? 15 : 0,
      };
    }),
  );
  const rules = random() < 0.3 ? [daily('sleep', [['00:00', pick(['06:00', '07:00', '08:00'])]], { unavailable: true })] : [];
  const now = random() < 0.6 ? { day: pick(days), minute: int(96) * 15 } : undefined;
  return { entries, tasks, context: { meId: ME, events, slotsOn: scheduleSlotsOn(rules), now } };
}
