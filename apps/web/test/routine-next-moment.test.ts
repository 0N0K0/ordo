import { DEFAULT_RECURRENCE, routineDayEntries, twoDigits, type TimeWindow } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { Routine, RoutineOccurrence } from '../src/features/routines/api';
import { currentRoutineState, exceptionMomentTimes, momentsAtHour, routineAtOccurrence, routineCellState, routinesToDo, windowOf } from '../src/features/routines/lib/routine-format';
import { occurrenceOpensWords } from '../src/features/routines/lib/routine-view';
import { routineTickButtons } from '../src/features/routines/lib/routine-tick-buttons';

/**
 * Instant of 9 December 2026 at an hour of Paris (UTC+1 in December).
 * @param {string} hour Hour (HH:MM).
 * @returns {Date} Instant.
 */
const at = (hour: string) => new Date(`2026-12-09T${twoDigits(Number(hour.slice(0, 2)) - 1)}:${hour.slice(3)}:00Z`);

// What the « Échéance » column tells of a routine due today (`momentsAtHour`, `windowOf`): the next moment to do with
// its window, a moment whose windows are over unticked shown late before it; never the next occurrence while something
// remains to do today.

/**
 * Moment of today of the current occurrence, as the API gives it.
 * @param {number} index Rank.
 * @param {string} fromTime Start of its window today.
 * @param {string} dueTime End of its window today.
 * @param {boolean} [done] Ticked. Optional. Default = false.
 * @returns {Routine['slots'][number]} Moment.
 */
const slot = (index: number, fromTime: string, dueTime: string, done = false) =>
  ({ index, fromTime, dueTime, optional: false, done, doneAt: null, windows: [{ fromTime, dueTime }], possible: true, endDays: null, endTime: null }) as unknown as Routine['slots'][number];

/**
 * The user's routine: every day, lunch 12:00–14:00 (rank 0) and dinner 19:00–21:00 (rank 1), due today.
 * @param {boolean[]} [done] Each moment ticked. Optional. Default = none.
 * @param {string | null} [lateFrom] Instant it is late from. Optional. Default = today 21:00 (Paris).
 * @returns {Routine} Routine.
 */
const meals = (done: boolean[] = [false, false], lateFrom = '2026-12-09T20:00:00.000Z') =>
  ({
    slots: [slot(0, '12:00', '14:00', done[0]), slot(1, '19:00', '21:00', done[1])],
    windowFrom: '12:00',
    windowTo: '14:00',
    hasSubRoutines: false,
    done: done.every(Boolean),
    currentDate: '2026-12-09',
    currentDueDate: '2026-12-09',
    currentLateFrom: lateFrom,
  }) as unknown as Routine;

