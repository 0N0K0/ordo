import { DEFAULT_RECURRENCE, effectiveRoutine, recurrenceSchema, ruleEndedBefore, ruleExceptions, shiftedRoutineRule, type InheritingRoutine, type Recurrence, type RoutineCase, type RoutineException } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { RULE_WITH_EXCEPTIONS_REFUSAL, assertRhythmsOnly } from '../src/services/core/repetition';
import { liveExceptions, occurrenceSpansBetween, storedCases, storedRoutineExceptions, storedRhythm, storedRule, type RoutineTiming, type ScheduleContext } from '../src/services/routines/routine-occurrences';
import { hoursChanged, occurrenceOn, occurrencesBetween, rhythmChanges, slotsOf } from '../src/services/routines/routines';

/** No calendar schedule. */
const NO_SLOTS: ScheduleContext = { slotsOn: () => [] };

/** « Tous les lundis, 5 fois » from Monday 2 November 2026. */
const MONDAYS_5: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };

/** Two moments: their ranks are the numbers of their ticks. */
const MOMENTS = [
  { fromTime: '08:00', dueTime: '09:00', optional: false },
  { fromTime: '18:00', dueTime: '19:00', optional: false },
];

/**
 * Routine from Monday 2 November 2026 with some exceptions.
 * @param {readonly RoutineException[]} exceptions Exceptions, in the common shape.
 * @param {Partial<RoutineTiming>} [fields] Other fields. Optional.
 * @returns {RoutineTiming} Routine.
 */
const routine = (exceptions: readonly RoutineException[], fields: Partial<RoutineTiming> = {}): RoutineTiming => ({
  startDate: new Date('2026-11-02T00:00:00Z'),
  recurrence: MONDAYS_5,
  cases: [],
  exceptions: exceptions as unknown as RoutineTiming['exceptions'],
  fromTime: null,
  dueTime: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: null,
  moments: MOMENTS,
  ...fields,
});

/**
 * Exception of a routine (« modifiée » by default).
 * @param {Partial<RoutineException> & { date: string }} fields Fields.
 * @returns {RoutineException} Exception.
 */
const exception = (fields: Partial<RoutineException> & { date: string }): RoutineException => ({ kind: 'MOVED', times: null, ...fields });

const DELETED_9 = exception({ date: '2026-11-09', kind: 'NONE' });
const CANCELLED_9 = exception({ date: '2026-11-09', kind: 'CANCELLED' });

