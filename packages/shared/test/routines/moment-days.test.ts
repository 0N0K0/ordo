import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, type Recurrence } from '../../src/dates/recurrence';
import { effectiveRoutineTiming, ROUTINE_INHERITABLE_FIELDS, type InheritingRoutine } from '../../src/routines/routine-inheritance';
import {
  MOMENT_DAYS_OUT,
  momentDayWindows,
  momentDaysMisfit,
  momentsInOpening,
  momentStartDays,
  movedMoments,
  momentWeekdaysOffered,
  routineCaseSchema,
  routineSchema,
  routineSlotSchema,
  type RoutineOpens,
  type RoutineSlot,
} from '../../src/routines/routines';

/** Weekly on Sunday, opened 4 days before: from Wednesday to Sunday. */
const SUNDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [7] };
const WEDNESDAY_TO_SUNDAY: RoutineOpens = { mode: 'BEFORE', days: 4 };
/** Weekly from Monday to Friday; daily. */
const WEEKDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1, 2, 3, 4, 5] };
const DAILY: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
/** An occurrence of it: Wednesday 2 to Sunday 6 December 2026. */
const OPEN = '2026-12-02';
const DUE = '2026-12-06';
/** « Faire les courses »: A the Wednesday 09:00–12:00, B the Saturday and the Sunday 14:00–17:00. */
const A = { fromTime: '09:00', dueTime: '12:00', optional: true, onWeekdays: [3] };
const B = { fromTime: '14:00', dueTime: '17:00', optional: true, onWeekdays: [6, 7] };

/**
 * Message of the days of a moment, if refused.
 * @param {object} moment Moment as sent.
 * @returns {string | undefined} Message.
 */
const daysError = (moment: object) => routineSlotSchema.safeParse({ fromTime: null, dueTime: null, ...moment }).error?.issues.find((issue) => issue.path[0] === 'onWeekdays')?.message;

describe('weekdays of a moment of a routine', () => {
  it('are 1 (Monday) to 7, each once, optional', () => {
    expect(routineSlotSchema.parse({ fromTime: '09:00', dueTime: '12:00', onWeekdays: [3] })).toEqual({ fromTime: '09:00', dueTime: '12:00', optional: false, onWeekdays: [3] });
    expect(daysError({ onWeekdays: [1, 7] })).toBeUndefined();
    expect(daysError({})).toBeUndefined();
    expect(daysError({ onWeekdays: [0] })).toBeDefined();
    expect(daysError({ onWeekdays: [8] })).toBeDefined();
    expect(daysError({ onWeekdays: [3, 3] })).toBe('Un jour est choisi deux fois.');
  });

  it('a moment saved before, without days, is every day of its occurrence', () => {
    const old = { fromTime: '09:00', dueTime: '12:00' };
    expect(momentStartDays(old, OPEN, DUE)).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    for (const day of momentStartDays(old, OPEN, DUE)) expect(momentDayWindows(old, OPEN, DUE, day)).toEqual([{ fromTime: '09:00', dueTime: '12:00' }]);
    expect(momentDayWindows({ fromTime: null, dueTime: null }, OPEN, DUE, '2026-12-03')).toEqual([{ fromTime: null, dueTime: null }]);
  });

  it('offered within an « Ouverture »: the weekdays it covers', () => {
    expect(momentWeekdaysOffered(SUNDAYS, WEDNESDAY_TO_SUNDAY)).toEqual([3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, { mode: 'BEFORE', days: 2 })).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered(SUNDAYS, { mode: 'BEFORE', days: 1, unit: 'WEEKS' })).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Not fitting a weekly rule (a day of the month): as without « Ouverture », every Sunday.
    expect(momentWeekdaysOffered(SUNDAYS, { mode: 'DAY', day: 15, month: null })).toBeNull();
  });

  it('offered without « Ouverture » when the occurrences fall on several weekdays; none on a single one', () => {
    expect(momentWeekdaysOffered(SUNDAYS, null)).toBeNull();
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [3] }, null)).toBeNull();
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [] }, null)).toBeNull();
    expect(momentWeekdaysOffered(WEEKDAYS, null)).toEqual([1, 2, 3, 4, 5]);
    expect(momentWeekdaysOffered(DAILY, null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered({ ...DAILY, interval: 3 }, null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered({ ...DAILY, interval: 14 }, null)).toBeNull();
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY', monthlyMode: 'DAY' }, null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'YEARLY', monthlyMode: 'DAY' }, null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' }, null)).toBeNull();
    expect(momentWeekdaysOffered({ ...DEFAULT_RECURRENCE, frequency: 'YEARLY', monthlyMode: 'WEEK' }, null)).toBeNull();
    expect(momentWeekdaysOffered(null, null)).toBeNull();
  });

  it('none of the days offered is refused; a single weekday is not checked', () => {
    expect(momentDaysMisfit({ onWeekdays: [1] }, SUNDAYS, WEDNESDAY_TO_SUNDAY)).toBe(true);
    expect(momentDaysMisfit({ onWeekdays: [1, 3] }, SUNDAYS, WEDNESDAY_TO_SUNDAY)).toBe(false);
    expect(momentDaysMisfit({ onWeekdays: [1] }, SUNDAYS, null)).toBe(false);
    expect(momentDaysMisfit({ onWeekdays: [6] }, WEEKDAYS, null)).toBe(true);
    expect(momentDaysMisfit({ onWeekdays: [5, 6] }, WEEKDAYS, null)).toBe(false);
    const item = { recurrence: SUNDAYS, opens: WEDNESDAY_TO_SUNDAY, slots: [{ fromTime: null, dueTime: null, onWeekdays: [1] }] };
    expect(routineCaseSchema.safeParse(item).error?.issues[0]?.message).toBe(MOMENT_DAYS_OUT);
    expect(routineCaseSchema.safeParse({ ...item, slots: [A, { ...B, optional: false }] }).success).toBe(true);
    const routine = {
      label: 'Courses',
      description: null,
      travelBefore: 0,
      travelAfter: 0,
      categoryIds: [],
      parentId: null,
      startDate: '2026-11-29',
      recurrence: SUNDAYS,
      moments: [{ fromTime: null, dueTime: null, optional: false, onWeekdays: [1] }],
      opensOn: WEDNESDAY_TO_SUNDAY,
      deadTimes: [],
      links: [],
      projectId: null,
      assigneeIds: [],
      requiredIds: [],
      relatedIds: [],
    };
    expect(routineSchema.safeParse(routine).error?.issues.map((issue) => issue.message)).toEqual([MOMENT_DAYS_OUT]);
    expect(routineSchema.safeParse({ ...routine, moments: [A, { ...B, optional: false }] }).success).toBe(true);
    // Its « Ouverture » inherited: checked on the routine it goes by, not on the input.
    expect(routineSchema.safeParse({ ...routine, parentId: 'p', inheritedFields: ['OPENS_ON'] }).error?.issues.map((issue) => issue.message) ?? []).not.toContain(MOMENT_DAYS_OUT);
  });

  it('a form keeps the days its occurrences still cover; none left, or a single day: every day', () => {
    const moments: RoutineSlot[] = [{ ...A, onWeekdays: [1, 3] }, { ...B, onWeekdays: [1] }, { fromTime: null, dueTime: null, optional: false }];
    expect(momentsInOpening(moments, SUNDAYS, WEDNESDAY_TO_SUNDAY)).toEqual([{ ...A, onWeekdays: [3] }, { fromTime: '14:00', dueTime: '17:00', optional: true }, moments[2]]);
    expect(momentsInOpening([A], SUNDAYS, null)).toEqual([{ fromTime: '09:00', dueTime: '12:00', optional: true }]);
    expect(momentsInOpening([{ ...A, onWeekdays: [3, 6] }], WEEKDAYS, null)).toEqual([A]);
  });
});

