import { DEFAULT_RECURRENCE, momentPossible, momentsDone, parisInstant, possibleSlots, routineCountsOn, type RoutineInput } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { dayMoments, ruleSpans, type RoutineTiming, type ScheduleContext } from '../src/services/routines/routine-occurrences';
import { occurrenceEndOf, occurrencesBetween, patchedInput, slotsOf, slotsOnDay, withMomentsInOpening } from '../src/services/routines/routines';

/** No calendar schedule. */
const NONE: ScheduleContext = { slotsOn: () => [] };

/**
 * « Faire les courses » once a week, due on Sunday, opened 4 days before (from Wednesday): moment A the Wednesday
 * 09:00–12:00, moment B the Saturday and the Sunday 14:00–17:00.
 */
const SHOPPING: RoutineTiming = {
  startDate: new Date('2026-11-29T00:00:00Z'),
  recurrence: { ...DEFAULT_RECURRENCE, weekdays: [7] },
  cases: [],
  exceptions: [],
  fromTime: null,
  dueTime: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: null,
  opensOn: { mode: 'BEFORE', days: 4 },
  moments: [
    { fromTime: '09:00', dueTime: '12:00', optional: true, onWeekdays: [3] },
    { fromTime: '14:00', dueTime: '17:00', optional: false, onWeekdays: [6, 7] },
  ],
};
const DUE = '2026-12-06';

describe('moments of a routine on some weekdays of its « Ouverture »', () => {
  it('Wednesday shows A only, Saturday B only: each keeps its number (its ticks)', () => {
    expect(dayMoments(SHOPPING, DUE, '2026-12-02', NONE).map(({ moment, fromTime, dueTime }) => ({ moment, fromTime, dueTime }))).toEqual([{ moment: 0, fromTime: '09:00', dueTime: '12:00' }]);
    expect(dayMoments(SHOPPING, DUE, '2026-12-05', NONE).map(({ moment, fromTime, dueTime }) => ({ moment, fromTime, dueTime }))).toEqual([{ moment: 1, fromTime: '14:00', dueTime: '17:00' }]);
  });

  it('the occurrence has both moments, each at its rank whatever the day: ticks keep their number', () => {
    const slots = slotsOf(SHOPPING, DUE, NONE);
    expect(slots.map(({ moment, fromTime, dueTime, optional }) => ({ moment, fromTime, dueTime, optional }))).toEqual([
      { moment: 0, fromTime: '09:00', dueTime: '12:00', optional: true },
      { moment: 1, fromTime: '14:00', dueTime: '17:00', optional: false },
    ]);
    // A ticked: B still to do; on Saturday, B is listed at its own rank, A (ticked) as it is.
    const ticked = slots.map((slot) => ({ ...slot, done: slot.moment === 0 }));
    const saturday = slotsOnDay(SHOPPING, DUE, '2026-12-05', ticked, NONE);
    expect(saturday.map(({ moment, done, windows }) => ({ moment, done, allowed: windows.length > 0 }))).toEqual([
      { moment: 0, done: true, allowed: true },
      { moment: 1, done: false, allowed: true },
    ]);
    const thursday = slotsOnDay(SHOPPING, DUE, '2026-12-03', slots.map((slot) => ({ ...slot, done: false })), NONE);
    expect(thursday.every((slot) => !slot.windows.length)).toBe(true);
  });

  it('Thursday shows nothing: the occurrence does not count that day', () => {
    expect(dayMoments(SHOPPING, DUE, '2026-12-03', NONE)).toEqual([]);
    const occurrence = { startDate: '2026-12-02', dueDate: DUE, lastDate: DUE, lateFrom: null, cancelled: false };
    const slots = [
      { index: 0, optional: true, windows: [] },
      { index: 1, optional: false, windows: [] },
    ];
    const now = new Date('2026-12-03T10:00:00Z');
    expect(routineCountsOn({ ...occurrence, slots }, '2026-12-03', now)).toBe(false);
    expect(routineCountsOn({ ...occurrence, slots: [slots[0], { ...slots[1], windows: [{ fromTime: '14:00', dueTime: '17:00' }] }] }, '2026-12-03', now)).toBe(true);
  });

  it('the occurrence stays from Wednesday to Sunday, due on Sunday (its last day with a moment)', () => {
    expect(ruleSpans(SHOPPING, '2026-12-01', '2026-12-07', NONE)).toEqual([{ start: '2026-12-02', end: DUE, last: DUE, due: DUE }]);
  });

  it('its real due day is the last day with a moment: B on Saturday alone, due on Saturday', () => {
    const saturday: RoutineTiming = { ...SHOPPING, moments: [{ fromTime: '14:00', dueTime: '17:00', optional: false, onWeekdays: [6] }] };
    expect(ruleSpans(saturday, '2026-12-01', '2026-12-07', NONE)).toEqual([{ start: '2026-12-02', end: DUE, last: DUE, due: '2026-12-05' }]);
  });
});

