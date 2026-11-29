import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/dates/days';
import type { TimeWindow } from '../../src/calendar/slot-conditions';
import { momentDayWindows, momentFromSpan, momentWithHours, momentReach, momentSpan, occurrenceLastDay, occurrenceEnd, momentWindowEnd, routineStateAt, routineSlotSpan, ROUTINE_DEFAULT_MINUTES } from '../../src/routines/routines';

describe('momentSpan: the one reader of the hours of a moment', () => {
  it('without any hour: none (any time)', () => {
    expect(momentSpan({ fromTime: null, dueTime: null })).toBeNull();
  });
  it('a start and an end time: between them', () => {
    expect(momentSpan({ fromTime: '08:30', dueTime: '12:00' })).toEqual({ start: '08:30', minutes: 210, end: { time: '12:00', days: 0 } });
  });
  it('saved before with only a start, or only an end: 30 min from it or up to it (00:00 at the earliest)', () => {
    expect(momentSpan({ fromTime: '08:00', dueTime: null })?.minutes).toBe(ROUTINE_DEFAULT_MINUTES);
    expect(momentSpan({ fromTime: '23:45', dueTime: null })?.end).toEqual({ time: '00:15', days: 1 });
    expect(momentSpan({ fromTime: null, dueTime: '10:00' })).toEqual({ start: '09:30', minutes: 30, end: { time: '10:00', days: 0 } });
    expect(momentSpan({ fromTime: null, dueTime: '00:10' })).toEqual({ start: '00:00', minutes: 10, end: { time: '00:10', days: 0 } });
  });
  it('a duration saved with it is its own, over several days too', () => {
    expect(momentSpan({ fromTime: '22:00', dueTime: '01:00', minutes: 180 })).toEqual({ start: '22:00', minutes: 180, end: { time: '01:00', days: 1 } });
    expect(momentFromSpan({ fromTime: null, dueTime: null, optional: true }, { start: '08:30', minutes: 2 * 1440 + 210 })).toEqual({ fromTime: '08:30', dueTime: '12:00', minutes: 3090, optional: true });
  });
});

describe('routineSlotSpan: the hours of a day (agenda of the day, reminders)', () => {
  it('a window of a day as it is: from 00:00 without a start, until midnight without an end', () => {
    expect(routineSlotSpan({ fromTime: '08:00', dueTime: '09:15' })).toEqual({ start: '08:00', end: '09:15' });
    expect(routineSlotSpan({ fromTime: '08:30', dueTime: null })).toEqual({ start: '08:30', end: null });
    expect(routineSlotSpan({ fromTime: null, dueTime: '12:00' })).toEqual({ start: '00:00', end: '12:00' });
    expect(routineSlotSpan({ fromTime: null, dueTime: null })).toBeNull();
  });
});

