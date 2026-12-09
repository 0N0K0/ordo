import { DEFAULT_RECURRENCE, momentsDone, parisInstant, parseDay, scheduleSlotsOn, type WorkScheduleRule } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { dayMoments, ruleSpans, type RoutineTiming, type ScheduleContext } from '../src/services/routines/routine-occurrences';
import { occurrenceEndOf, occurrencesBetween, occurrencesOf, slotsOf, slotsOnDay } from '../src/services/routines/routines';

// A routine done twice a day, at lunch and at dinner (`docs/business-rules/activities/routines.md`, « Occurrence »,
// « Occurrence en cours et suivante », « Moments d'une occurrence »): several cases due the same day add up, each moment
// going by its own case's condition; an « Ouverture » overlapping a daily rule keeps today current.

/** Wednesday 2026-12-09, 08:57 Paris time: lunch and dinner still to come today. */
const NOW = new Date('2026-12-09T07:57:00Z');
const TODAY = '2026-12-09';

/**
 * Schedule every day at some hours.
 * @param {string} id Id.
 * @param {string} start Start (HH:MM).
 * @param {string} end End (HH:MM).
 * @returns {WorkScheduleRule} Schedule.
 */
const daily = (id: string, start: string, end: string): WorkScheduleRule => ({
  id,
  label: id,
  startDate: '2026-01-01',
  endDate: null,
  cases: [{ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, times: { allDay: false, ranges: [{ start, end }] } }],
  exceptions: [],
});
const SCHEDULES: ScheduleContext = { slotsOn: scheduleSlotsOn([daily('lunch', '12:00', '14:00'), daily('dinner', '19:00', '21:00')]) };

/**
 * Condition on one schedule.
 * @param {string} id Schedule.
 * @returns {object} Condition.
 */
const on = (id: string) => ({ type: 'group', id: 'root', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'schedules', operator: 'in', value: [id] }] });

/**
 * Case on one schedule, one moment any time.
 * @param {string} id Schedule.
 * @param {object} [recurrence] Its rule. Optional. Default = every day.
 * @returns {object} Case.
 */
const mealCase = (id: string, recurrence: object = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }) => ({
  from: null,
  condition: on(id),
  recurrence,
  slots: [{ fromTime: null, dueTime: null, optional: false }],
  opens: null,
});

/** Every day, two moments any time, on the slots « déjeuner » or « dîner ». */
const MEALS: RoutineTiming = {
  startDate: new Date('2026-11-01T00:00:00Z'),
  recurrence: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' },
  cases: [],
  exceptions: [],
  fromTime: null,
  dueTime: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: on('lunch'),
  opensOn: null,
  moments: [{ fromTime: null, dueTime: null, optional: false }],
};

/** Every day, a case on « déjeuner », a case on « dîner »: the user's routine. */
const TWO_CASES: RoutineTiming = { ...MEALS, slotCondition: null, moments: [], cases: [mealCase('lunch'), mealCase('dinner')] };

/**
 * Moments of an occurrence with their windows.
 * @param {RoutineTiming} routine Routine.
 * @param {string} date Occurrence.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = lunch and dinner.
 * @returns {{ moment: number, windows: unknown[] }[]} Moments.
 */
const moments = (routine: RoutineTiming, date: string, schedules: ScheduleContext = SCHEDULES) => slotsOf(routine, date, schedules).map(({ moment, windows }) => ({ moment, windows }));

