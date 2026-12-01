import { DEFAULT_RECURRENCE, ownExceptionsBeside, workScheduleSchema, type RoutineException, type RoutineInput, type WorkScheduleRule } from '@ordo/shared';
import type { WorkSchedule } from '../src/generated/prisma/client';
import { describe, expect, it } from 'vitest';
import { allChecked } from '../src/services/core/lookup';
import { keepsScheduleSlots, sameScheduleSlots } from '../src/services/calendar/work-schedules';
import { sameRoutineTiming, type RoutineTiming } from '../src/services/routines/routine-occurrences';
import { bulkRoutineInput, nestsRoutines, patchedInput } from '../src/services/routines/routines';

/** A sub-routine with values of its own (nothing inherited): moments, repetition, « Ouverture », assignees. */
const OWN: RoutineInput = {
  label: 'Arroser les plantes',
  description: null,
  categoryIds: ['garden'],
  priorityId: 'high',
  typeId: null,
  parentId: 'house',
  startDate: '2026-11-02',
  recurrence: { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 4] },
  fromTime: '08:00',
  dueTime: '09:00',
  slotCondition: null,
  moments: [{ fromTime: '08:00', dueTime: '09:00', optional: false }],
  reminders: [],
  deadTimes: [],
  cases: [],
  opensOn: { mode: 'BEFORE', days: 1 },
  location: 'Jardin',
  locationLat: null,
  locationLon: null,
  links: [],
  travelBefore: 0,
  travelAfter: 0,
  projectId: 'home',
  assigneeIds: ['ann'],
  beneficiaryIds: [],
  beneficiaryRelationIds: [],
  requiredIds: [],
  relatedIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
  inheritedFields: ['PROJECT', 'CATEGORIES'],
  moves: [{ date: '2026-11-05', kind: 'NONE', times: null }],
};

/** A routine without parent, with its own values. */
const TOP: RoutineInput = { ...OWN, label: 'Ménage', parentId: null, inheritedFields: [] };

describe('« Rétablir l’héritage » of one sub-routine (its panel menu, a cell)', () => {
  it('a field of its own made inherited again: listed, its other fields unchanged', () => {
    const input = patchedInput(OWN, {}, { inherit: ['MOMENTS'] });
    expect(input.inheritedFields).toEqual(['PROJECT', 'CATEGORIES', 'MOMENTS']);
    expect(input.moments).toEqual(OWN.moments);
  });

  it('several fields at once: repetition, « Ouverture », assignees', () => {
    const input = patchedInput(OWN, {}, { inherit: ['RECURRENCE', 'OPENS_ON', 'ASSIGNEES'] });
    expect([...(input.inheritedFields ?? [])].sort()).toEqual(['ASSIGNEES', 'CATEGORIES', 'OPENS_ON', 'PROJECT', 'RECURRENCE']);
  });

  it('« Vider » on a routine without parent leaves it as it is', () => {
    const input = patchedInput(TOP, {}, { clear: ['MOMENTS', 'ASSIGNEES', 'MOVES'] });
    expect(input.moments).toEqual(TOP.moments);
    expect(input.assigneeIds).toEqual(TOP.assigneeIds);
    expect(input.inheritedFields).toEqual([]);
  });
});

