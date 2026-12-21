import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, scheduleSlotsOn, type PeriodTask } from '@ordo/shared';
import type { Routine, RoutineOccurrence } from '../src/features/routines/api';
import type { Task } from '../src/features/tasks/api';
import { agendaMomentDays, agendaRoutineMoments, dayBlockRoutines, dayBlockTasks, lateRoutineBlockKey, lateRoutineMoments, routineBlockKey, routineMomentDays, taskBlockKey, taskDaysRange } from '../src/features/calendar/lib/day-block-items';

// What the agenda places as blocks (`docs/features/activities/calendar.md`, « Ce que l’agenda affiche »):
// the tasks looking for a day with their days, the days they read, the moments of the routines.

/** Today: Monday 23 November 2026. */
const TODAY = '2026-11-23';
/** « Moi »: the contributor of the user. */
const ME_ID = 'ann';
const PRIORITIES = [{ id: 'high' }, { id: 'low' }];
const NO_SLOTS = scheduleSlotsOn([]);

/**
 * A task of the test, open, of nobody: what `dayBlockTasks` reads, and the rest of its fields left out.
 * @param {string} id Task.
 * @param {Record<string, unknown>} [fields] Its fields. Optional.
 * @returns {Task} Task.
 */
const task = (id: string, fields: Record<string, unknown> = {}): Task =>
  ({
    id,
    assigneeIds: [],
    effectiveMinDate: '2026-11-20',
    startDate: null,
    endDate: null,
    dueDay: '2026-11-25',
    closed: false,
    archived: false,
    duration: 30,
    slotCondition: null,
    hours: null,
    priorityId: null,
    position: 0,
    blockedByIds: [],
    ...fields,
  }) as unknown as Task;

/**
 * Tasks placed from some tasks: their days, by task.
 * @param {Task[]} tasks Tasks.
 * @param {string | null} [meId] « Moi ». Optional. Default = ME_ID.
 * @returns {Record<string, string[]>} Days, by task.
 */
const daysOf = (tasks: Task[], meId: string | null = ME_ID) =>
  Object.fromEntries(dayBlockTasks({ tasks, priorities: PRIORITIES, meId, slotsOn: NO_SLOTS, today: TODAY }).map((placed) => [placed.item.itemId, placed.days.map((day) => day.day)]));

/** « Horaires » of a task on Tuesdays 14:00–16:00. */
const TUESDAY_AFTERNOONS = { cases: [{ start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [2] }, times: { allDay: false, ranges: [{ start: '14:00', end: '16:00' }] } }], exceptions: [] };