describe('« Faire les courses » once a week: Wednesday 09:00–12:00, or Saturday and Sunday 14:00–17:00', () => {
  it('Wednesday shows A only, Thursday nothing, Saturday B only', () => {
    expect(momentDayWindows(A, OPEN, DUE, '2026-12-02')).toEqual([{ fromTime: '09:00', dueTime: '12:00' }]);
    expect(momentDayWindows(B, OPEN, DUE, '2026-12-02')).toEqual([]);
    for (const day of ['2026-12-03', '2026-12-04']) {
      expect(momentDayWindows(A, OPEN, DUE, day)).toEqual([]);
      expect(momentDayWindows(B, OPEN, DUE, day)).toEqual([]);
    }
    expect(momentDayWindows(A, OPEN, DUE, '2026-12-05')).toEqual([]);
    expect(momentDayWindows(B, OPEN, DUE, '2026-12-05')).toEqual([{ fromTime: '14:00', dueTime: '17:00' }]);
    expect(momentDayWindows(B, OPEN, DUE, DUE)).toEqual([{ fromTime: '14:00', dueTime: '17:00' }]);
  });

  it('an occurrence of a single day (moved) has each of its moments that day', () => {
    const [a, b] = movedMoments([A, B], OPEN, DUE);
    expect(momentDayWindows(a!, '2026-12-03', '2026-12-03', '2026-12-03')).toEqual([{ fromTime: '09:00', dueTime: '12:00' }]);
    expect(momentDayWindows(b!, '2026-12-03', '2026-12-03', '2026-12-03')).toEqual([{ fromTime: '14:00', dueTime: '17:00' }]);
  });

  it('moved, only the moments possible on its days of origin; none possible there: all of them', () => {
    const saturdayOnly = { ...B, onWeekdays: [6] };
    // Due on Sunday without « Ouverture »: Saturday is not one of its days, A (Wednesday) neither.
    expect(movedMoments([A, saturdayOnly], DUE, DUE)).toEqual([
      { ...A, onWeekdays: undefined },
      { ...saturdayOnly, onWeekdays: undefined },
    ]);
    expect(movedMoments([A, { ...B, onWeekdays: [7] }], DUE, DUE)).toEqual([null, { ...B, onWeekdays: undefined }]);
  });

  it('moved, each moment read from the first day of its own case (several cases due that day)', () => {
    // A from a case opened on Wednesday (A possible), B from a case of the Sunday alone (B on Saturday: not possible).
    expect(movedMoments([A, { ...B, onWeekdays: [6] }], [OPEN, DUE], DUE)).toEqual([{ ...A, onWeekdays: undefined }, null]);
  });

  it('an occurrence of a single day of its rule has only the moments on its weekday', () => {
    expect(momentDayWindows(A, '2026-12-03', '2026-12-03', '2026-12-03')).toEqual([]);
    expect(momentDayWindows(B, '2026-12-05', '2026-12-05', '2026-12-05')).toEqual([{ fromTime: '14:00', dueTime: '17:00' }]);
    expect(momentStartDays(A, '2026-12-03', '2026-12-03')).toEqual([]);
  });
});