describe('momentDayWindows: when a moment makes the routine possible', () => {
  // Due Thursday 2026-11-12, opened from Monday 2026-11-09.
  const open = '2026-11-09';
  const due = '2026-11-12';
  const long = { fromTime: '08:30', dueTime: '12:00', minutes: 2 * 1440 + 210 };
  it('« 08:30 for 2 days 3 h 30 »: every window starting on a day of the opening, the one starting Wednesday (and Thursday) too', () => {
    expect(momentDayWindows(long, open, due, '2026-11-09')).toEqual([{ fromTime: '08:30', dueTime: null }]);
    expect(momentDayWindows(long, open, due, '2026-11-12')).toEqual([{ fromTime: null, dueTime: null, carried: true }]);
    // Wednesday's window ends Friday 12:00, Thursday's Saturday 12:00.
    expect(momentDayWindows(long, open, due, '2026-11-13')).toEqual([{ fromTime: null, dueTime: null, carried: true }]);
    expect(momentDayWindows(long, open, due, '2026-11-14')).toEqual([{ fromTime: null, dueTime: '12:00', carried: true }]);
    expect(momentDayWindows(long, open, due, '2026-11-15')).toEqual([]);
    expect(momentReach(long)).toBe(2);
  });
  it('a moment of a single day: its hours each day of the opening, as before', () => {
    const morning = { fromTime: '08:00', dueTime: '09:00' };
    for (const day of ['2026-11-09', '2026-11-10', '2026-11-12']) expect(momentDayWindows(morning, open, due, day)).toEqual([{ fromTime: '08:00', dueTime: '09:00' }]);
    expect(momentDayWindows(morning, open, due, '2026-11-13')).toEqual([]);
    expect(momentReach(morning)).toBe(0);
  });
  it('a night moment on a daily routine (due Monday): possible until Tuesday 06:00', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    expect(momentDayWindows(night, '2026-11-09', '2026-11-09', '2026-11-09')).toEqual([{ fromTime: '22:00', dueTime: null }]);
    expect(momentDayWindows(night, '2026-11-09', '2026-11-09', '2026-11-10')).toEqual([{ fromTime: null, dueTime: '06:00', carried: true }]);
    expect(momentReach(night)).toBe(1);
  });
  it('a day with two windows: the end of the night before and the start of the night', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    expect(momentDayWindows(night, open, due, '2026-11-10')).toEqual([
      { fromTime: null, dueTime: '06:00', carried: true },
      { fromTime: '22:00', dueTime: null },
    ]);
    // Opened Monday, due Thursday: the night of Thursday counts in full, until Friday 06:00.
    expect(momentDayWindows(night, open, due, due)).toEqual([
      { fromTime: null, dueTime: '06:00', carried: true },
      { fromTime: '22:00', dueTime: null },
    ]);
    expect(momentDayWindows(night, open, due, '2026-11-13')).toEqual([{ fromTime: null, dueTime: '06:00', carried: true }]);
  });
  it('the last day an occurrence reaches: a night due Monday, Tuesday', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    expect(occurrenceLastDay([night, { fromTime: '08:00', dueTime: '09:00' }], '2026-11-09')).toBe('2026-11-10');
    expect(occurrenceLastDay([{ fromTime: '08:00', dueTime: '09:00' }], '2026-11-09')).toBe('2026-11-09');
  });
  /**
   * End of an occurrence of one moment, from its windows on each day from its due day on (`momentDayWindows`).
   * @param {object} moment Moment.
   * @param {string} first First day.
   * @param {string} last Due day.
   * @param {(day: string) => TimeWindow[]} [allowed] Windows allowed a day (a condition). Optional. Default = all.
   * @returns {{ last: string, lateFrom: Date }} End.
   */
  const endOf = (moment: { fromTime: string | null; dueTime: string | null; minutes?: number }, first: string, last: string, allowed = (day: string, windows: TimeWindow[]) => windows) =>
    occurrenceEnd(
      last,
      [0, 1, 2, 3].map((days) => addDays(last, days)).map((day) => ({ day, windows: allowed(day, momentDayWindows(moment, first, last, day)) })),
    );
  it('late to the hour once its last window has ended: a night due Monday, from Tuesday 06:00', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    const { last, lateFrom } = endOf(night, '2026-11-09', '2026-11-09');
    // Paris is UTC+1 in November.
    expect([last, lateFrom.toISOString()]).toEqual(['2026-11-10', '2026-11-10T05:00:00.000Z']);
    expect(routineStateAt('2026-11-09', lateFrom, false, new Date('2026-11-10T02:00:00Z'))).toBe('due');
    expect(routineStateAt('2026-11-09', lateFrom, false, new Date('2026-11-10T05:00:00Z'))).toBe('late');
  });
  it('late to the hour: due Thursday, « 08:30 for 2 days 3 h 30 », from Saturday 12:00', () => {
    expect(endOf(long, open, due).lateFrom.toISOString()).toBe('2026-11-14T11:00:00.000Z');
  });
  it('a short moment: late right after its window (« 08:00–09:00 »: 09:00); without hours, the midnight after', () => {
    expect(endOf({ fromTime: '08:00', dueTime: '09:00' }, '2026-11-09', '2026-11-09').lateFrom.toISOString()).toBe('2026-11-09T08:00:00.000Z');
    expect(endOf({ fromTime: null, dueTime: null }, '2026-11-09', '2026-11-09').lateFrom.toISOString()).toBe('2026-11-09T23:00:00.000Z');
    // Without any window: the midnight after its real due day.
    expect(occurrenceEnd('2026-11-08', []).lateFrom.toISOString()).toBe('2026-11-08T23:00:00.000Z');
  });
  it('the days after kept to the windows allowed: a night cut at 04:00 the next day ends then', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    const cut = (day: string, windows: TimeWindow[]) => (day === '2026-11-10' ? windows.map((window) => ({ ...window, dueTime: '04:00' })) : windows);
    expect(endOf(night, '2026-11-09', '2026-11-09', cut).lateFrom.toISOString()).toBe('2026-11-10T03:00:00.000Z');
  });
  it('the end of a window merged over the days: « 08:30 for 2 days 3 h 30 » due Thursday, from Tuesday: Saturday 12:00', () => {
    expect(momentWindowEnd(long, open, due, '2026-11-10')).toEqual({ endDays: 4, endTime: '12:00' });
    expect(momentWindowEnd({ fromTime: '22:00', dueTime: '06:00', minutes: 480 }, '2026-11-09', '2026-11-09', '2026-11-09')).toEqual({ endDays: 1, endTime: '06:00' });
    expect(momentWindowEnd({ fromTime: '08:00', dueTime: '09:00' }, '2026-11-09', '2026-11-09', '2026-11-09')).toBeNull();
  });
  it('without hours: the whole day, each day of the occurrence only', () => {
    expect(momentDayWindows({ fromTime: null, dueTime: null }, open, due, '2026-11-11')).toEqual([{ fromTime: null, dueTime: null }]);
    expect(momentDayWindows({ fromTime: null, dueTime: null }, open, due, '2026-11-13')).toEqual([]);
  });
});

describe('momentWithHours: other hours given from an occurrence', () => {
  it('over one day: those hours, its saved duration left out', () => {
    expect(momentWithHours({ fromTime: '08:00', dueTime: '09:00', minutes: 60 }, { fromTime: '10:00', dueTime: '11:30' })).toEqual({ fromTime: '10:00', dueTime: '11:30', minutes: null });
  });
  it('over several days, moved: its duration kept', () => {
    // 22:00 for 2 days and 2 h (ends J+2 at 00:00), dragged one hour later.
    expect(momentWithHours({ fromTime: '22:00', dueTime: '00:00', minutes: 2 * 1440 + 120 }, { fromTime: '23:00', dueTime: '01:00' })).toEqual({ fromTime: '23:00', dueTime: '01:00', minutes: 2 * 1440 + 120 });
  });
  it('over several days, moved past midnight: its duration kept', () => {
    expect(momentWithHours({ fromTime: '22:00', dueTime: '00:00', minutes: 2 * 1440 + 120 }, { fromTime: '01:00', dueTime: '03:00' })).toEqual({ fromTime: '01:00', dueTime: '03:00', minutes: 2 * 1440 + 120 });
  });
  it('over several days, its end time changed alone: longer', () => {
    expect(momentWithHours({ fromTime: '22:00', dueTime: '00:00', minutes: 2 * 1440 + 120 }, { fromTime: '22:00', dueTime: '01:00' })).toEqual({ fromTime: '22:00', dueTime: '01:00', minutes: 2 * 1440 + 180 });
  });
});