describe('dayBlockTasks', () => {
  it('a task with a « Durée » looks for a day from today (its « Ouverture » past) to its real « Échéance », its block keyed by the task', () => {
    const [placed] = dayBlockTasks({ tasks: [task('t', { priorityId: 'low', position: 4, blockedByIds: ['b'] })], priorities: PRIORITIES, meId: ME_ID, slotsOn: NO_SLOTS, today: TODAY });
    expect(placed.due).toBe(true);
    expect(placed.days).toEqual([
      { day: '2026-11-23', windows: null },
      { day: '2026-11-24', windows: null },
      { day: '2026-11-25', windows: null },
    ]);
    expect(placed.item).toEqual({
      key: taskBlockKey('t'),
      kind: 'task',
      itemId: 't',
      assigneeIds: [],
      duration: 30,
      windows: null,
      priority: 1,
      position: 4,
      after: ['b'],
      anytime: true,
      late: false,
      dueDate: '2026-11-25',
    });
  });

  it('those of « Moi » or of nobody; not those of others, nor any assigned one without « Moi »', () => {
    const tasks = [task('nobody'), task('mine', { assigneeIds: [ME_ID, 'bob'] }), task('others', { assigneeIds: ['bob'] })];
    expect(Object.keys(daysOf(tasks))).toEqual(['nobody', 'mine']);
    expect(Object.keys(daysOf(tasks, null))).toEqual(['nobody']);
  });

  it('none without « Durée » nor range, nor closed, archived, finished or without dates', () => {
    expect(
      daysOf([
        task('no-duration', { duration: null }),
        task('closed', { closed: true }),
        task('archived', { archived: true }),
        task('finished', { endDate: '2026-11-22' }),
        task('no-date', { effectiveMinDate: null, dueDay: null }),
      ]),
    ).toEqual({});
  });

  it('a range alone is enough; a day its range leaves no window is left out', () => {
    const [placed] = dayBlockTasks({ tasks: [task('t', { duration: null, hours: TUESDAY_AFTERNOONS })], priorities: PRIORITIES, meId: ME_ID, slotsOn: NO_SLOTS, today: TODAY });
    expect(placed.days).toEqual([{ day: '2026-11-24', windows: [{ start: 14 * 60, end: 16 * 60 }] }]);
    expect(placed.item.duration).toBeNull();
    // Its range on no day of its days: no day at all.
    expect(daysOf([task('t', { hours: TUESDAY_AFTERNOONS, dueDay: '2026-11-23' })])).toEqual({});
  });

  it('without « Horaires », or late: in the free zones (« N’importe quand »), by its real « Échéance »; late without « Durée » nor range too', () => {
    const items = dayBlockTasks({
      tasks: [task('free'), task('hours', { hours: TUESDAY_AFTERNOONS }), task('late-short', { dueDay: '2026-11-20', duration: null }), task('late-hours', { dueDay: '2026-11-20', hours: TUESDAY_AFTERNOONS })],
      priorities: PRIORITIES,
      meId: ME_ID,
      slotsOn: NO_SLOTS,
      today: TODAY,
    });
    // Late with « Horaires » leaving no window today: no day (it cannot be done today).
    expect(items.map(({ item, days }) => [item.itemId, item.anytime, item.late, item.dueDate, days.map((day) => day.day)])).toEqual([
      ['free', true, false, '2026-11-25', ['2026-11-23', '2026-11-24', '2026-11-25']],
      ['hours', false, false, '2026-11-25', ['2026-11-24']],
      ['late-short', true, true, '2026-11-20', ['2026-11-23']],
    ]);
  });

  it('a priority unknown or none: no rank', () => {
    const items = dayBlockTasks({ tasks: [task('a', { priorityId: 'high' }), task('b', { priorityId: 'gone' }), task('c')], priorities: PRIORITIES, meId: ME_ID, slotsOn: NO_SLOTS, today: TODAY }).map(
      (placed) => placed.item.priority,
    );
    expect(items).toEqual([0, null, null]);
  });
});

describe('taskDaysRange', () => {
  /**
   * A task looking for a day on some days.
   * @param {string[]} days Its days.
   * @returns {PeriodTask} Task.
   */
  const looking = (days: string[]) => ({ due: true, days: days.map((day) => ({ day, windows: null })), item: {} }) as unknown as PeriodTask;

  it('none without task', () => {
    expect(taskDaysRange([], TODAY)).toBeNull();
  });

  it('from the day before today (its night) to the last day of the tasks', () => {
    expect(taskDaysRange([looking(['2026-11-23', '2026-11-30']), looking(['2026-11-24', '2026-12-02']), looking(['2026-11-25'])], TODAY)).toEqual({ from: '2026-11-22', to: '2026-12-02' });
  });
});