describe('the next moment of the day to do', () => {
  it('at 08:57: lunch, 12:00–14:00 (not the next occurrence)', () => {
    expect(momentsAtHour(meals(), at('08:57'))).toEqual({ missedAfter: null, next: { fromTime: '12:00', dueTime: '14:00' } });
    expect(currentRoutineState(meals(), new Date('2026-12-09T07:57:00Z'))).toBe('due');
  });

  it('due but not doable now (between its slots, assignees busy): « À faire », its cell greyed; doable: not greyed', () => {
    expect(routineCellState(meals(), false, at('16:00'))).toEqual({ state: 'due', busy: true });
    expect(routineCellState(meals(), true, at('16:00'))).toEqual({ state: 'due', busy: false });
    // Late or done: never greyed.
    expect(routineCellState(meals(), false, at('21:30'))).toEqual({ state: 'late', busy: false });
    expect(routineCellState(meals([true, true]), false, at('16:00'))).toEqual({ state: 'done', busy: false });
  });

  it('at 12:30: lunch, running', () => {
    expect(windowOf(meals(), at('12:30'))).toEqual({ fromTime: '12:00', dueTime: '14:00' });
  });

  it('at 15:00, lunch unticked: lunch late after 14:00, then dinner 19:00–21:00', () => {
    expect(momentsAtHour(meals(), at('15:00'))).toEqual({ missedAfter: '14:00', next: { fromTime: '19:00', dueTime: '21:00' } });
  });

  it('lunch ticked: dinner, even before the end of the lunch window', () => {
    expect(windowOf(meals([true, false]), at('12:30'))).toEqual({ fromTime: '19:00', dueTime: '21:00' });
    expect(momentsAtHour(meals([true, false]), at('15:00')).missedAfter).toBeNull();
  });

  it('at 21:30, nothing ticked: late (the end of its last window)', () => {
    expect(momentsAtHour(meals(), at('21:30'))).toEqual({ missedAfter: '14:00', next: null });
    expect(currentRoutineState(meals(), new Date('2026-12-09T20:30:00Z'))).toBe('late');
  });

  it('its moments all optional, nothing ticked: never late, still to do', () => {
    const optional = { ...meals(), slots: meals().slots.map((moment) => ({ ...moment, optional: true })) } as unknown as Routine;
    expect(currentRoutineState(optional, new Date('2026-12-09T20:30:00Z'))).toBe('due');
    expect(currentRoutineState(optional, new Date('2026-12-11T09:00:00Z'))).toBe('due');
  });

  describe('of the routines of the day, through the times of the day « Ma journée » lists', () => {
    /**
     * The occurrence of the meals due 9 December, each moment its windows that day.
     * @param {Routine} routine Routine.
     * @param {TimeWindow[][]} windows Windows of each moment that day (empty: its condition allows none).
     * @returns {RoutineOccurrence} Occurrence.
     */
    const occurrenceOf = (routine: Routine, windows: TimeWindow[][]) =>
      ({
        routineId: 'r',
        date: '2026-12-09',
        startDate: '2026-12-09',
        dueDate: '2026-12-09',
        lastDate: '2026-12-09',
        lateFrom: routine.currentLateFrom,
        cancelled: false,
        slots: routine.slots.map((moment, index) => ({ ...moment, windows: windows[index] })),
      }) as unknown as RoutineOccurrence;
    /**
     * Whether the routine is of the day, read as the home card reads it (`routinesToDo`).
     * @param {Routine} routine Routine.
     * @param {TimeWindow[][]} windows Windows of each moment that day.
     * @param {string} day Today.
     * @param {Date} now Now.
     * @param {TimeWindow[] | null} allowed Windows its condition allows today (a late one).
     * @returns {boolean} Of the day.
     */
    const ofTheDay = (routine: Routine, windows: TimeWindow[][], day: string, now: Date, allowed: TimeWindow[] | null, more: RoutineOccurrence[] = []) =>
      routinesToDo(routineDayEntries([routine], [occurrenceOf(routine, windows), ...more], day, { today: day, now, allowedToday: () => allowed })).has(routine.id);
    const lunch = [{ fromTime: '12:00', dueTime: '14:00' }];
    const dinner = [{ fromTime: '19:00', dueTime: '21:00' }];
    const meal = (done?: boolean[]) => ({ ...meals(done), id: 'r', parentId: null, archived: false }) as unknown as Routine;

    it('due with a moment allowed today: of the day; none allowed today: not', () => {
      expect(ofTheDay(meal(), [lunch, dinner], '2026-12-09', at('10:00'), null)).toBe(true);
      expect(ofTheDay(meal(), [[], []], '2026-12-09', at('10:00'), null)).toBe(false);
    });

    it('one moment ticked, the other still to do: of the day', () => {
      const ticked = { ...meal([true, false]), slots: meal([true, false]).slots.map((moment, index) => (index === 0 ? { ...moment, doneAt: '2026-12-09T12:00:00Z' } : moment)) } as unknown as Routine;
      expect(ofTheDay(ticked, [lunch, dinner], '2026-12-09', at('13:00'), null)).toBe(true);
    });

    it('late, with hours allowed today: of the day; no hour allowed today: not, as « Ma journée »', () => {
      expect(ofTheDay(meal(), [lunch, dinner], '2026-12-09', at('21:30'), null)).toBe(true);
      expect(ofTheDay(meal(), [lunch, dinner], '2026-12-09', at('21:30'), [])).toBe(false);
    });

    it('done, its next occurrence already open with a moment to do today: of the day, whatever the state of its current one', () => {
      const done = { ...meal([true, true]), slots: meal([true, true]).slots.map((moment) => ({ ...moment, doneAt: '2026-12-09T08:00:00Z' })) } as unknown as Routine;
      expect(ofTheDay(done, [lunch, dinner], '2026-12-09', at('10:00'), null)).toBe(false);
      const next = { ...occurrenceOf(meal(), [lunch, dinner]), date: '2026-12-10', dueDate: '2026-12-10', lastDate: '2026-12-10', lateFrom: '2026-12-10T20:00:00.000Z' } as RoutineOccurrence;
      expect(ofTheDay(done, [lunch, dinner], '2026-12-09', at('10:00'), null, [next])).toBe(true);
      // Its row shows and ticks that occurrence: its buttons not done, its next moment to do.
      const toDo = routinesToDo(routineDayEntries([done], [occurrenceOf(done, [lunch, dinner]), next], '2026-12-09', { today: '2026-12-09', now: at('10:00'), allowedToday: () => null }));
      const shown = routineAtOccurrence(done, toDo.get('r'));
      expect(shown).toMatchObject({ currentDate: '2026-12-10', currentDueDate: '2026-12-10', done: false });
      expect(routineTickButtons(shown).map((button) => button.done)).toEqual([false, false]);
      // Its current occurrence: the routine as it is.
      expect(routineAtOccurrence(done, occurrenceOf(done, [lunch, dinner]))).toBe(done);
    });

    it('optional moments only: of the day on its due day, not once its opening is over', () => {
      const optional = { ...meal(), slots: meal().slots.map((moment) => ({ ...moment, optional: true })) } as unknown as Routine;
      expect(ofTheDay(optional, [lunch, dinner], '2026-12-09', at('21:30'), null)).toBe(true);
      expect(ofTheDay(optional, [lunch, dinner], '2026-12-10', new Date('2026-12-10T09:00:00Z'), null)).toBe(false);
    });
  });

  it('routines with a time of the day still to do: neither done nor cancelled', () => {
    const entry = (id: string, doneAt: string | null, cancelled = false, date = '2026-12-09') => ({ routine: { id, currentDate: '2026-12-09' }, occurrence: { cancelled, date }, slot: { doneAt } }) as unknown as Parameters<typeof routinesToDo>[0][number];
    expect([...routinesToDo([entry('a', null), entry('b', '2026-12-09T08:00:00Z'), entry('c', null, true), entry('b', null)]).keys()]).toEqual(['a', 'b']);
    // Its current occurrence when it has a moment to do there, else the first listed.
    expect(routinesToDo([entry('a', null, false, '2026-12-10'), entry('a', null)]).get('a')?.date).toBe('2026-12-09');
    expect(routinesToDo([entry('a', null, false, '2026-12-10')]).get('a')?.date).toBe('2026-12-10');
  });

  it('without moments to read: the window the API gives', () => {
    const plain = { ...meals(), slots: [] } as unknown as Routine;
    expect(windowOf(plain, at('08:57'))).toEqual({ fromTime: '12:00', dueTime: '14:00' });
  });

  it('a moment running until midnight (no end) is never over that day', () => {
    const evening = { ...meals(), slots: [slot(0, '18:00', null as unknown as string)] } as unknown as Routine;
    expect(momentsAtHour(evening, at('23:30'))).toEqual({ missedAfter: null, next: { fromTime: '18:00', dueTime: null } });
  });
});