describe('a routine done from Monday to Friday each week: A Monday to Thursday 09:00–12:00, B Friday 13:00–16:00', () => {
  const MON_TO_THU = { fromTime: '09:00', dueTime: '12:00', optional: false, onWeekdays: [1, 2, 3, 4] };
  const FRIDAY = { fromTime: '13:00', dueTime: '16:00', optional: false, onWeekdays: [5] };

  it('offers Monday to Friday; Monday shows A only, Friday B only', () => {
    expect(momentWeekdaysOffered(WEEKDAYS, null)).toEqual([1, 2, 3, 4, 5]);
    const monday = '2026-11-30';
    const friday = '2026-12-04';
    expect(momentDayWindows(MON_TO_THU, monday, monday, monday)).toEqual([{ fromTime: '09:00', dueTime: '12:00' }]);
    expect(momentDayWindows(FRIDAY, monday, monday, monday)).toEqual([]);
    expect(momentDayWindows(MON_TO_THU, friday, friday, friday)).toEqual([]);
    expect(momentDayWindows(FRIDAY, friday, friday, friday)).toEqual([{ fromTime: '13:00', dueTime: '16:00' }]);
  });
});

describe('a daily routine with a moment on Saturday only', () => {
  const SATURDAY = { fromTime: null, dueTime: null, optional: false, onWeekdays: [6] };

  it('is possible on Saturday only; any other day it has no window', () => {
    expect(momentDayWindows(SATURDAY, '2026-12-05', '2026-12-05', '2026-12-05')).toEqual([{ fromTime: null, dueTime: null }]);
    for (const day of ['2026-11-30', '2026-12-01', '2026-12-06']) expect(momentDayWindows(SATURDAY, day, day, day)).toEqual([]);
    expect(momentDayWindows({ ...SATURDAY, fromTime: '10:00', dueTime: '11:00' }, '2026-12-06', '2026-12-06', '2026-12-06')).toEqual([]);
  });
});

describe('days of the moments of a sub-routine', () => {
  /**
   * A routine as its inheritance reads it.
   * @param {Partial<InheritingRoutine>} values Values given.
   * @returns {InheritingRoutine} Routine.
   */
  const routine = (values: Partial<InheritingRoutine>): InheritingRoutine => ({
    id: 'r',
    parentId: null,
    inheritedFields: [],
    projectId: null,
    assigneeIds: [],
    beneficiaryIds: [],
    beneficiaryRelationIds: [],
    categoryIds: [],
    priorityId: null,
    slotCondition: null,
    opensOn: WEDNESDAY_TO_SUNDAY,
    location: null,
    locationLat: null,
    locationLon: null,
    startDate: '2026-11-29',
    recurrence: SUNDAYS,
    cases: [],
    moments: [A, B],
    fromTime: null,
    dueTime: null,
    exceptions: [],
    ...values,
  });

  it('follow its moments (« MOMENTS »): inherited with them, its own with its own', () => {
    const parent = routine({ id: 'p' });
    const heir = routine({ id: 'c', parentId: 'p', inheritedFields: [...ROUTINE_INHERITABLE_FIELDS], moments: [] });
    const own = routine({ id: 'd', parentId: 'p', inheritedFields: ROUTINE_INHERITABLE_FIELDS.filter((field) => field !== 'MOMENTS'), moments: [{ fromTime: null, dueTime: null, optional: false }] });
    const byId = new Map([parent, heir, own].map((item) => [item.id, item]));
    expect(effectiveRoutineTiming(heir, byId).moments).toEqual([A, B]);
    expect(effectiveRoutineTiming(own, byId).moments).toEqual([{ fromTime: null, dueTime: null, optional: false }]);
  });
});