describe('dayBlockRoutines', () => {
  /**
   * A routine of the test, at the top level, of nobody, without condition.
   * @param {string} id Routine.
   * @param {Record<string, unknown>} [fields] Its fields. Optional.
   * @returns {Routine} Routine.
   */
  const routine = (id: string, fields: Record<string, unknown> = {}): Routine =>
    ({
      id,
      parentId: null,
      archived: false,
      position: 0,
      slotCondition: null,
      cases: null,
      moments: [{ fromTime: '08:00', dueTime: '09:00' }],
      inheritedFields: [],
      assigneeIds: [],
      priorityId: null,
      requiredIds: [],
      travelBefore: 0,
      travelAfter: 0,
      ...fields,
    }) as unknown as Routine;

  /**
   * A moment of an occurrence of the test, 08:00–09:00 of 20 minutes, possible, its window its own hours.
   * @param {Record<string, unknown>} [fields] Its fields. Optional.
   * @returns {Record<string, unknown>} Moment.
   */
  const moment = (fields: Record<string, unknown> = {}) => {
    const slot = { index: 0, fromTime: '08:00', dueTime: '09:00', possible: true, endDays: 0, endTime: null, duration: 20, at: null, ...fields };
    return { windows: [{ fromTime: slot.fromTime, dueTime: slot.dueTime }], ...slot };
  };

  /**
   * An occurrence of a routine on Tuesday 24 November 2026 (identified by the 23rd: moved), one moment 08:00–09:00 of 20 minutes.
   * @param {string} routineId Routine.
   * @param {Record<string, unknown>} [fields] Its fields. Optional.
   * @param {Record<string, unknown>} [slot] Fields of its moment. Optional.
   * @returns {RoutineOccurrence} Occurrence.
   */
  const occurrence = (routineId: string, fields: Record<string, unknown> = {}, slot: Record<string, unknown> = {}): RoutineOccurrence =>
    ({
      routineId,
      date: '2026-11-23',
      shownDate: '2026-11-24',
      lastDate: '2026-11-24',
      lateFrom: '2026-11-24T23:00:00.000Z',
      archived: false,
      cancelled: false,
      slots: [moment(slot)],
      ...fields,
    }) as unknown as RoutineOccurrence;

  /**
   * Keys of the moments placed.
   * @param {Routine[]} routines Routines.
   * @param {RoutineOccurrence[]} occurrences Occurrences.
   * @returns {string[]} Keys.
   */
  const keys = (routines: Routine[], occurrences: RoutineOccurrence[]) => dayBlockRoutines({ routines, occurrences, priorities: PRIORITIES }).map((entry) => entry.item.key);

  it('each moment on the day its occurrence shows, keyed by the day that identifies it, with its window and what it reads of its routine', () => {
    const routines = [routine('r', { priorityId: 'high', assigneeIds: [ME_ID], requiredIds: ['other'], travelBefore: 5, travelAfter: 10 })];
    expect(dayBlockRoutines({ routines, occurrences: [occurrence('r')], priorities: PRIORITIES })).toEqual([
      {
        day: '2026-11-24',
        item: {
          key: routineBlockKey('r', '2026-11-23', 0),
          kind: 'routine',
          itemId: 'r',
          assigneeIds: [ME_ID],
          duration: 20,
          windows: [{ start: 8 * 60, end: 9 * 60 }],
          priority: 0,
          position: 0,
          after: ['other'],
          travelBefore: 5,
          travelAfter: 10,
          travelWithin: false,
          at: null,
        },
      },
    ]);
  });

  it('leaves out the occurrences cancelled or archived, those of a routine unknown, and the moments without « Durée » nor hours', () => {
    const routines = [routine('r')];
    expect(keys(routines, [occurrence('r', { cancelled: true }), occurrence('r', { archived: true }), occurrence('gone')])).toEqual([]);
    expect(keys(routines, [occurrence('r', {}, { duration: null, fromTime: null, dueTime: null })])).toEqual([]);
    // Hours alone, or a « Durée » alone: placed.
    expect(keys(routines, [occurrence('r', {}, { duration: null })])).toEqual([routineBlockKey('r', '2026-11-23', 0)]);
    expect(keys(routines, [occurrence('r', {}, { fromTime: null, dueTime: null })])).toEqual([routineBlockKey('r', '2026-11-23', 0)]);
  });

  it('leaves out a parent routine (with a sub-routine not archived), not one whose sub-routines are all archived', () => {
    const occurrences = [occurrence('parent'), occurrence('child'), occurrence('alone')];
    expect(keys([routine('parent'), routine('child', { parentId: 'parent' }), routine('alone', { position: 1 })], occurrences)).toEqual([
      routineBlockKey('child', '2026-11-23', 0),
      routineBlockKey('alone', '2026-11-23', 0),
    ]);
    expect(keys([routine('parent'), routine('child', { parentId: 'parent', archived: true }), routine('alone', { position: 1 })], occurrences)).toHaveLength(3);
  });

  it('ranks the routines in their manual order (a sub-routine under its parent); its travel within the hours of its schedules with a condition', () => {
    const routines = [routine('second', { position: 1 }), routine('first', { position: 0, slotCondition: { mode: 'IN' } }), routine('cased', { position: 2, cases: [{ condition: { mode: 'OUT' } }] })];
    const items = dayBlockRoutines({ routines, occurrences: [occurrence('second'), occurrence('first'), occurrence('cased')], priorities: PRIORITIES }).map((entry) => [entry.item.itemId, entry.item.position, entry.item.travelWithin]);
    expect(items).toEqual([
      ['second', 1, false],
      ['first', 0, true],
      ['cased', 2, true],
    ]);
  });

  it('leaves out a moment possible on no day of its occurrence: a weekly rule on Tuesday and Saturday, one moment for each day', () => {
    const tuesday = occurrence('r', {
      slots: [moment({ fromTime: '10:00', dueTime: '19:00' }), moment({ index: 1, fromTime: '10:00', dueTime: '11:30', windows: [], possible: false })],
    });
    expect(dayBlockRoutines({ routines: [routine('r')], occurrences: [tuesday], priorities: PRIORITIES }).map((entry) => [entry.item.key, entry.item.windows])).toEqual([
      [routineBlockKey('r', '2026-11-23', 0), [{ start: 10 * 60, end: 19 * 60 }]],
    ]);
  });

  it('a moment placed by hand: its minute in its range', () => {
    const [entry] = dayBlockRoutines({ routines: [routine('r')], occurrences: [occurrence('r', {}, { at: '08:30' })], priorities: PRIORITIES });
    expect(entry.item.at).toBe(8 * 60 + 30);
  });

  it('« N’importe quand » (no moment with hours of its own): in the free zones of its windows, with or without « Durée »', () => {
    const anyTime = routine('r', { moments: [{ fromTime: null, dueTime: null }] });
    const free = occurrence('r', { dueDate: '2026-11-24' }, { fromTime: null, dueTime: null, duration: null, windows: [{ fromTime: null, dueTime: null }] });
    expect(dayBlockRoutines({ routines: [anyTime], occurrences: [free], priorities: PRIORITIES })[0].item).toMatchObject({ anytime: true, windows: null, duration: null, dueDate: '2026-11-24' });
    // Its windows from its condition, those carried from the day before left out.
    const cut = occurrence('r', {}, { fromTime: null, dueTime: null, windows: [{ fromTime: '00:00', dueTime: '06:00', carried: true }, { fromTime: '09:00', dueTime: '12:00' }, { fromTime: '14:00', dueTime: '16:00' }] });
    expect(dayBlockRoutines({ routines: [anyTime], occurrences: [cut], priorities: PRIORITIES })[0].item.windows).toEqual([
      { start: 9 * 60, end: 12 * 60 },
      { start: 14 * 60, end: 16 * 60 },
    ]);
    // A routine with hours: chained in its window, as before.
    expect(dayBlockRoutines({ routines: [routine('r')], occurrences: [occurrence('r')], priorities: PRIORITIES })[0].item.anytime).toBeUndefined();
  });

  it('today, the moments of the routines late now, in the free zones, keyed apart from their occurrence', () => {
    const late = routine('r', {
      done: false,
      currentDate: '2026-11-22',
      currentDueDate: '2026-11-22',
      currentLateFrom: '2026-11-22T10:00:00.000Z',
      slots: [moment({ duration: 15 }), moment({ index: 1, optional: true }), moment({ index: 2, doneAt: '2026-11-22T08:00:00.000Z' })],
    });
    const now = new Date('2026-11-23T09:00:00.000Z');
    const moments = lateRoutineMoments({ routines: [late, routine('on-time', { done: false, currentDate: TODAY, currentDueDate: TODAY, currentLateFrom: '2026-11-23T20:00:00.000Z', slots: [moment()] })], today: TODAY, now, slotsOn: NO_SLOTS });
    expect(moments.map((item) => [item.routine.id, item.slot.index, item.date])).toEqual([['r', 0, '2026-11-22']]);
    expect(dayBlockRoutines({ routines: [late], occurrences: [], priorities: PRIORITIES, late: moments, today: TODAY })).toEqual([
      {
        day: TODAY,
        item: expect.objectContaining({ key: lateRoutineBlockKey('r', '2026-11-22', 0), duration: 15, windows: [{ start: 8 * 60, end: 9 * 60 }], anytime: true, late: true, dueDate: '2026-11-22' }),
      },
    ]);
  });

  it('a moment late today is left out of its occurrence that day (placed apart only), as « Ma journée »', () => {
    const daily = routine('r', { done: false, currentDate: TODAY, currentDueDate: TODAY, currentLateFrom: '2026-11-23T08:00:00.000Z', slots: [moment({ duration: 15 })] });
    const moments = lateRoutineMoments({ routines: [daily], today: TODAY, now: new Date('2026-11-23T09:00:00.000Z'), slotsOn: NO_SLOTS });
    const own = occurrence('r', { date: TODAY, shownDate: TODAY });
    expect(dayBlockRoutines({ routines: [daily], occurrences: [own], priorities: PRIORITIES, late: moments, today: TODAY }).map((entry) => entry.item.key)).toEqual([lateRoutineBlockKey('r', TODAY, 0)]);
  });
});