describe('moments read only on the day they show', () => {
  it('opened today, due tomorrow, at 15:00: the window the API gives (its moments may be those of tomorrow)', () => {
    const tomorrow = { ...meals(), currentDueDate: '2026-12-10', windowFrom: '19:00', windowTo: '21:00' } as unknown as Routine;
    expect(momentsAtHour(tomorrow, at('15:00'))).toEqual({ missedAfter: null, next: null });
    expect(windowOf(tomorrow, at('15:00'))).toEqual({ fromTime: '19:00', dueTime: '21:00' });
  });

  it('late since yesterday, at 15:00: nothing read on today’s hour', () => {
    const yesterday = { ...meals(), currentDate: '2026-12-08', currentDueDate: '2026-12-08' } as unknown as Routine;
    expect(momentsAtHour(yesterday, at('15:00'))).toEqual({ missedAfter: null, next: null });
    expect(windowOf(yesterday, at('15:00'))).toEqual({ fromTime: '12:00', dueTime: '14:00' });
  });
});

describe('occurrenceOpensWords with several cases due the same day', () => {
  /**
   * Case every Sunday, one moment any time.
   * @param {object | null} opens Its « Ouverture ».
   * @returns {object} Case.
   */
  const sundays = (opens: object | null) => ({ from: null, condition: null, recurrence: { ...DEFAULT_RECURRENCE, weekdays: [7] }, slots: [{ fromTime: null, dueTime: null, optional: false }], opens });
  /**
   * A routine with cases, from a first time.
   * @param {object[]} cases Cases.
   * @param {string} [startDate] First time. Optional. Default = 1 November 2026.
   * @returns {Routine} Routine.
   */
  const withCases = (cases: object[], startDate = '2026-11-01') => ({ cases, startDate, opensOn: null }) as unknown as Routine;
  const occurrence = (startDate: string) => ({ date: '2026-12-13', dueDate: '2026-12-13', startDate, movedFrom: null });

  it('tells the « Ouverture » of the case it opens with, whatever the order of the cases', () => {
    expect(occurrenceOpensWords(withCases([sundays(null), sundays({ mode: 'BEFORE', days: 3 })]), occurrence('2026-12-10'))).toContain('3 jours avant');
  });

  it('kept to the first time of the routine, as the API: the case opening first by its rule still tells its « Ouverture »', () => {
    const late = withCases([sundays({ mode: 'BEFORE', days: 1 }), sundays({ mode: 'BEFORE', days: 3 })], '2026-12-12');
    expect(occurrenceOpensWords(late, occurrence('2026-12-12'))).toContain('veille');
  });

  it('opening with a case without « Ouverture » (alone first): none said', () => {
    expect(occurrenceOpensWords(withCases([sundays(null)]), occurrence('2026-12-13'))).toBeNull();
  });
});