describe('moments on some weekdays of a routine without « Ouverture »', () => {
  /** Weekly from Monday to Friday: A Monday to Thursday 09:00–12:00, B Friday 13:00–16:00. */
  const WEEKDAYS: RoutineTiming = {
    ...SHOPPING,
    startDate: new Date('2026-11-30T00:00:00Z'),
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1, 2, 3, 4, 5] },
    opensOn: null,
    moments: [
      { fromTime: '09:00', dueTime: '12:00', optional: false, onWeekdays: [1, 2, 3, 4] },
      { fromTime: '13:00', dueTime: '16:00', optional: false, onWeekdays: [5] },
    ],
  };
  /** Daily, one moment on Saturday only. */
  const DAILY_SATURDAY: RoutineTiming = { ...WEEKDAYS, recurrence: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, moments: [{ fromTime: null, dueTime: null, optional: false, onWeekdays: [6] }] };

  /**
   * Moments shown on a day of an occurrence due that day.
   * @param {RoutineTiming} routine Routine.
   * @param {string} day Day.
   * @returns {{ moment: number, fromTime: string | null, dueTime: string | null }[]} Moments.
   */
  const shown = (routine: RoutineTiming, day: string) => dayMoments(routine, day, day, NONE).map(({ moment, fromTime, dueTime }) => ({ moment, fromTime, dueTime }));

  it('Monday shows A only, Friday B only; each counts alone that day', () => {
    expect(shown(WEEKDAYS, '2026-11-30')).toEqual([{ moment: 0, fromTime: '09:00', dueTime: '12:00' }]);
    expect(shown(WEEKDAYS, '2026-12-04')).toEqual([{ moment: 1, fromTime: '13:00', dueTime: '16:00' }]);
    const friday = slotsOf(WEEKDAYS, '2026-12-04', NONE);
    expect(momentsDone(friday, (index) => index === 1)).toBe(true);
    expect(ruleSpans(WEEKDAYS, '2026-11-30', '2026-12-06', NONE).map((span) => span.due)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  });

  it('daily with a moment on Saturday: the other days have no occurrence shown', () => {
    expect(shown(DAILY_SATURDAY, '2026-12-05')).toEqual([{ moment: 0, fromTime: null, dueTime: null }]);
    expect(shown(DAILY_SATURDAY, '2026-12-04')).toEqual([]);
    expect(ruleSpans(DAILY_SATURDAY, '2026-11-30', '2026-12-06', NONE).map((span) => span.due)).toEqual(['2026-12-05']);
  });

  it('without days, each day has its moments as before', () => {
    const plain: RoutineTiming = { ...WEEKDAYS, moments: [{ fromTime: '09:00', dueTime: '12:00', optional: false }] };
    expect(ruleSpans(plain, '2026-11-30', '2026-12-06', NONE)).toHaveLength(5);
    expect(shown(plain, '2026-12-04')).toEqual([{ moment: 0, fromTime: '09:00', dueTime: '12:00' }]);
  });

  it('Friday moved to Saturday shows B there, with its hours or those of its exception; it counts as any occurrence', () => {
    const moved: RoutineTiming = { ...WEEKDAYS, exceptions: [{ date: '2026-12-04', kind: 'MOVED', startDate: '2026-12-05', times: null }] };
    expect(occurrencesBetween(moved, '2026-11-30', '2026-12-06')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05']);
    const slots = slotsOf(moved, '2026-12-05', NONE);
    expect(slots.map(({ moment, fromTime, dueTime, windows }) => ({ moment, fromTime, dueTime, possible: windows.length > 0 }))).toEqual([
      { moment: 0, fromTime: '09:00', dueTime: '12:00', possible: false },
      { moment: 1, fromTime: '13:00', dueTime: '16:00', possible: true },
    ]);
    const saturday = slotsOnDay(moved, '2026-12-05', '2026-12-05', slots.map((slot) => ({ ...slot, done: false })), NONE);
    expect(saturday.filter((slot) => slot.windows.length).map(({ moment, fromTime, dueTime }) => ({ moment, fromTime, dueTime }))).toEqual([{ moment: 1, fromTime: '13:00', dueTime: '16:00' }]);
    expect(momentsDone(slots, (index) => index === 1)).toBe(true);
    expect(momentsDone(slots, () => false)).toBe(false);
    expect(occurrenceEndOf(moved, '2026-12-05', NONE).lateFrom).toEqual(parisInstant('2026-12-05', '16:00'));
    const changed: RoutineTiming = { ...WEEKDAYS, exceptions: [{ date: '2026-12-04', kind: 'MOVED', startDate: '2026-12-05', times: [null, { fromTime: '14:00', dueTime: '15:00' }] }] };
    expect(slotsOf(changed, '2026-12-05', NONE).map(({ moment, fromTime, dueTime, windows }) => ({ moment, fromTime, dueTime, possible: windows.length > 0 }))[1]).toEqual({ moment: 1, fromTime: '14:00', dueTime: '15:00', possible: true });
  });

  it('the days are kept on save: those the rule offers', () => {
    const input = { recurrence: WEEKDAYS.recurrence, opensOn: null, moments: [{ fromTime: null, dueTime: null, optional: false, onWeekdays: [5, 6] }] } as unknown as RoutineInput;
    expect(withMomentsInOpening(input).moments).toEqual([{ fromTime: null, dueTime: null, optional: false, onWeekdays: [5] }]);
  });
});