describe('agendaMomentDays', () => {
  /**
   * A moment of « Faire les courses », its window that day (none: not that day).
   * @param {number} index Moment.
   * @param {boolean} allowed That day allows it.
   * @param {Record<string, unknown>} [fields] Its fields. Optional.
   * @returns {RoutineOccurrence['slots'][number]} Moment.
   */
  const slot = (index: number, allowed: boolean, fields: Record<string, unknown> = {}) =>
    ({ index, fromTime: '10:00', dueTime: '12:00', optional: false, done: false, doneAt: null, windows: allowed ? [{ fromTime: '10:00', dueTime: '12:00' }] : [], possible: true, endDays: null, endTime: null, duration: 30, at: null, ...fields }) as RoutineOccurrence['slots'][number];
  // Open from Wednesday to Sunday: A on Wednesday, B on Saturday and Sunday.
  const days = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map((date, rank) => ({ date, slots: [slot(0, rank === 0), slot(1, rank >= 3)] }));
  const shopping = { shownDate: '2026-11-25', slots: [slot(0, true), slot(1, true)], days } as unknown as RoutineOccurrence;

  it('open several days: each moment not done on each of its days, apart from the day its occurrence shows on', () => {
    expect(agendaMomentDays(shopping).map(({ day, slot: moment, apart }) => [moment.index, day, apart])).toEqual([
      [0, '2026-11-25', false],
      [1, '2026-11-28', true],
      [1, '2026-11-29', true],
    ]);
  });

  it('a moment done: on the day it was done', () => {
    const done = { ...shopping, slots: [slot(0, true), slot(1, true, { done: true, doneAt: '2026-11-26T09:00:00.000Z' })] } as RoutineOccurrence;
    expect(agendaMomentDays(done).map(({ day, slot: moment }) => [moment.index, day])).toEqual([
      [0, '2026-11-25'],
      [1, '2026-11-26'],
    ]);
  });

  it('a moment done out of the days read (the period shows Friday only): on the day it was done, as « Ma journée »', () => {
    const friday = [{ date: '2026-11-27', slots: [slot(0, false), slot(1, false)] }];
    const done = { ...shopping, shownDate: '2026-11-27', days: friday, slots: [slot(0, true, { done: true, doneAt: '2026-11-25T10:00:00.000Z' }), slot(1, true)] } as unknown as RoutineOccurrence;
    expect(agendaMomentDays(done).map(({ day, slot: moment, apart }) => [moment.index, day, apart])).toEqual([[0, '2026-11-25', true]]);
  });

  it('a cancelled occurrence: whole on its day, its moments done too (as « Ma journée »)', () => {
    const cancelled = { ...shopping, cancelled: true, days: [], slots: [slot(0, true, { done: true, doneAt: '2026-11-26T09:00:00.000Z' }), slot(1, true)] } as unknown as RoutineOccurrence;
    expect(agendaMomentDays(cancelled).map(({ day, slot: moment }) => [moment.index, day])).toEqual([
      [0, '2026-11-25'],
      [1, '2026-11-25'],
    ]);
  });

  it('one day only: a moment done another day (late, after midnight in Paris) on the day it was done', () => {
    const single = { ...shopping, days: [], slots: [slot(0, true, { done: true, doneAt: '2026-11-25T23:30:00.000Z' }), slot(1, true)] } as unknown as RoutineOccurrence;
    expect(agendaMomentDays(single).map(({ day, slot: moment }) => [moment.index, day])).toEqual([
      [0, '2026-11-26'],
      [1, '2026-11-25'],
    ]);
  });

  it('a day with only the end of a night started the day before: not one of its days', () => {
    const night = { ...shopping, slots: [slot(0, true)], days: [
      { date: '2026-11-25', slots: [slot(0, true)] },
      { date: '2026-11-26', slots: [slot(0, true, { windows: [{ fromTime: '00:00', dueTime: '02:00', carried: true }] })] },
    ] } as unknown as RoutineOccurrence;
    expect(agendaMomentDays(night).map(({ day }) => day)).toEqual(['2026-11-25']);
  });

  it('one day only (no days): each moment on the day its occurrence shows on', () => {
    expect(agendaMomentDays({ ...shopping, days: [] }).map(({ day, slot: moment }) => [moment.index, day])).toEqual([
      [0, '2026-11-25'],
      [1, '2026-11-25'],
    ]);
  });

  it('its blocks keyed by their day apart, placed by hand only on the day its occurrence shows on', () => {
    const routines = [{ id: 'r', parentId: null, archived: false, position: 0, slotCondition: null, cases: null, moments: [{ fromTime: '10:00', dueTime: '12:00' }], inheritedFields: [], assigneeIds: [], priorityId: null, requiredIds: [], travelBefore: 0, travelAfter: 0 }] as unknown as Routine[];
    const occurrence = { ...shopping, routineId: 'r', date: '2026-11-29', lastDate: '2026-11-29', lateFrom: '2026-11-29T23:00:00.000Z', archived: false, cancelled: false } as RoutineOccurrence;
    expect(dayBlockRoutines({ routines, occurrences: [occurrence], priorities: PRIORITIES }).map((entry) => [entry.day, entry.item.key])).toEqual([
      ['2026-11-25', routineBlockKey('r', '2026-11-29', 0)],
      ['2026-11-28', routineBlockKey('r', '2026-11-29', 1, '2026-11-28')],
      ['2026-11-29', routineBlockKey('r', '2026-11-29', 1, '2026-11-29')],
    ]);
  });
});