describe('exceptionMomentTimes: one time per moment of the day of an exception « modifiée »', () => {
  const lunch = { fromTime: '12:00', dueTime: '14:00', optional: false };
  const dinner = { fromTime: '19:00', dueTime: '21:00', optional: false };

  it('the dinner changed: lunch keeps its own; the times stored stop at the last changed moment', () => {
    expect(exceptionMomentTimes([null, { fromTime: '20:00', dueTime: '20:30' }], [lunch, dinner])).toEqual([
      { fromTime: '12:00', dueTime: '14:00' },
      { fromTime: '20:00', dueTime: '20:30' },
    ]);
    expect(exceptionMomentTimes([{ fromTime: '12:30', dueTime: '13:00' }], [lunch, dinner])).toEqual([
      { fromTime: '12:30', dueTime: '13:00' },
      { fromTime: '19:00', dueTime: '21:00' },
    ]);
  });

  it('none changed yet: their own; a day without moment: one, any time', () => {
    expect(exceptionMomentTimes(null, [lunch])).toEqual([{ fromTime: '12:00', dueTime: '14:00' }]);
    expect(exceptionMomentTimes(null, [])).toEqual([{ fromTime: null, dueTime: null }]);
  });
});

describe('« Échéance »: a moment allowed another day of its opening only', () => {
  it('does not count today: never read with the hours of that other day', () => {
    const otherDay = { ...slot(0, '08:00', '09:00'), windowsOn: '2026-12-07' } as Routine['slots'][number];
    const today = { ...slot(1, '19:00', '21:00'), windowsOn: '2026-12-09' } as Routine['slots'][number];
    const routine = { slots: [otherDay, today], currentDate: '2026-12-09', currentDueDate: '2026-12-09' } as unknown as Routine;
    // At 10:00, the moment of Monday is neither missed nor next: dinner is next.
    expect(momentsAtHour(routine, at('10:00'))).toEqual({ missedAfter: null, next: { fromTime: '19:00', dueTime: '21:00' } });
  });
});
