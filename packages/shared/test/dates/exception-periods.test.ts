import { describe, expect, it } from 'vitest';
import { eventRepetition } from '../../src/calendar/calendar';
import { changedScheduleSlot, plannedSlots, withScheduleDay, type WorkScheduleRule } from '../../src/calendar/work-schedules';
import { DEFAULT_RECURRENCE, occurrenceDates, storedRepetition, takingPlaceDates } from '../../src/dates/recurrence';
import { changedAmountOn, exceptionOverlapError, notTakingPlaceDays, ownExceptionsAfter, perDayExceptions, skippedDays, withDayApart, withOwnExceptions, type RuleException } from '../../src/dates/rule-exceptions';
import { changesByDay, routineExceptionsSchema, withMove, writtenFromList, type RoutineException } from '../../src/routines/routines';
import { alarmOccurrencesBetween } from '../../src/tasks/time';
import { schedule, scheduleCase } from '../calendar/schedules';

/** Every Monday from Monday 2 November 2026. */
const MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1] };

describe('a period of exceptions: « supprimées », « annulées » or « modifiées », with a reason', () => {
  it('« N fois »: the days of a period « supprimée » or « annulée » take no place, the series goes on', () => {
    const five = { ...MONDAYS, count: 5 };
    const deleted = storedRepetition(five, [{ date: '2026-11-09', to: '2026-11-17', kind: 'NONE', reason: 'Vacances' }])!;
    expect(occurrenceDates(deleted, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    const cancelled = storedRepetition(five, [{ date: '2026-11-09', to: '2026-11-17', kind: 'CANCELLED', reason: 'Fermeture' }])!;
    // Shown struck through, taking no place.
    expect(occurrenceDates(cancelled, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect([...notTakingPlaceDays(cancelled)].filter((day) => day <= '2026-11-17')).toContain('2026-11-16');
    // « Modifiée » takes place: one of the five.
    const moved = storedRepetition(five, [{ date: '2026-11-09', to: '2026-11-17', kind: 'MOVED', time: '18:00' }])!;
    expect(occurrenceDates(moved, '2026-11-02', '2026-11-02', '2027-01-31')).toHaveLength(5);
    expect(skippedDays(moved).size).toBe(0);
  });

  it('alarms: a period « annulée » does not ring (shown, flagged), a period « modifiée » rings at its other time', () => {
    const alarm = { startDate: '2026-11-02', time: '07:00', frequency: 'WEEKLY' as const, interval: 1, weekdays: [1], endDate: null, recurrence: MONDAYS };
    const cancelled = alarmOccurrencesBetween({ ...alarm, exceptions: [{ date: '2026-11-09', to: '2026-11-16', kind: 'CANCELLED', reason: 'Vacances' }] }, '2026-11-02', '2026-11-23');
    expect(cancelled.map((item) => [item.date, item.cancelled])).toEqual([
      ['2026-11-02', false],
      ['2026-11-09', true],
      ['2026-11-16', true],
      ['2026-11-23', false],
    ]);
    const later = alarmOccurrencesBetween({ ...alarm, exceptions: [{ date: '2026-11-09', to: '2026-11-16', kind: 'MOVED', time: '09:30' }] }, '2026-11-09', '2026-11-16');
    expect(later.map((item) => [item.date, item.changed, item.at.toISOString()])).toEqual([
      ['2026-11-09', true, '2026-11-09T08:30:00.000Z'],
      ['2026-11-16', true, '2026-11-16T08:30:00.000Z'],
    ]);
  });

  it('forecasts: the amount of a period « modifiée » on each of its days', () => {
    const rule = storedRepetition(MONDAYS, [{ date: '2026-11-09', to: '2026-11-16', kind: 'MOVED', amount: -80 }])!;
    const amounts = occurrenceDates(rule, '2026-11-02', '2026-11-02', '2026-11-23').map((day) => rule.exceptions.find((item) => item.date <= day && day <= (item.to ?? item.date))?.amount ?? -100);
    expect(amounts).toEqual([-100, -80, -80, -100]);
  });

  it('events: a row over a period is read as a period of the rule, with its reason', () => {
    const rule = eventRepetition({ ...MONDAYS, count: 3 }, [{ date: '2026-11-09', to: '2026-11-16', reason: 'Fermeture', cancelled: false, calledOff: true }])!;
    expect(rule.exceptions).toEqual([{ date: '2026-11-09', to: '2026-11-16', kind: 'CANCELLED', reason: 'Fermeture' }]);
    // The days offered by the list of exceptions go to the real end of a series « N fois » lengthened by them.
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2026-12-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('schedules: a day changed alone within a period stands apart, its reason kept, the cases after it counting from the period', () => {
    const own = scheduleCase({ ...MONDAYS, interval: 2 }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } });
    const period = { date: '2026-11-02', to: '2026-11-30', kind: 'MOVED' as const, reason: 'Formation', cases: [own] };
    const rule: WorkScheduleRule = schedule([scheduleCase({ frequency: 'DAILY' })], { exceptions: [period] });
    // Every other Monday from the 2nd: the 2nd, the 16th, the 30th.
    expect(plannedSlots([rule], '2026-11-01', '2026-11-30').map((slot) => slot.date)).toEqual(['2026-11-02', '2026-11-16', '2026-11-30']);
    const deleted = withScheduleDay(rule.exceptions, '2026-11-16');
    expect(deleted.map((item) => [item.date, item.to ?? null, item.kind, item.reason])).toEqual([
      ['2026-11-02', '2026-11-15', 'MOVED', 'Formation'],
      ['2026-11-16', null, 'NONE', 'Formation'],
      ['2026-11-17', '2026-11-30', 'MOVED', 'Formation'],
    ]);
    // The 30th stays: the piece after the day counts from the first day of the period.
    expect(plannedSlots([{ ...rule, exceptions: deleted }], '2026-11-01', '2026-11-30').map((slot) => slot.date)).toEqual(['2026-11-02', '2026-11-30']);
  });

  it('routines: a period « annulée » or with other times read day by day, a day of it changed alone standing apart', () => {
    const period: RoutineException = { date: '2026-11-09', to: '2026-11-11', kind: 'MOVED', reason: 'Sortie', times: [{ fromTime: '10:00', dueTime: '11:00' }] };
    expect(changesByDay([period]).map((item) => [item.date, item.to ?? null, item.reason])).toEqual([
      ['2026-11-09', null, 'Sortie'],
      ['2026-11-10', null, 'Sortie'],
      ['2026-11-11', null, 'Sortie'],
    ]);
    expect(writtenFromList(period)).toBe(true);
    // Cancelled alone on the 10th: that day its own, the period around it.
    expect(withMove([period], '2026-11-10', null).map((item) => [item.date, item.to ?? null, item.kind])).toEqual([
      ['2026-11-09', null, 'MOVED'],
      ['2026-11-10', null, 'CANCELLED'],
      ['2026-11-11', null, 'MOVED'],
    ]);
    expect(routineExceptionsSchema.safeParse([period, { date: '2026-11-10', kind: 'CANCELLED', times: null }]).error?.issues[0]?.message).toBe(
      'Le 10 nov. 2026 a déjà une exception : changez-la ou choisissez d’autres jours.',
    );
    expect(perDayExceptions<RuleException>([{ date: '2026-11-09', to: '2026-11-11', kind: 'NONE' }])).toHaveLength(1);
    expect(withDayApart<RuleException>([{ date: '2026-11-09', to: '2026-11-11', kind: 'NONE' }], '2026-11-09')).toEqual([
      { date: '2026-11-09', kind: 'NONE' },
      { date: '2026-11-10', to: '2026-11-11', kind: 'NONE' },
    ]);
  });

  it('sub-routines: a period of the parent « annulée » binds them as a day does; one changing only the times gives way to their own', () => {
    const binding: RuleException = { date: '2026-11-09', to: '2026-11-15', kind: 'CANCELLED', reason: 'Vacances' };
    const own: RuleException = { date: '2026-11-11', kind: 'MOVED', time: '18:00' };
    expect(withOwnExceptions([binding], [own])).toEqual([binding]);
    expect(ownExceptionsAfter([binding], [binding, own])).toBeNull();
    const times: RuleException = { date: '2026-11-09', to: '2026-11-15', kind: 'MOVED', time: '08:00' };
    expect(withOwnExceptions([times], [own])).toEqual([{ ...times, to: '2026-11-10' }, own, { ...times, date: '2026-11-12' }]);
  });
});

describe('one exception per day, read and written', () => {
  it('the refusal tells the first day shared', () => {
    expect(exceptionOverlapError([{ date: '2026-08-07' }, { date: '2026-08-03' }, { date: '2026-08-01', to: '2026-08-10' }])?.message).toBe(
      'Le 3 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours.',
    );
  });

  it('a forecast expects its occurrences taking place, a « modifiée » one for its own amount', () => {
    const rule = storedRepetition(MONDAYS, [
      { date: '2026-11-09', kind: 'CANCELLED' },
      { date: '2026-11-16', to: '2026-11-23', kind: 'MOVED', amount: -80 },
    ])!;
    expect(takingPlaceDates(rule, '2026-11-02', '2026-11-02', '2026-11-30')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(['2026-11-02', '2026-11-16', '2026-11-23'].map((day) => changedAmountOn(rule, day))).toEqual([null, -80, -80]);
  });
});

describe('a series of a créneau changed from the calendar: hours overlapping refused', () => {
  const slot = (date: string, start = '09:00', end = '12:00') => ({ date, start, end, allDay: false });

  it('Monday and Wednesday, the Monday moved to Wednesday for all: « Des horaires se chevauchent. »', () => {
    const rule = schedule([scheduleCase({ ...MONDAYS, weekdays: [1, 3] })]);
    expect(() => changedScheduleSlot(rule, slot('2026-11-02'), slot('2026-11-04'), 'ALL')).toThrow('Des horaires se chevauchent.');
    // To Tuesday: nothing overlaps.
    expect(plannedSlots([{ ...rule, ...changedScheduleSlot(rule, slot('2026-11-02'), slot('2026-11-03'), 'ALL') }], '2026-11-02', '2026-11-08').map((item) => item.date)).toEqual(['2026-11-03', '2026-11-04']);
  });

  it('Wednesday and Friday, the hours of Friday changed for all: the Wednesday would have two: refused', () => {
    const rule = schedule([scheduleCase({ ...MONDAYS, weekdays: [3, 5] }, { times: { allDay: false, ranges: [{ start: '14:00', end: '17:00' }] } })]);
    expect(() => changedScheduleSlot(rule, slot('2026-11-06', '14:00', '17:00'), slot('2026-11-06', '15:00', '18:00'), 'ALL')).toThrow('Des horaires se chevauchent.');
    // One occurrence alone: an exception of that day, accepted.
    expect(changedScheduleSlot(rule, slot('2026-11-06', '14:00', '17:00'), slot('2026-11-06', '15:00', '18:00'), 'THIS').exceptions).toHaveLength(1);
  });
});