describe('« N fois »: N occurrences that take place', () => {
  it('the 9th « supprimée »: the 2nd, 16th, 23rd, 30th and 7 December', () => {
    expect(occurrencesBetween(routine([DELETED_9]), '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('the 9th « annulée »: shown struck through, the series one longer', () => {
    const spans = occurrenceSpansBetween(routine([CANCELLED_9]), '2026-11-01', '2026-12-31', NO_SLOTS, true);
    expect(spans.map((span) => [span.date, Boolean(span.cancelled)])).toEqual([
      ['2026-11-02', false],
      ['2026-11-09', true],
      ['2026-11-16', false],
      ['2026-11-23', false],
      ['2026-11-30', false],
      ['2026-12-07', false],
    ]);
  });

  it('a routine with cases reads them with its exceptions too', () => {
    const cases: RoutineCase[] = [{ from: null, recurrence: MONDAYS_5, slots: MOMENTS, condition: null, opens: null }];
    const withCases = routine([DELETED_9], { cases: cases as unknown as RoutineTiming['cases'], moments: [] });
    expect(ruleExceptions(storedCases(withCases)[0].recurrence).map(({ date, kind }) => ({ date, kind }))).toEqual([{ date: '2026-11-09', kind: 'NONE' }]);
    expect(occurrencesBetween(withCases, '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });
});

describe('ticks', () => {
  it('an occurrence « supprimée » or « annulée » is no occurrence to tick', () => {
    expect(occurrenceOn(routine([DELETED_9]), '2026-11-09')).toBeUndefined();
    expect(occurrenceOn(routine([CANCELLED_9]), '2026-11-09')).toBeUndefined();
    expect(occurrenceOn(routine([CANCELLED_9]), '2026-11-16')?.date).toBe('2026-11-16');
  });

  it('the others keep their moments at their ranks (the numbers of their ticks)', () => {
    expect(slotsOf(routine([DELETED_9]), '2026-11-16', NO_SLOTS).map(({ moment, fromTime }) => ({ moment, fromTime }))).toEqual([
      { moment: 0, fromTime: '08:00' },
      { moment: 1, fromTime: '18:00' },
    ]);
  });
});

describe('the rule keeps its rhythm alone', () => {
  it('anything of an exception left in a stored rule is not read: its exceptions are those of the routine', () => {
    const stored = routine([], { recurrence: { ...MONDAYS_5, exceptions: ['2026-11-16'] } as unknown as RoutineTiming['recurrence'] });
    expect(ruleExceptions(storedRhythm(stored))).toEqual([]);
    expect(occurrencesBetween(stored, '2026-11-01', '2026-11-30')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('a rule sent with exceptions (a page opened before the update) is refused', () => {
    const sent = recurrenceSchema.parse({ ...MONDAYS_5, exceptions: [{ date: '2026-11-09', kind: 'NONE' }] });
    expect(() => assertRhythmsOnly([sent])).toThrow(RULE_WITH_EXCEPTIONS_REFUSAL);
    expect(() => assertRhythmsOnly([MONDAYS_5])).not.toThrow();
  });

  it('a routine without exceptions, with moments, durations and weekdays: read as it is', () => {
    const moments = [{ fromTime: '08:00', dueTime: '10:00', duration: 30, optional: false, onWeekdays: [1] }];
    const plain = routine([], { moments });
    expect(storedRule(plain)).toEqual({ ...MONDAYS_5, duration: null });
    expect(storedRoutineExceptions(plain.exceptions)).toEqual([]);
    expect(slotsOf(plain, '2026-11-02', NO_SLOTS).map(({ fromTime, dueTime, duration }) => ({ fromTime, dueTime, duration }))).toEqual([{ fromTime: '08:00', dueTime: '10:00', duration: 30 }]);
  });
});

describe('the common shape, read and written as it is', () => {
  it('moved, cancelled, kept apart, merged with its rows, and the exception kept before: every field kept', () => {
    const stored: RoutineException[] = [
      exception({ date: '2026-11-02', startDate: '2026-11-04', times: [{ fromTime: '07:00', dueTime: null }, null] }),
      exception({ date: '2026-11-09', kind: 'CANCELLED', previous: { kind: 'MOVED', startDate: '2026-11-10', times: null, apart: true } }),
      exception({ date: '2026-11-16', startDate: '2026-11-23', apart: true }),
      exception({ date: '2026-11-23', startDate: '2026-11-30', merged: true, mergedRows: ['comment:1', 'checklist:2'], previous: { kind: 'MOVED', times: [{ fromTime: '09:00', dueTime: null }, null] } }),
      exception({ date: '2026-12-07', kind: 'NONE', to: '2026-12-21' }),
    ];
    expect(storedRoutineExceptions(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it('the changes alone apply (`liveExceptions`); the occurrences « supprimées » are read with the rule', () => {
    const moved = exception({ date: '2026-11-16', startDate: '2026-11-17' });
    expect(liveExceptions(routine([DELETED_9, moved]), NO_SLOTS)).toEqual([moved]);
  });
});

/**
 * Routine as its inheritance reads it.
 * @param {Partial<InheritingRoutine>} values Values.
 * @returns {InheritingRoutine & RoutineTiming & { id: string }} Routine.
 */
const inheriting = (values: Partial<InheritingRoutine>) =>
  ({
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
    scheduleIds: [],
    excludedScheduleIds: [],
    opensOn: null,
    location: null,
    locationLat: null,
    locationLon: null,
    startDate: new Date('2026-11-02T00:00:00Z'),
    recurrence: MONDAYS_5,
    cases: [],
    moments: MOMENTS,
    fromTime: null,
    dueTime: null,
    exceptions: [],
    ...values,
  }) as unknown as InheritingRoutine & RoutineTiming & { id: string };

describe('inheritance: the occurrences « supprimées » follow the exceptions (EXCEPTIONS)', () => {
  const parent = inheriting({ id: 'p', exceptions: [DELETED_9] });
  const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['START_DATE', 'RECURRENCE', 'EXCEPTIONS'], exceptions: [] });
  const ownExceptions = inheriting({ id: 'd', parentId: 'p', inheritedFields: ['START_DATE', 'RECURRENCE'], exceptions: [] });
  const schedules = { ...NO_SLOTS, routines: new Map([parent, heir, ownExceptions].map((item) => [item.id, item])) } as unknown as ScheduleContext;

  it('a sub-routine taking its exceptions sees those of its parent', () => {
    expect(occurrencesBetween(heir, '2026-11-01', '2026-11-30', schedules)).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('a sub-routine taking its repetition only does not', () => {
    expect(occurrencesBetween(ownExceptions, '2026-11-01', '2026-11-30', schedules)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

});

describe('inheritance: exceptions of its parent plus its own, those of its parent binding it winning on a day', () => {
  /**
   * Occurrences of a routine shown (« annulées » flagged), by the day that identifies them and the day they are on.
   * @param {RoutineTiming} item Routine.
   * @param {ScheduleContext} context Schedules and routines.
   * @returns {[string, string, boolean][]} Day, day shown, cancelled.
   */
  const shown = (item: RoutineTiming, context: ScheduleContext) =>
    occurrenceSpansBetween(item, '2026-11-01', '2026-12-31', context, true).map((span) => [span.date, span.start, Boolean(span.cancelled)]);

  it('its parent cancels the 9th, a former own one moves its 9th to the 10th: cancelled (its parent wins)', () => {
    const parent = inheriting({ id: 'p', exceptions: [CANCELLED_9] });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [exception({ date: '2026-11-09', startDate: '2026-11-10' })] });
    const context = { ...NO_SLOTS, routines: new Map([parent, heir].map((item) => [item.id, item])) } as unknown as ScheduleContext;
    expect(shown(heir, context).slice(0, 2)).toEqual([
      ['2026-11-02', '2026-11-02', false],
      ['2026-11-09', '2026-11-09', true],
    ]);
  });

  it('its parent moves the 9th, a former own one deletes it: moved (its parent wins)', () => {
    const parent = inheriting({ id: 'p', exceptions: [exception({ date: '2026-11-09', startDate: '2026-11-10' })] });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [DELETED_9] });
    const context = { ...NO_SLOTS, routines: new Map([parent, heir].map((item) => [item.id, item])) } as unknown as ScheduleContext;
    expect(occurrencesBetween(heir, '2026-11-01', '2026-11-30', context)).toEqual(['2026-11-02', '2026-11-10', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('its parent changes only the hours of the 9th, it cancels its 9th: cancelled (its own wins)', () => {
    const parent = inheriting({ id: 'p', exceptions: [exception({ date: '2026-11-09', times: [{ fromTime: '10:00', dueTime: '11:00' }, null] })] });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [CANCELLED_9] });
    const context = { ...NO_SLOTS, routines: new Map([parent, heir].map((item) => [item.id, item])) } as unknown as ScheduleContext;
    expect(shown(heir, context).slice(0, 2)).toEqual([
      ['2026-11-02', '2026-11-02', false],
      ['2026-11-09', '2026-11-09', true],
    ]);
  });

  it('its parent changes only the hours of the 9th, it changes its own: its hours', () => {
    const own = exception({ date: '2026-11-09', times: [{ fromTime: '12:00', dueTime: '13:00' }, null] });
    const parent = inheriting({ id: 'p', exceptions: [exception({ date: '2026-11-09', times: [{ fromTime: '10:00', dueTime: '11:00' }, null] })] });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [own] });
    expect(effectiveRoutine(heir, new Map([parent, heir].map((item) => [item.id, item]))).routine.exceptions).toEqual([own]);
  });

  it('one of its own on a day its parent leaves free: both apply', () => {
    const parent = inheriting({ id: 'p', exceptions: [DELETED_9] });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [exception({ date: '2026-11-16', kind: 'NONE' })] });
    const context = { ...NO_SLOTS, routines: new Map([parent, heir].map((item) => [item.id, item])) } as unknown as ScheduleContext;
    expect(occurrencesBetween(heir, '2026-11-01', '2026-11-30', context)).toEqual(['2026-11-02', '2026-11-23', '2026-11-30']);
  });

  it('three levels: those of each one up the chain, plus its own', () => {
    const top = inheriting({ id: 't', exceptions: [DELETED_9] });
    const middle = inheriting({ id: 'm', parentId: 't', inheritedFields: ['EXCEPTIONS'], exceptions: [exception({ date: '2026-11-16', kind: 'NONE' })] });
    const bottom = inheriting({ id: 'b', parentId: 'm', inheritedFields: ['EXCEPTIONS'], exceptions: [exception({ date: '2026-11-23', kind: 'NONE' })] });
    const byId = new Map([top, middle, bottom].map((item) => [item.id, item]));
    expect((effectiveRoutine(bottom, byId).routine.exceptions as RoutineException[]).map((item) => item.date)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
    const context = { ...NO_SLOTS, routines: byId } as unknown as ScheduleContext;
    expect(occurrencesBetween(bottom, '2026-11-01', '2026-12-31', context)).toEqual(['2026-11-02', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  });

  it('its own exceptions only when it does not inherit them', () => {
    const parent = inheriting({ id: 'p', exceptions: [DELETED_9] });
    const own = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['START_DATE'], exceptions: [exception({ date: '2026-11-16', kind: 'NONE' })] });
    const byId = new Map([parent, own].map((item) => [item.id, item]));
    expect(effectiveRoutine(own, byId).routine.exceptions).toEqual([exception({ date: '2026-11-16', kind: 'NONE' })]);
  });

  it('losing its parent freezes those it goes by, its parent winning (what `freezeRoutineInheritance` writes)', () => {
    const parent = inheriting({ id: 'p', exceptions: [CANCELLED_9, exception({ date: '2026-11-16', kind: 'NONE' })] });
    const moved23 = exception({ date: '2026-11-23', startDate: '2026-11-24' });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['EXCEPTIONS'], exceptions: [exception({ date: '2026-11-09', startDate: '2026-11-10' }), moved23] });
    const byId = new Map([parent, heir].map((item) => [item.id, item]));
    expect(effectiveRoutine(heir, byId).routine.exceptions).toEqual([CANCELLED_9, exception({ date: '2026-11-16', kind: 'NONE' }), moved23]);
  });

  it('« N fois » counts neither the occurrences « supprimées » it inherits nor one merged into another', () => {
    const parent = inheriting({ id: 'p', exceptions: [DELETED_9] });
    const merged = exception({ date: '2026-11-16', startDate: '2026-11-23', merged: true });
    const heir = inheriting({ id: 'c', parentId: 'p', inheritedFields: ['START_DATE', 'RECURRENCE', 'EXCEPTIONS'], exceptions: [merged] });
    const context = { ...NO_SLOTS, routines: new Map([parent, heir].map((item) => [item.id, item])) } as unknown as ScheduleContext;
    expect(occurrencesBetween(heir, '2026-11-01', '2026-12-31', context)).toEqual(['2026-11-02', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  });
});

describe('« Celle-ci et les suivantes », « Toutes »: the occurrences « supprimées » go with their rules', () => {
  const start = '2026-11-02';
  const weekly: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1] };
  const cancelled2 = exception({ date: '2026-11-02', kind: 'CANCELLED' });
  const moved16 = exception({ date: '2026-11-16', startDate: '2026-11-18' });
  const deleted9 = exception({ date: '2026-11-09', kind: 'NONE' });
  const deleted30 = exception({ date: '2026-11-30', kind: 'NONE' });
  const read = storedRule(routine([cancelled2, deleted9, moved16, deleted30], { recurrence: weekly }))!;

  it('« Toutes » a day later: every occurrence « supprimée » moved with its rule, the rule its rhythm alone', () => {
    const { changes, exceptions } = rhythmChanges({ recurrence: shiftedRoutineRule(read, start, '2026-11-23', '2026-11-24', false), startDate: '2026-11-03' }, [], start);
    expect(ruleExceptions(changes.recurrence as Recurrence)).toEqual([]);
    expect(changes.recurrence?.weekdays).toEqual([2]);
    expect(exceptions).toEqual([
      { date: '2026-11-10', kind: 'NONE', times: null },
      { date: '2026-12-01', kind: 'NONE', times: null },
    ]);
  });

  it('« Celle-ci et les suivantes »: those before the cut kept, nothing lost or written over, those after it moved', () => {
    const kept = [cancelled2, deleted9];
    const before = ruleEndedBefore(read, start, '2026-11-23')!;
    const after = shiftedRoutineRule(read, start, '2026-11-23', '2026-11-24', true);
    const cases = [
      { from: null, recurrence: before, slots: MOMENTS, condition: null, opens: null },
      { from: '2026-11-24', recurrence: after, slots: MOMENTS, condition: null, opens: null },
    ];
    const { changes, exceptions } = rhythmChanges({ cases }, kept, start);
    expect(changes.cases?.every((item) => !ruleExceptions(item.recurrence as Recurrence).length)).toBe(true);
    expect(exceptions).toEqual([cancelled2, deleted9, { date: '2026-12-01', kind: 'NONE', times: null }]);
  });
});

describe('new hours from the calendar (« Toutes », « Celle-ci et les suivantes »)', () => {
  it('a range shorter than the « Durée » of the moment is refused', () => {
    const moment = { fromTime: '08:00', dueTime: '09:00', duration: 30, optional: false };
    expect(() => hoursChanged(moment, { fromTime: '08:00', dueTime: '08:15' })).toThrow('La durée de la routine (30 min) dépasse la nouvelle plage : changez la durée dans la routine.');
    expect(hoursChanged(moment, { fromTime: '10:00', dueTime: '10:30' })).toMatchObject({ fromTime: '10:00', dueTime: '10:30', duration: 30 });
  });
});