describe('« Héritage… » of several routines at once (`bulkRoutineInput`)', () => {
  const change = { inheritFields: ['MOMENTS', 'RECURRENCE', 'OPENS_ON', 'ASSIGNEES'], clearFields: [] } as const;

  it('each sub-routine takes the fields chosen from its parent, its own values kept unused', () => {
    const second: RoutineInput = { ...OWN, label: 'Tailler', inheritedFields: [] };
    const inputs = [OWN, second].map((routine, index) => bulkRoutineInput(routine, undefined, { inheritFields: [...change.inheritFields], clearFields: [] }, `r${index}`));
    expect([...(inputs[0].inheritedFields ?? [])].sort()).toEqual(['ASSIGNEES', 'CATEGORIES', 'MOMENTS', 'OPENS_ON', 'PROJECT', 'RECURRENCE']);
    expect([...(inputs[1].inheritedFields ?? [])].sort()).toEqual(['ASSIGNEES', 'MOMENTS', 'OPENS_ON', 'RECURRENCE']);
    expect(inputs.map((input) => input.moments)).toEqual([OWN.moments, OWN.moments]);
  });

  it('a routine without parent is left as it is: nothing inherited, nothing emptied', () => {
    const input = bulkRoutineInput(TOP, undefined, { inheritFields: ['MOMENTS'], clearFields: ['ASSIGNEES', 'MOVES', 'OPENS_ON'] }, 'top');
    expect(input.inheritedFields).toEqual([]);
    expect(input.assigneeIds).toEqual(TOP.assigneeIds);
    expect(input.opensOn).toEqual(TOP.opensOn);
    expect(input.moves).toEqual(TOP.moves);
  });

  it('« Vider » on a sub-routine empties the field, its own from then on', () => {
    const input = bulkRoutineInput(OWN, undefined, { clearFields: ['ASSIGNEES', 'OPENS_ON'] }, 'r');
    expect(input.assigneeIds).toEqual([]);
    expect(input.opensOn).toBeNull();
    expect(input.inheritedFields).toEqual(['PROJECT', 'CATEGORIES']);
  });

  it('the first time and the repetition are never emptied, even with routines without parent in the selection', () => {
    expect(() => bulkRoutineInput(TOP, undefined, { clearFields: ['RECURRENCE'] }, 'top')).toThrow();
  });

  it('a selection holding a routine and one of its sub-routines is saved one by one (what one inherits follows the other)', () => {
    const parentOf = new Map<string, string | null>([
      ['grand', null],
      ['house', 'grand'],
      ['plants', 'house'],
      ['other', null],
    ]);
    expect(nestsRoutines(['house', 'plants'], parentOf)).toBe(true);
    expect(nestsRoutines(['grand', 'plants'], parentOf)).toBe(true);
    expect(nestsRoutines(['plants', 'other'], parentOf)).toBe(false);
  });

  it('exceptions inherited again: those of its own on days its parent binds go, the others stay', () => {
    const input = bulkRoutineInput(OWN, undefined, { inheritFields: ['MOVES'] }, 'r');
    expect(input.inheritedFields).toContain('MOVES');
    const parent: RoutineException[] = [
      { date: '2026-11-05', kind: 'CANCELLED', times: null },
      { date: '2026-11-12', kind: 'MOVED', startDate: '2026-11-12', times: [{ fromTime: '10:00', dueTime: '11:00' }] },
    ];
    const own: RoutineException[] = [
      { date: '2026-11-05', kind: 'NONE', times: null },
      { date: '2026-11-12', kind: 'NONE', times: null },
      { date: '2026-11-19', kind: 'NONE', times: null },
    ];
    // The 5th: « annulée » by its parent, binding it; the 12th: only other hours there, its own stays.
    expect(ownExceptionsBeside(parent, own).map((exception) => exception.date)).toEqual(['2026-11-12', '2026-11-19']);
  });
});

/** Weekly on Monday and Thursday. */
const WEEKLY = { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 4] };

/**
 * Same object, its keys in the reverse order (as PostgreSQL may give back a stored JSON).
 * @param {object} value Object.
 * @returns {object} Object.
 */
const reversed = (value: object): object => Object.fromEntries(Object.entries(value).reverse());

/** Stored timing of a routine (its JSON keys in another order than given). */
const STORED: RoutineTiming = {
  id: 'r',
  parentId: 'house',
  inheritedFields: ['PROJECT', 'MOVES'],
  startDate: new Date('2026-11-02T00:00:00Z'),
  recurrence: reversed(WEEKLY),
  cases: [],
  moves: [{ kind: 'NONE', date: '2026-11-05', times: null }],
  fromTime: '08:00',
  dueTime: '09:00',
  scheduleIds: [],
  excludedScheduleIds: [],
  moments: [{ dueTime: '09:00', fromTime: '08:00', optional: false }],
  slotCondition: null,
  opensOn: { days: 1, mode: 'BEFORE' },
};

