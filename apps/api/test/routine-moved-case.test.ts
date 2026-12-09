import { DEFAULT_RECURRENCE, routineCaseSchema, ruleExceptions, withExceptions, type RoutineCase, type RoutineException } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { changedOccurrenceOn, movedMomentRank, movedOccurrenceCases, exceptionsKeptWithCase, ticksMeaningChanged } from '../src/services/routines/routines';

// An occurrence due by several cases moved « Toutes » or « Celle-ci et les suivantes » from the calendar
// (`docs/business-rules/activities/routines.md`, « Exceptions et déplacements »): only the case of the moment moved shifts.

/**
 * Case every Wednesday (or another rule), one moment.
 * @param {string} fromTime Start of its moment.
 * @param {string} dueTime End of its moment.
 * @param {object} [recurrence] Its rule. Optional. Default = every Wednesday.
 * @returns {RoutineCase} Case.
 */
const wednesdays = (fromTime: string, dueTime: string, recurrence: object = { ...DEFAULT_RECURRENCE, weekdays: [3] }): RoutineCase =>
  routineCaseSchema.parse({ recurrence, slots: [{ fromTime, dueTime, optional: false }] });

const LUNCH = wednesdays('12:00', '14:00');
const DINNER = wednesdays('19:00', '21:00');
const START = '2026-11-04';
const NEW_HOURS = { fromTime: '20:00', dueTime: '20:30', optional: false };

/**
 * Cases in short: weekdays, start of the moment, own first day.
 * @param {RoutineCase[]} cases Cases.
 * @returns {[number[], string | null, string | null][]} Summary.
 */
const short = (cases: RoutineCase[]) => cases.map((item): [number[], string | null, string | null] => [item.recurrence.weekdays, item.slots[0].fromTime, item.from]);

describe('movedOccurrenceCases', () => {
  it('« Toutes », the dinner moved (rank 1) to Thursday: the dinner case alone shifts, with its new hours', () => {
    const moved = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    expect(moved.startDate).toBe(START);
    expect(short(moved.cases)).toEqual([
      [[3], '12:00', null],
      [[4], '20:00', null],
    ]);
  });

  it('« Celle-ci et les suivantes », the lunch moved (rank 0): the lunch case is cut and goes on from Thursday, the dinner stays', () => {
    const moved = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 0, { ...NEW_HOURS, fromTime: '12:30', dueTime: '13:00' }, 'FOLLOWING');
    expect(short(moved.cases)).toEqual([
      [[3], '12:00', null],
      [[4], '12:30', '2026-12-10'],
      [[3], '19:00', null],
    ]);
    expect(moved.cases[0].recurrence.until).toBe('2026-12-08');
  });

  it('moved before the first time: the routine starts as much earlier, the other case keeps the day it counted from', () => {
    const daily = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
    const moved = movedOccurrenceCases([wednesdays('12:00', '14:00', daily), wednesdays('19:00', '21:00', daily)], START, START, '2026-11-02', 1, NEW_HOURS, 'ALL');
    expect(moved.startDate).toBe('2026-11-02');
    expect(moved.cases.map((item) => item.from)).toEqual([START, '2026-11-02']);
  });

  it('a day due by one case: as before, that case shifts', () => {
    const thursdays = wednesdays('19:00', '21:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    const moved = movedOccurrenceCases([LUNCH, thursdays], START, '2026-12-10', '2026-12-11', 0, NEW_HOURS, 'ALL');
    expect(short(moved.cases)).toEqual([
      [[3], '12:00', null],
      [[5], '20:00', null],
    ]);
  });
});