describe('two cases due the same day add up', () => {
  it('the occurrence of the day has the lunch moment (rank 0) then the dinner one (rank 1), each in its own slot', () => {
    expect(moments(TWO_CASES, TODAY)).toEqual([
      { moment: 0, windows: [{ fromTime: '12:00', dueTime: '14:00' }] },
      { moment: 1, windows: [{ fromTime: '19:00', dueTime: '21:00' }] },
    ]);
  });

  it('one occurrence per day, current today; late only once the dinner window is over', () => {
    expect(occurrencesOf(TWO_CASES, NOW, SCHEDULES)).toEqual({ current: TODAY, next: '2026-12-10' });
    expect(occurrencesBetween(TWO_CASES, '2026-12-08', '2026-12-10', SCHEDULES)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
    expect(occurrenceEndOf(TWO_CASES, TODAY, SCHEDULES).lateFrom).toEqual(parisInstant(TODAY, '21:00'));
  });

  it('done only once both moments are ticked; the dinner one alone is ticked at its rank', () => {
    const slots = slotsOf(TWO_CASES, TODAY, SCHEDULES);
    expect(momentsDone(slots, (index) => index === 0)).toBe(false);
    expect(momentsDone(slots, (index) => index === 1)).toBe(false);
    expect(momentsDone(slots, () => true)).toBe(true);
    // Dinner ticked: still listed that day (lunch to do), each at its rank.
    const ticked = slots.map((slot) => ({ ...slot, done: slot.moment === 1 }));
    expect(slotsOnDay(TWO_CASES, TODAY, TODAY, ticked, SCHEDULES).map(({ moment, done }) => ({ moment, done }))).toEqual([
      { moment: 0, done: false },
      { moment: 1, done: true },
    ]);
  });

  it('a case on some days only: the weekly dinner case adds its moment on its weekday alone, the lunch one keeps rank 0', () => {
    const wednesdayDinner: RoutineTiming = { ...TWO_CASES, cases: [mealCase('lunch'), mealCase('dinner', { ...DEFAULT_RECURRENCE, weekdays: [3] })] };
    expect(moments(wednesdayDinner, TODAY).map(({ moment }) => moment)).toEqual([0, 1]);
    expect(moments(wednesdayDinner, '2026-12-10')).toEqual([{ moment: 0, windows: [{ fromTime: '12:00', dueTime: '14:00' }] }]);
    // Its first case second: the weekly one is first on Wednesdays (its order kept), the daily one alone on Thursday.
    const dinnerFirst: RoutineTiming = { ...TWO_CASES, cases: [mealCase('dinner', { ...DEFAULT_RECURRENCE, weekdays: [3] }), mealCase('lunch')] };
    expect(moments(dinnerFirst, TODAY).map(({ windows }) => windows)).toEqual([[{ fromTime: '19:00', dueTime: '21:00' }], [{ fromTime: '12:00', dueTime: '14:00' }]]);
  });

  it('one case with no slot that day leaves the other case due: its own moment still to do', () => {
    const noDinner: ScheduleContext = { slotsOn: scheduleSlotsOn([daily('lunch', '12:00', '14:00')]) };
    expect(ruleSpans(TWO_CASES, TODAY, TODAY, noDinner).map((span) => span.end)).toEqual([TODAY]);
    expect(moments(TWO_CASES, TODAY, noDinner)).toEqual([
      { moment: 0, windows: [{ fromTime: '12:00', dueTime: '14:00' }] },
      { moment: 1, windows: [] },
    ]);
  });

  it('moved to another day, the occurrence keeps the moments of both cases, at their ranks, each in its slot', () => {
    const moved: RoutineTiming = { ...TWO_CASES, exceptions: [{ date: TODAY, kind: 'MOVED', startDate: '2026-12-11', times: null, apart: true }] };
    expect(moments(moved, TODAY)).toEqual([
      { moment: 0, windows: [{ fromTime: '12:00', dueTime: '14:00' }] },
      { moment: 1, windows: [{ fromTime: '19:00', dueTime: '21:00' }] },
    ]);
    // Its exception changing the dinner hours: rank 1.
    const changed: RoutineTiming = { ...TWO_CASES, exceptions: [{ date: TODAY, kind: 'MOVED', startDate: null, times: [null, { fromTime: '20:00', dueTime: '20:30' }] }] };
    expect(slotsOf(changed, TODAY, SCHEDULES).map(({ fromTime, dueTime }) => [fromTime, dueTime])).toEqual([
      ['12:00', '14:00'],
      ['20:00', '20:30'],
    ]);
  });
});

describe('current occurrence of a daily routine on the lunch slot, nothing ticked', () => {
  it('without « Ouverture »: today', () => {
    expect(occurrencesOf(MEALS, NOW, SCHEDULES)).toEqual({ current: TODAY, next: '2026-12-10' });
  });

  it('the slots of the condition given as former schedules (`scheduleIds`): today', () => {
    expect(occurrencesOf({ ...MEALS, slotCondition: null, scheduleIds: ['lunch', 'dinner'] }, NOW, SCHEDULES).current).toBe(TODAY);
  });

  it('opened the day before (« Ouverture » 1 jour avant, overlapping a daily rule): today, tomorrow next', () => {
    expect(occurrencesOf({ ...MEALS, opensOn: { mode: 'BEFORE', days: 1 } }, NOW, SCHEDULES)).toEqual({ current: TODAY, next: '2026-12-10' });
  });
});

describe('sub-routine with its own daily rule under a weekly parent', () => {
  /** Parent: every Sunday, one moment any time, no condition. */
  const PARENT = { ...MEALS, id: 'parent', parentId: null, inheritedFields: [], recurrence: { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [7] }, slotCondition: null };

  /**
   * Current occurrence of the sub-routine, its parent with some changes, inheriting some fields.
   * @param {object} parent Changes of the parent.
   * @param {string[]} inherited Fields the sub-routine inherits.
   * @returns {{ current: string | null, next: string | null }} Occurrences.
   */
  const heirOccurrences = (parent: object, inherited: string[]) => {
    const heir = { ...MEALS, id: 'heir', parentId: 'parent', inheritedFields: inherited };
    const context = { ...SCHEDULES, routines: new Map<string, unknown>([['parent', { ...PARENT, ...parent }], ['heir', heir]]) } as unknown as ScheduleContext;
    return occurrencesOf(heir, NOW, context);
  };

  it('inheriting nothing of its « quand »: today', () => {
    expect(heirOccurrences({ opensOn: { mode: 'BEFORE', days: 1 } }, []).current).toBe(TODAY);
  });

  it('inheriting the « Ouverture » of its parent (1 jour avant): today, not tomorrow', () => {
    expect(heirOccurrences({ opensOn: { mode: 'BEFORE', days: 1 } }, ['OPENS_ON'])).toEqual({ current: TODAY, next: '2026-12-10' });
  });
});

describe('sub-routine with the two cases under a daily parent', () => {
  const PARENT = { ...MEALS, id: 'parent', parentId: null, inheritedFields: [], slotCondition: null };
  const HEIR = { ...TWO_CASES, id: 'heir', parentId: 'parent', inheritedFields: ['OPENS_ON', 'EXCEPTIONS'] };
  const CONTEXT = { ...SCHEDULES, routines: new Map<string, unknown>([['parent', PARENT], ['heir', HEIR]]) } as unknown as ScheduleContext;

  it('today is current, with both moments', () => {
    expect(occurrencesOf(HEIR, NOW, CONTEXT)).toEqual({ current: TODAY, next: '2026-12-10' });
    expect(occurrencesOf({ ...HEIR, checks: [] }, NOW, CONTEXT).current).toBe(TODAY);
    expect(moments(HEIR, TODAY, CONTEXT).map(({ moment }) => moment)).toEqual([0, 1]);
  });

  it('lunch ticked: today stays current until dinner is ticked too', () => {
    const lunchTicked = { ...HEIR, checks: [{ date: parseDay(TODAY), slot: 0 }] };
    expect(occurrencesOf(lunchTicked, NOW, CONTEXT).current).toBe(TODAY);
  });
});

describe('two cases due the same day with their own « Ouverture »', () => {
  /** Sunday 13 December 2026. */
  const SUNDAY = '2026-12-13';
  /**
   * Case every Sunday, one moment any time.
   * @param {object | null} opens Its « Ouverture ».
   * @returns {object} Case.
   */
  const sundays = (opens: object | null) => ({ from: null, condition: null, recurrence: { ...DEFAULT_RECURRENCE, weekdays: [7] }, slots: [{ fromTime: null, dueTime: null, optional: false }], opens });
  /** A: every Sunday, opened 3 days before (from Thursday); B: every Sunday, from its day only. */
  const OPENED: RoutineTiming = { ...TWO_CASES, cases: [sundays({ mode: 'BEFORE', days: 3 }), sundays(null)] };
  const NONE: ScheduleContext = { slotsOn: () => [] };

  it('the occurrence opens Thursday with A; B is not doable before its own day', () => {
    expect(ruleSpans(OPENED, SUNDAY, SUNDAY, NONE).map(({ start, end }) => [start, end])).toEqual([['2026-12-10', SUNDAY]]);
    expect(dayMoments(OPENED, SUNDAY, '2026-12-10', NONE).map(({ moment }) => moment)).toEqual([0]);
    expect(dayMoments(OPENED, SUNDAY, SUNDAY, NONE).map(({ moment }) => moment)).toEqual([0, 1]);
  });
});

describe('a case of a night with a case of a lunch, every day', () => {
  /**
   * Daily case with one moment, no condition.
   * @param {object} moment Moment.
   * @returns {object} Case.
   */
  const dailyCase = (moment: object) => ({ from: null, condition: null, recurrence: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, slots: [{ optional: false, ...moment }], opens: null });
  const NIGHT_AND_LUNCH: RoutineTiming = { ...TWO_CASES, cases: [dailyCase({ fromTime: '22:00', dueTime: '06:00', minutes: 480 }), dailyCase({ fromTime: '12:00', dueTime: '14:00' })] };
  const NONE: ScheduleContext = { slotsOn: () => [] };
  const SUNDAY = '2026-12-13';
  const MONDAY = '2026-12-14';

  it('the occurrence of Sunday is late at the end of its night, Monday 06:00 (its lunch is not doable Monday)', () => {
    expect(occurrenceEndOf(NIGHT_AND_LUNCH, SUNDAY, NONE).lateFrom).toEqual(parisInstant(MONDAY, '06:00'));
  });

  it('Monday shows the end of the night of Sunday alone', () => {
    const slots = slotsOf(NIGHT_AND_LUNCH, SUNDAY, NONE).map((slot) => ({ ...slot, done: false }));
    expect(slotsOnDay(NIGHT_AND_LUNCH, SUNDAY, MONDAY, slots, NONE).map(({ moment, windows }) => ({ moment, windows }))).toEqual([
      { moment: 0, windows: [{ fromTime: null, dueTime: '06:00', carried: true }] },
      { moment: 1, windows: [] },
    ]);
  });
});
