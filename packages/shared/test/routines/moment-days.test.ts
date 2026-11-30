import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, type Recurrence } from '../../src/dates/recurrence';
import { effectiveRoutineTiming, ROUTINE_INHERITABLE_FIELDS, type InheritingRoutine } from '../../src/routines/routine-inheritance';
import {
  MOMENT_DAYS_OUT,
  momentDayWindows,
  momentDaysMisfit,
  momentsInOpening,
  momentStartDays,
  openingWeekdays,
  routineCaseSchema,
  routineSchema,
  routineSlotSchema,
  type RoutineOpens,
  type RoutineSlot,
} from '../../src/routines/routines';

/** Weekly on Sunday, opened 4 days before: from Wednesday to Sunday. */
const SUNDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [7] };
const WEDNESDAY_TO_SUNDAY: RoutineOpens = { mode: 'BEFORE', days: 4 };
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

  it('offered within an « Ouverture » only: the weekdays it covers', () => {
    expect(openingWeekdays(SUNDAYS, WEDNESDAY_TO_SUNDAY)).toEqual([3, 4, 5, 6, 7]);
    expect(openingWeekdays(SUNDAYS, null)).toBeNull();
    expect(openingWeekdays({ ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, { mode: 'BEFORE', days: 2 })).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(openingWeekdays(SUNDAYS, { mode: 'BEFORE', days: 1, unit: 'WEEKS' })).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Not fitting a weekly rule (a day of the month): a single day.
    expect(openingWeekdays(SUNDAYS, { mode: 'DAY', day: 15, month: null })).toBeNull();
  });

  it('none falling in the « Ouverture » is refused; a single day is not checked', () => {
    expect(momentDaysMisfit({ onWeekdays: [1] }, SUNDAYS, WEDNESDAY_TO_SUNDAY)).toBe(true);
    expect(momentDaysMisfit({ onWeekdays: [1, 3] }, SUNDAYS, WEDNESDAY_TO_SUNDAY)).toBe(false);
    expect(momentDaysMisfit({ onWeekdays: [1] }, SUNDAYS, null)).toBe(false);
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
    expect(momentDayWindows(A, '2026-12-03', '2026-12-03', '2026-12-03')).toEqual([{ fromTime: '09:00', dueTime: '12:00' }]);
    expect(momentDayWindows(B, '2026-12-03', '2026-12-03', '2026-12-03')).toEqual([{ fromTime: '14:00', dueTime: '17:00' }]);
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
    moves: [],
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