describe('agendaRoutineMoments', () => {
  /** « Toutes les semaines le mardi, le samedi · mar. : 10:00–19:00 ; sam. : 10:00–11:30 »: its occurrence of Tuesday. */
  const tuesday = {
    slots: [
      { index: 0, fromTime: '10:00', dueTime: '19:00', optional: false, done: false, doneAt: null, windows: [{ fromTime: '10:00', dueTime: '19:00' }], possible: true, endDays: null, endTime: null, duration: null, at: null, windowsOn: null },
      { index: 1, fromTime: '10:00', dueTime: '11:30', optional: false, done: false, doneAt: null, windows: [], possible: false, endDays: null, endTime: null, duration: null, at: null, windowsOn: null },
    ],
  };

  it('keeps only the moments possible in the occurrence, at their rank', () => {
    expect(agendaRoutineMoments(tuesday).map((slot) => slot.index)).toEqual([0]);
  });

  it('keeps a moment done then made impossible by a change of its routine, cancelled or not; drops it not done', () => {
    const doneImpossible = { ...tuesday.slots[1], done: true, doneAt: '2026-12-01T09:00:00Z' };
    for (const cancelled of [false, true]) {
      const done = { ...tuesday, cancelled, slots: [tuesday.slots[0], doneImpossible] };
      const notDone = { ...tuesday, cancelled };
      expect(agendaRoutineMoments(done).map((slot) => slot.index)).toEqual([0, 1]);
      expect(agendaRoutineMoments(notDone).map((slot) => slot.index)).toEqual([0]);
    }
  });

  it('an occurrence without moment: one moment at any time', () => {
    const [slot] = agendaRoutineMoments({ slots: [] });
    expect(slot).toMatchObject({ index: 0, fromTime: null, dueTime: null, possible: true });
    expect(routineMomentDays({ shownDate: '2026-12-01', lastDate: '2026-12-01', lateFrom: '2026-12-01T23:00:00.000Z' }, slot).parts).toHaveLength(1);
  });
});