describe('movedOccurrenceCases: ranks, shifts and the other cases', () => {
  /** A case of two moments (lunch, coffee) then a case of one (dinner), every Wednesday. */
  const TWO_MOMENTS = routineCaseSchema.parse({
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [3] },
    slots: [
      { fromTime: '12:00', dueTime: '13:00', optional: false },
      { fromTime: '13:00', dueTime: '14:00', optional: false },
    ],
  });

  it('rank 2 is the first moment of the second case: the dinner case moves', () => {
    const moved = movedOccurrenceCases([TWO_MOMENTS, DINNER], START, '2026-12-09', '2026-12-10', 2, NEW_HOURS, 'ALL');
    expect(moved.moved).toBe(DINNER);
    expect(moved.cases[0]).toEqual(TWO_MOMENTS);
    expect(short([moved.cases[1]])).toEqual([[[4], '20:00', null]]);
  });

  it('rank 1 is the second moment of the first case: that case moves, its second moment with the new hours', () => {
    const moved = movedOccurrenceCases([TWO_MOMENTS, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    expect(moved.moved).toBe(TWO_MOMENTS);
    expect(moved.cases[0].slots.map((slot) => [slot.fromTime, slot.dueTime])).toEqual([
      ['12:00', '13:00'],
      ['20:00', '20:30'],
    ]);
    expect(moved.cases[1]).toEqual(DINNER);
  });

  it('a rank the occurrence does not have is refused', () => {
    expect(() => movedOccurrenceCases([TWO_MOMENTS, DINNER], START, '2026-12-09', '2026-12-10', 3, NEW_HOURS, 'ALL')).toThrow('Moment introuvable ce jour-là.');
  });

  it('moved earlier (Wednesday to Tuesday): the dinner case goes to Tuesdays, from the Tuesday before the first time (`earlierCases`)', () => {
    const moved = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-08', 1, NEW_HOURS, 'ALL');
    expect(moved.startDate).toBe('2026-11-03');
    expect(short(moved.cases)).toEqual([
      [[3], '12:00', START],
      [[2], '20:00', '2026-11-03'],
    ]);
  });

  it('« Celle-ci et les suivantes » on the second case: it is cut and goes on, the first time unchanged', () => {
    const moved = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'FOLLOWING');
    expect(moved.startDate).toBe(START);
    expect(short(moved.cases)).toEqual([
      [[3], '12:00', null],
      [[3], '19:00', null],
      [[4], '20:00', '2026-12-10'],
    ]);
  });

  it('the other case keeps its own end and its occurrences « supprimées »', () => {
    const lunch: RoutineCase = {
      ...LUNCH,
      recurrence: withExceptions({ ...LUNCH.recurrence, until: '2027-03-31' }, [{ date: '2026-12-16', kind: 'NONE' }]),
    };
    for (const scope of ['ALL', 'FOLLOWING'] as const) {
      const moved = movedOccurrenceCases([lunch, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, scope);
      expect(moved.cases[0]).toEqual(lunch);
    }
  });
});

describe('exceptionsKeptWithCase: the exceptions of the other cases stay', () => {
  const CASES = [LUNCH, DINNER];
  const lunchTimes = { fromTime: '12:30', dueTime: '13:30' };
  const dinnerTimes = { fromTime: '20:00', dueTime: '20:30' };
  /**
   * Exception « modifiée » of a day, its times.
   * @param {string} date Day.
   * @param {RoutineException['times']} times Times by rank.
   * @param {string} [startDate] New day. Optional. Default = its own.
   * @returns {RoutineException} Exception.
   */
  const changed = (date: string, times: RoutineException['times'], startDate?: string): RoutineException => ({ date, kind: 'MOVED', times, ...(startDate && { startDate }) });

  for (const [scope, keeps] of [
    ['ALL', () => false],
    ['FOLLOWING', (move: RoutineException) => move.date < '2026-12-09'],
  ] as const) {
    it(`${scope}, the dinner moved: the lunch changed, moved or cancelled stays; the dinner's entries go`, () => {
      const shifted = movedOccurrenceCases(CASES, START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, scope);
      const exceptions: RoutineException[] = [
        changed('2026-12-16', [lunchTimes]),
        changed('2026-12-23', [lunchTimes, dinnerTimes]),
        changed('2026-12-30', [null, dinnerTimes]),
        changed('2027-01-06', [null, dinnerTimes], '2027-01-07'),
        { date: '2027-01-13', kind: 'CANCELLED', times: null },
      ];
      expect(exceptionsKeptWithCase(exceptions, CASES, START, shifted, keeps, '2026-12-09')).toEqual([
        changed('2026-12-16', [lunchTimes]),
        changed('2026-12-23', [lunchTimes]),
        // The dinner hours alone, on its own day: nothing left.
        { ...changed('2027-01-06', null, '2027-01-07') },
        { date: '2027-01-13', kind: 'CANCELLED', times: null },
      ]);
    });
  }

  it('the lunch moved: the dinner entries move up to rank 0', () => {
    const shifted = movedOccurrenceCases(CASES, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    expect(exceptionsKeptWithCase([changed('2026-12-16', [lunchTimes, dinnerTimes])], CASES, START, shifted, () => false, '2026-12-09')).toEqual([changed('2026-12-16', [dinnerTimes])]);
  });

  it('the dinner joining a day of the lunch before it in the order of the cases: the lunch entry moves to its new rank', () => {
    // Dinner first in the order, on Wednesdays; lunch on Thursdays: the dinner moved to Thursday comes before the lunch.
    const thursdayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    const cases = [DINNER, thursdayLunch];
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    expect(exceptionsKeptWithCase([changed('2026-12-17', [lunchTimes])], cases, START, shifted, () => false, '2026-12-09')).toEqual([changed('2026-12-17', [null, lunchTimes])]);
  });

  it('a day only the moved case is due on: its exceptions go with it; a day it is not due on: kept', () => {
    const mondays = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [1] });
    const shifted = movedOccurrenceCases([mondays, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    const exceptions: RoutineException[] = [changed('2026-12-14', [lunchTimes]), changed('2026-12-16', [dinnerTimes]), { date: '2026-12-23', kind: 'NONE', times: null }];
    expect(exceptionsKeptWithCase(exceptions, [mondays, DINNER], START, shifted, () => false, '2026-12-09')).toEqual([changed('2026-12-14', [lunchTimes])]);
  });

  it('a weekly case on Monday and Wednesday of which the Wednesday moves: the exceptions of its Mondays stay', () => {
    const twoDays = wednesdays('19:00', '21:00', { ...DEFAULT_RECURRENCE, weekdays: [1, 3] });
    const cases = [LUNCH, twoDays];
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    const monday = changed('2026-12-14', [dinnerTimes]);
    const wednesday = changed('2026-12-16', [lunchTimes, dinnerTimes]);
    expect(exceptionsKeptWithCase([monday, wednesday], cases, START, shifted, () => false, '2026-12-09')).toEqual([monday, changed('2026-12-16', [lunchTimes])]);
  });

  it('kept anyway: before the cut', () => {
    const shifted = movedOccurrenceCases(CASES, START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'FOLLOWING');
    const before = changed('2026-12-02', [null, dinnerTimes]);
    expect(exceptionsKeptWithCase([before], CASES, START, shifted, (move) => move.date < '2026-12-09', '2026-12-09')).toEqual([before]);
  });
});

describe('occurrences « supprimées » of the moved case', () => {
  const DAILY_LUNCH = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, frequency: 'DAILY' });

  it('a deletion of a day it shares stays there, never moved onto the day it goes to', () => {
    // Lunch every day, dinner on Wednesdays; Wednesday 2 December deleted (both): dinner moved « Toutes » to Thursday.
    const deleted = [{ date: '2026-12-02', kind: 'NONE' as const }];
    const cases = [DAILY_LUNCH, DINNER].map((item) => ({ ...item, recurrence: withExceptions(item.recurrence, deleted) }));
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    const dinner = shifted.cases[1];
    expect(dinner.recurrence.weekdays).toEqual([4]);
    expect(ruleExceptions(dinner.recurrence).filter((exception) => exception.kind === 'NONE')).toEqual([]);
    // The lunch keeps it: Wednesday 2 stays deleted, Thursday 3 is not.
    expect(shifted.cases[0]).toEqual(cases[0]);
  });

  it('a deletion of a day it had alone that would land on a day of another case is refused', () => {
    const thursdayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    const deleted = [{ date: '2026-12-02', kind: 'NONE' as const }];
    const cases = [thursdayLunch, DINNER].map((item) => ({ ...item, recurrence: withExceptions(item.recurrence, deleted) }));
    expect(() => movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL')).toThrow(
      'Une occurrence supprimée de ce moment tomberait sur un jour d’un autre cas : retirez d’abord cette suppression.',
    );
  });

  it('… accepted when it lands on a day of no other case', () => {
    const mondayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [1] });
    const deleted = [{ date: '2026-12-02', kind: 'NONE' as const }];
    const cases = [mondayLunch, DINNER].map((item) => ({ ...item, recurrence: withExceptions(item.recurrence, deleted) }));
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    expect(ruleExceptions(shifted.cases[1].recurrence).filter((exception) => exception.kind === 'NONE').map((exception) => exception.date)).toEqual(['2026-12-03']);
  });
});