describe('a weekly rule on Tuesday and Saturday, one moment for each day', () => {
  /** « Toutes les semaines le mardi, le samedi · mar. : 10:00–19:00 ; sam. : 10:00–11:30 », without « Ouverture ». */
  const TUESDAY_SATURDAY: RoutineTiming = {
    ...SHOPPING,
    startDate: new Date('2026-11-30T00:00:00Z'),
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [2, 6] },
    opensOn: null,
    moments: [
      { fromTime: '10:00', dueTime: '19:00', optional: false, onWeekdays: [2] },
      { fromTime: '10:00', dueTime: '11:30', optional: false, onWeekdays: [6] },
    ],
  };

  it('each occurrence has one moment possible: the other one has no window', () => {
    const possible = (due: string) => possibleSlots(slotsOf(TUESDAY_SATURDAY, due, NONE).map((slot) => ({ ...slot, possible: momentPossible(slot) }))).map(({ moment, fromTime, dueTime }) => ({ moment, fromTime, dueTime }));
    expect(possible('2026-12-01')).toEqual([{ moment: 0, fromTime: '10:00', dueTime: '19:00' }]);
    expect(possible('2026-12-05')).toEqual([{ moment: 1, fromTime: '10:00', dueTime: '11:30' }]);
  });

  it('opened 2 days before (the longest the rule allows), each occurrence still has one moment possible', () => {
    const opened: RoutineTiming = { ...TUESDAY_SATURDAY, opensOn: { mode: 'BEFORE', days: 2 } };
    expect(slotsOf(opened, '2026-12-01', NONE).map((slot) => momentPossible(slot))).toEqual([true, false]);
    expect(slotsOf(opened, '2026-12-05', NONE).map((slot) => momentPossible(slot))).toEqual([false, true]);
  });
});

describe('a moment possible on no day of its occurrence does not count', () => {
  /** Only in the slots of the schedule « Matin », 08:00–12:00 each day. */
  const MORNINGS: ScheduleContext = {
    slotsOn: (query, date) => (query.ids?.includes('morning') ? [{ date, start: '08:00', end: '12:00', allDay: false, scheduleId: 'morning' }] : []),
  };
  /** A 09:00–11:00 and B 14:00–17:00, both required: the condition leaves B no day. */
  const MORNING_ONLY: RoutineTiming = {
    ...SHOPPING,
    slotCondition: { type: 'group', id: 'g', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'schedules', operator: 'in', value: ['morning'] }] },
    moments: [
      { fromTime: '09:00', dueTime: '11:00', optional: false },
      { fromTime: '14:00', dueTime: '17:00', optional: false },
    ],
  };

  it('B is kept at its rank without window; the occurrence is done once A is ticked', () => {
    const slots = slotsOf(MORNING_ONLY, DUE, MORNINGS);
    expect(slots.map(({ moment, windows }) => ({ moment, possible: windows.length > 0 }))).toEqual([
      { moment: 0, possible: true },
      { moment: 1, possible: false },
    ]);
    expect(momentsDone(slots, (index) => index === 0)).toBe(true);
    expect(momentsDone(slots, () => false)).toBe(false);
  });

  it('B makes it neither late nor reminded later: late at the end of A on its due day', () => {
    expect(occurrenceEndOf(MORNING_ONLY, DUE, MORNINGS).lateFrom).toEqual(parisInstant(DUE, '11:00'));
  });
});