describe('a save that leaves the occurrences as they are checks none of them (`sameRoutineTiming`)', () => {
  it('a label, people or links changed: same timing, whatever the order of the keys', () => {
    const next: RoutineTiming = {
      ...STORED,
      recurrence: WEEKLY,
      moves: [{ date: '2026-11-05', kind: 'NONE', times: null }],
      moments: [{ fromTime: '08:00', dueTime: '09:00', optional: false }],
      opensOn: { mode: 'BEFORE', days: 1 },
    };
    expect(sameRoutineTiming(STORED, next)).toBe(true);
  });

  it('its moments, its repetition, its exceptions or its « Ouverture » changed: checked', () => {
    expect(sameRoutineTiming(STORED, { ...STORED, moments: [{ fromTime: '10:00', dueTime: '11:00', optional: false }] })).toBe(false);
    expect(sameRoutineTiming(STORED, { ...STORED, recurrence: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' } })).toBe(false);
    expect(sameRoutineTiming(STORED, { ...STORED, moves: [] })).toBe(false);
    expect(sameRoutineTiming(STORED, { ...STORED, opensOn: null })).toBe(false);
  });

  it('a field of its « quand » inherited again, or another parent: checked', () => {
    expect(sameRoutineTiming(STORED, { ...STORED, inheritedFields: ['PROJECT', 'MOVES', 'MOMENTS'] })).toBe(false);
    expect(sameRoutineTiming(STORED, { ...STORED, parentId: 'other' })).toBe(false);
    // A field outside its « quand » (its project): same occurrences.
    expect(sameRoutineTiming(STORED, { ...STORED, inheritedFields: ['MOVES'] })).toBe(true);
  });
});

describe('a schedule renamed keeps its slots (`sameScheduleSlots`): the routines are not checked again', () => {
  const rule: WorkScheduleRule = {
    id: 's',
    label: 'Travail',
    startDate: '2026-01-05',
    endDate: null,
    cases: [{ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 2, 3, 4, 5] }, times: { allDay: false, ranges: [{ start: '09:00', end: '17:00' }] } }],
    exceptions: [],
    typeId: null,
    ephemeris: false,
    unavailable: false,
  };

  it('its label changed: same slots', () => {
    expect(sameScheduleSlots(rule, { ...rule, label: 'Bureau' })).toBe(true);
  });

  it('its hours, its period or its kind changed: other slots', () => {
    expect(sameScheduleSlots(rule, { ...rule, cases: [{ ...rule.cases[0], times: { allDay: false, ranges: [{ start: '10:00', end: '17:00' }] } }] })).toBe(false);
    expect(sameScheduleSlots(rule, { ...rule, endDate: '2026-12-31' })).toBe(false);
    expect(sameScheduleSlots(rule, { ...rule, unavailable: true })).toBe(false);
  });
});

describe('checks of a save run at once (`allChecked`)', () => {
  it('the refusal of the first check in the order given wins, whichever ends first', async () => {
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error('first')), 20));
    const early = Promise.reject(new Error('second'));
    await expect(allChecked([late, early])).rejects.toThrow('first');
  });

  it('gives what each check gives, in order', async () => {
    await expect(allChecked([Promise.resolve(1), Promise.resolve(2)])).resolves.toEqual([1, 2]);
  });
});

describe('a schedule renamed, as stored and read back (`keepsScheduleSlots`)', () => {
  /** A schedule sent by the app (as a form gives it). */
  const input = {
    label: 'Travail',
    startDate: '2026-01-05',
    endDate: null,
    cases: [{ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 2, 3, 4, 5] }, times: { allDay: false, ranges: [{ start: '09:00', end: '17:00' }] } }],
    exceptions: [],
  };
  const parsed = workScheduleSchema.parse(input);
  /** Its JSON as PostgreSQL gives it back: every key in another order. */
  const reorder = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reorder(item)])) : value;
  const stored = {
    id: 's',
    label: 'Travail',
    typeId: null,
    ephemeris: false,
    unavailable: false,
    startDate: new Date('2026-01-05T00:00:00Z'),
    endDate: null,
    intervalWeeks: 1,
    slots: [],
    pauses: [],
    cases: reorder(JSON.parse(JSON.stringify(parsed.cases))),
    exceptions: [],
    reminders: [],
    archivedAt: null,
  } as unknown as WorkSchedule;

  it('its label changed: the data written keep its slots', () => {
    expect(keepsScheduleSlots(stored, { label: 'Bureau', startDate: new Date('2026-01-05T00:00:00Z'), endDate: null, cases: parsed.cases, exceptions: [], typeId: null, ephemeris: false, unavailable: false, intervalWeeks: 1, slots: [], pauses: [] })).toBe(true);
  });

  it('its hours changed: other slots', () => {
    const cases = [{ ...parsed.cases[0], times: { allDay: false, ranges: [{ start: '10:00', end: '17:00' }] } }];
    expect(keepsScheduleSlots(stored, { label: 'Travail', cases })).toBe(false);
  });
});
