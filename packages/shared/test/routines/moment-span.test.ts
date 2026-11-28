import { describe, expect, it } from 'vitest';
import { momentDayWindows, momentFromSpan, momentSpan, routineSlotSpan, ROUTINE_DEFAULT_MINUTES } from '../../src/routines/routines';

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
  it('« 08:30 for 2 days 3 h 30 »: from Monday 08:30 to Thursday 12:00, one starting Wednesday would end Friday', () => {
    expect(momentDayWindows(long, open, due, '2026-11-09')).toEqual([{ fromTime: '08:30', dueTime: null }]);
    expect(momentDayWindows(long, open, due, '2026-11-10')).toEqual([{ fromTime: null, dueTime: null }]);
    expect(momentDayWindows(long, open, due, '2026-11-11')).toEqual([{ fromTime: null, dueTime: null }]);
    expect(momentDayWindows(long, open, due, '2026-11-12')).toEqual([{ fromTime: null, dueTime: '12:00' }]);
  });
  it('a moment of a single day: its hours each day of the opening, as before', () => {
    const morning = { fromTime: '08:00', dueTime: '09:00' };
    for (const day of ['2026-11-09', '2026-11-10', '2026-11-12']) expect(momentDayWindows(morning, open, due, day)).toEqual([{ fromTime: '08:00', dueTime: '09:00' }]);
    expect(momentDayWindows(morning, open, due, '2026-11-13')).toEqual([]);
  });
  it('a night moment: the end of the night before and the start of the night; on the due day, until its midnight', () => {
    const night = { fromTime: '22:00', dueTime: '06:00', minutes: 480 };
    expect(momentDayWindows(night, open, due, '2026-11-10')).toEqual([
      { fromTime: null, dueTime: '06:00' },
      { fromTime: '22:00', dueTime: null },
    ]);
    expect(momentDayWindows(night, open, due, '2026-11-12')).toEqual([
      { fromTime: null, dueTime: '06:00' },
      { fromTime: '22:00', dueTime: null },
    ]);
  });
  it('without hours: the whole day, each day of the occurrence', () => {
    expect(momentDayWindows({ fromTime: null, dueTime: null }, open, due, '2026-11-11')).toEqual([{ fromTime: null, dueTime: null }]);
  });
  it('an occurrence of one day: a moment starting that day ends at its midnight at the latest', () => {
    expect(momentDayWindows({ fromTime: '23:45', dueTime: null }, due, due, due)).toEqual([{ fromTime: '23:45', dueTime: null }]);
    expect(momentDayWindows({ fromTime: '22:00', dueTime: '06:00', minutes: 480 }, due, due, due)).toEqual([{ fromTime: '22:00', dueTime: null }]);
  });
  it('a moment longer than the occurrence: never possible', () => {
    expect(momentDayWindows({ fromTime: '08:00', dueTime: '08:00', minutes: 5 * 1440 }, open, due, '2026-11-10')).toEqual([]);
  });
});