describe('days of the own moments of a sub-routine taking its « Ouverture » from its parent', () => {
  /** Its own moments on Wednesday, its own « Ouverture » a former one (none: a single day), the one it goes by inherited. */
  const heir: RoutineInput = {
    label: 'Courses',
    description: null,
    categoryIds: [],
    parentId: 'p',
    inheritedFields: ['OPENS_ON'],
    startDate: '2026-11-29',
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [7] },
    moments: [{ fromTime: '09:00', dueTime: '12:00', optional: false, onWeekdays: [3] }],
    opensOn: null,
    deadTimes: [],
    links: [],
    projectId: null,
    assigneeIds: [],
    requiredIds: [],
    relatedIds: [],
  };

  it('keep their days after a change of its label, and in bulk', () => {
    expect(patchedInput(heir, { label: 'Courses du marché' }).moments).toEqual(heir.moments);
    expect(withMomentsInOpening({ ...heir, label: 'Courses du marché' }).moments).toEqual(heir.moments);
  });

  it('its own « Ouverture »: the days it no longer covers go; with cases, those of its rule are kept', () => {
    expect(withMomentsInOpening({ ...heir, parentId: null }).moments).toEqual([{ fromTime: '09:00', dueTime: '12:00', optional: false, onWeekdays: undefined }]);
    const cases = [{ from: null, recurrence: heir.recurrence, slots: [{ fromTime: null, dueTime: null, optional: false }], condition: null, opens: null }];
    expect(withMomentsInOpening({ ...heir, parentId: null, cases }).moments).toEqual(heir.moments);
  });
});

describe('checks of a routine whose moments go by day', () => {
  /**
   * Moments of an occurrence that get a check, as the API gives them (`possible`) and the app keeps them (`possibleSlots`).
   * @param {RoutineTiming} routine Routine.
   * @param {string} due Due day of the occurrence.
   * @returns {{ index: number, fromTime: string | null }[]} Checks: rank and start.
   */
  const checks = (routine: RoutineTiming, due: string) =>
    possibleSlots(slotsOf(routine, due, NONE).map((slot, index) => ({ index, fromTime: slot.fromTime, possible: momentPossible(slot) }))).map(({ index, fromTime }) => ({ index, fromTime }));

  /** Weekly on Monday and Saturday: morning and evening on Monday, noon on Saturday (days of its moments). */
  const BY_DAYS: RoutineTiming = {
    ...SHOPPING,
    startDate: new Date('2026-11-30T00:00:00Z'),
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1, 6] },
    opensOn: null,
    moments: [
      { fromTime: '08:00', dueTime: '09:00', optional: false, onWeekdays: [1] },
      { fromTime: '19:00', dueTime: '20:00', optional: false, onWeekdays: [1] },
      { fromTime: '12:00', dueTime: '13:00', optional: false, onWeekdays: [6] },
    ],
  };
  /** The same moments, without their days. */
  const PLAIN_MOMENTS = [
    { fromTime: '08:00', dueTime: '09:00', optional: false },
    { fromTime: '19:00', dueTime: '20:00', optional: false },
    { fromTime: '12:00', dueTime: '13:00', optional: false },
  ];

  /** The same with cases: Monday morning and evening, Saturday noon. */
  const BY_CASES: RoutineTiming = {
    ...BY_DAYS,
    moments: [],
    cases: [
      {
        recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1] },
        slots: [
          { fromTime: '08:00', dueTime: '09:00', optional: false },
          { fromTime: '19:00', dueTime: '20:00', optional: false },
        ],
      },
      { recurrence: { ...DEFAULT_RECURRENCE, weekdays: [6] }, slots: [{ fromTime: '12:00', dueTime: '13:00', optional: false }] },
    ],
  };

  it('moments by day: two checks on Monday, one on Saturday at its own rank (its ticks)', () => {
    expect(checks(BY_DAYS, '2026-11-30')).toEqual([
      { index: 0, fromTime: '08:00' },
      { index: 1, fromTime: '19:00' },
    ]);
    expect(checks(BY_DAYS, '2026-12-05')).toEqual([{ index: 2, fromTime: '12:00' }]);
    // Ticking that one check does the Saturday occurrence.
    expect(momentsDone(slotsOf(BY_DAYS, '2026-12-05', NONE), (index) => index === 2)).toBe(true);
  });

  it('cases by day: the moments of the case due that day only', () => {
    expect(checks(BY_CASES, '2026-11-30')).toEqual([
      { index: 0, fromTime: '08:00' },
      { index: 1, fromTime: '19:00' },
    ]);
    expect(checks(BY_CASES, '2026-12-05')).toEqual([{ index: 0, fromTime: '12:00' }]);
  });

  it('without days nor cases: every moment, as before', () => {
    const plain: RoutineTiming = { ...BY_DAYS, moments: PLAIN_MOMENTS };
    expect(checks(plain, '2026-12-05').map((slot) => slot.index)).toEqual([0, 1, 2]);
  });
});