describe('routineMomentDays', () => {
  const occurrence = { shownDate: '2026-12-01', lastDate: '2026-12-01', lateFrom: '2026-12-01T18:00:00.000Z' };

  it('a moment shown without window (done, then made impossible by a change of its routine): its own hours', () => {
    const { parts, range } = routineMomentDays(occurrence, { fromTime: '10:00', dueTime: '11:30', windows: [], endDays: null, endTime: null });
    expect(parts.map((part) => [part.on, part.window])).toEqual([['2026-12-01', { fromTime: '10:00', dueTime: '11:30' }]]);
    expect(range).toEqual({ start: 10 * 60, end: 11 * 60 + 30 });
  });

  it('a moment in two windows the same day (« aussi 14:00 »): one day, its first window', () => {
    const { parts } = routineMomentDays(occurrence, { fromTime: '10:00', dueTime: '15:00', windows: [{ fromTime: '10:00', dueTime: '12:00' }, { fromTime: '14:00', dueTime: '15:00' }], endDays: null, endTime: null });
    expect(parts.map((part) => [part.on, part.window])).toEqual([['2026-12-01', { fromTime: '10:00', dueTime: '12:00' }]]);
  });

  it('a moment with its window that day: on that day, its window', () => {
    const { parts, range } = routineMomentDays(occurrence, { fromTime: '10:00', dueTime: '19:00', windows: [{ fromTime: '10:00', dueTime: '19:00' }], endDays: null, endTime: null });
    expect(parts.map((part) => [part.on, part.window])).toEqual([['2026-12-01', { fromTime: '10:00', dueTime: '19:00' }]]);
    expect(range).toEqual({ start: 10 * 60, end: 19 * 60 });
  });
});