describe('what moving one case leaves on the day of the occurrence', () => {
  const MONDAY_LUNCH = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [1] });

  it('another case still due on its day: its rows stay there (`originKept`); none: they follow', () => {
    expect(movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL').originKept).toBe(true);
    expect(movedOccurrenceCases([MONDAY_LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL').originKept).toBe(false);
  });

  it('« Toutes » changes what a tick means when the moment ticked leaves its shared day; the lunch ticked keeps its meaning', () => {
    const shifted = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    expect(ticksMeaningChanged([LUNCH, DINNER], START, shifted, [{ day: '2026-12-02', slot: 1 }])).toBe(true);
    expect(ticksMeaningChanged([LUNCH, DINNER], START, shifted, [{ day: '2026-12-02', slot: 0 }])).toBe(false);
    expect(ticksMeaningChanged([LUNCH, DINNER], START, shifted, [])).toBe(false);
  });

  it('the lunch moved: the dinner ticked at rank 1 would become rank 0 (another moment at its rank)', () => {
    const shifted = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    expect(ticksMeaningChanged([LUNCH, DINNER], START, shifted, [{ day: '2026-12-02', slot: 1 }])).toBe(true);
  });

  it('… or on a ticked day it joins where another case is due', () => {
    const thursdayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    const shifted = movedOccurrenceCases([thursdayLunch, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    // The lunch ticked keeps rank 0, but the day gains the dinner, not ticked.
    expect(ticksMeaningChanged([thursdayLunch, DINNER], START, shifted, [{ day: '2026-12-03', slot: 0 }])).toBe(true);
  });

  it('a ticked day shared neither before nor after: ranks keep their meaning', () => {
    const shifted = movedOccurrenceCases([MONDAY_LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    expect(ticksMeaningChanged([MONDAY_LUNCH, DINNER], START, shifted, ['2026-11-30', '2026-12-02', '2026-12-03'].map((day) => ({ day, slot: 0 })))).toBe(false);
  });

  it('every day before and after (two daily cases, one shifted a day): same cases each day, nothing changes', () => {
    const daily = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
    const cases = [wednesdays('12:00', '14:00', daily), wednesdays('19:00', '21:00', daily)];
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    expect(ticksMeaningChanged(cases, START, shifted, [{ day: '2026-12-02', slot: 1 }, { day: '2026-12-05', slot: 0 }])).toBe(false);
  });
});

describe('movedMomentRank: the rank of the moment moved in the occurrence of its new day', () => {
  it('the dinner moved after a case due on its new day: rank 1; alone there: rank 0', () => {
    const thursdayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    expect(movedMomentRank(movedOccurrenceCases([thursdayLunch, DINNER], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL'), '2026-12-10')).toBe(1);
    expect(movedMomentRank(movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL'), '2026-12-10')).toBe(0);
  });
});

describe('exceptions of a case moved as a whole', () => {
  const DAILY = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
  /**
   * Exception « modifiée » of a day, its times.
   * @param {string} date Day.
   * @param {RoutineException['times']} times Times by rank.
   * @param {string} [startDate] New day. Optional. Default = its own.
   * @returns {RoutineException} Exception.
   */
  const changed = (date: string, times: RoutineException['times'], startDate?: string): RoutineException => ({ date, kind: 'MOVED', times, ...(startDate && { startDate }) });
  const hours = { fromTime: '20:00', dueTime: '20:30' };

  it('one case: exactly as a rule moved (only those kept anyway), « Toutes » +1 and « Celle-ci et les suivantes »', () => {
    const daily = wednesdays('19:00', '21:00', DAILY);
    const exceptions = [changed('2026-12-01', [hours]), changed('2026-12-15', [hours]), { date: '2026-12-20', kind: 'CANCELLED' as const, times: null }];
    for (const [scope, keeps] of [
      ['ALL', () => false],
      ['FOLLOWING', (move: RoutineException) => move.date < '2026-12-09'],
    ] as const) {
      const shifted = movedOccurrenceCases([daily], START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, scope);
      expect(exceptionsKeptWithCase(exceptions, [daily], START, shifted, keeps, '2026-12-09')).toEqual(exceptions.filter(keeps));
    }
  });

  it('a daily dinner moved a day with a lunch on Wednesdays: the days it has alone lose their exceptions, the shared ones keep the lunch’s', () => {
    const dinner = wednesdays('19:00', '21:00', DAILY);
    const lunch = { fromTime: '12:30', dueTime: '13:30' };
    const shifted = movedOccurrenceCases([LUNCH, dinner], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    const exceptions = [changed('2026-12-15', [hours]), changed('2026-12-16', [lunch, hours])];
    expect(exceptionsKeptWithCase(exceptions, [LUNCH, dinner], START, shifted, () => false, '2026-12-09')).toEqual([changed('2026-12-16', [lunch])]);
  });

  it('the occurrence moved alone before (Wednesday to Friday), then « Toutes » +3: its exception goes', () => {
    const moved = changed('2026-12-02', null, '2026-12-04');
    const shifted = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-02', '2026-12-05', 1, NEW_HOURS, 'ALL');
    expect(exceptionsKeptWithCase([moved], [LUNCH, DINNER], START, shifted, () => false, '2026-12-02')).toEqual([]);
  });
});

describe('deletions and the moved case', () => {
  const MONDAY_LUNCH = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [1] });

  it('a range « supprimée » on the days it has alone stays whole (the days it is not due on left aside)', () => {
    const range = [{ date: '2026-12-15', to: '2026-12-19', kind: 'NONE' as const }];
    const cases = [MONDAY_LUNCH, DINNER].map((item) => ({ ...item, recurrence: withExceptions(item.recurrence, range) }));
    const shifted = movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL');
    const deleted = ruleExceptions(shifted.cases[1].recurrence).filter((exception) => exception.kind === 'NONE');
    expect(deleted).toHaveLength(1);
    expect(deleted[0].to).not.toBeUndefined();
  });

  it('a coming deletion of another case on a day the moved case joins is refused; a past one is not', () => {
    const thursdayLunch = wednesdays('12:00', '14:00', { ...DEFAULT_RECURRENCE, weekdays: [4] });
    const deleted = [{ date: '2026-12-17', kind: 'NONE' as const }];
    const cases = [{ ...thursdayLunch, recurrence: withExceptions(thursdayLunch.recurrence, deleted) }, DINNER];
    expect(() => movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL', null, '2026-12-08')).toThrow(
      'Une occurrence supprimée d’un autre cas tomberait sur ce moment : retirez d’abord cette suppression.',
    );
    expect(() => movedOccurrenceCases(cases, START, '2026-12-09', '2026-12-10', 0, NEW_HOURS, 'ALL', null, '2026-12-20')).not.toThrow();
  });

  it('the moment moved has no rank on a day it is not due on: null (nothing to follow)', () => {
    const shifted = movedOccurrenceCases([LUNCH, DINNER], START, '2026-12-09', '2026-12-10', 1, NEW_HOURS, 'ALL');
    expect(movedMomentRank(shifted, '2026-12-09')).toBeNull();
  });
});

describe('changedOccurrenceOn: the occurrence the panel follows after the move', () => {
  it('its new day; moved on by a kept exception: where it went; « supprimée » or merged there: no rank', () => {
    expect(changedOccurrenceOn([], '2026-12-10', 1)).toEqual({ date: '2026-12-10', slot: 1 });
    expect(changedOccurrenceOn([{ date: '2026-12-10', kind: 'MOVED', startDate: '2026-12-11', times: null }], '2026-12-10', 1)).toEqual({ date: '2026-12-11', slot: 1 });
    expect(changedOccurrenceOn([{ date: '2026-12-10', kind: 'NONE', times: null }], '2026-12-10', 1).slot).toBeNull();
    expect(changedOccurrenceOn([{ date: '2026-12-10', kind: 'MOVED', startDate: '2026-12-16', merged: true, times: null }], '2026-12-10', 1).slot).toBeNull();
  });
});
