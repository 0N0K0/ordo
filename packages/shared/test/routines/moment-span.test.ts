import { describe, expect, it } from 'vitest';
import { momentSpan, routineSlotSpan, ROUTINE_DEFAULT_MINUTES } from '../../src/routines/routines';

describe('momentSpan: the one reader of the hours of a moment', () => {
  it('without any hour: none (any time)', () => {
    expect(momentSpan({ fromTime: null, dueTime: null }, 45)).toBeNull();
  });
  it('« dès » and « jusqu’à »: between them, the time to spend on it not read', () => {
    expect(momentSpan({ fromTime: '08:30', dueTime: '12:00' }, 20)).toEqual({ start: '08:30', minutes: 210, end: { time: '12:00', days: 0 } });
  });
  it('over the days of its rule (« pendant 3 jours »): from day 1 08:30 to day 3 12:00', () => {
    expect(momentSpan({ fromTime: '08:30', dueTime: '12:00' }, null, 3)).toEqual({ start: '08:30', minutes: 2 * 1440 + 210, end: { time: '12:00', days: 2 } });
  });
  it('only « dès »: the time to spend on it, else 30 min, with no 24 h limit', () => {
    expect(momentSpan({ fromTime: '08:00', dueTime: null }, 45)).toEqual({ start: '08:00', minutes: 45, end: { time: '08:45', days: 0 } });
    expect(momentSpan({ fromTime: '08:00', dueTime: null }, null)?.minutes).toBe(ROUTINE_DEFAULT_MINUTES);
    expect(momentSpan({ fromTime: '23:45', dueTime: null }, 30)?.end).toEqual({ time: '00:15', days: 1 });
  });
  it('only « jusqu’à »: that time up to it, from 00:00 at the earliest', () => {
    expect(momentSpan({ fromTime: null, dueTime: '10:00' }, 0)).toEqual({ start: '09:30', minutes: 30, end: { time: '10:00', days: 0 } });
    expect(momentSpan({ fromTime: null, dueTime: '00:10' }, 30)).toEqual({ start: '00:00', minutes: 10, end: { time: '00:10', days: 0 } });
  });
  it('a duration saved with it is its own', () => {
    expect(momentSpan({ fromTime: '22:00', dueTime: '23:00', minutes: 180 }, 15, 3)).toEqual({ start: '22:00', minutes: 180, end: { time: '01:00', days: 1 } });
  });
});

describe('routineSlotSpan: unchanged on one day (agenda of the day, reminders)', () => {
  it('as before', () => {
    expect(routineSlotSpan({ fromTime: '08:00', dueTime: null }, null)).toEqual({ start: '08:00', end: '08:30' });
    expect(routineSlotSpan({ fromTime: '08:00', dueTime: '09:15' }, 5)).toEqual({ start: '08:00', end: '09:15' });
    expect(routineSlotSpan({ fromTime: '23:30', dueTime: null }, 30)).toEqual({ start: '23:30', end: null });
    expect(routineSlotSpan({ fromTime: null, dueTime: '10:00' }, 0)).toEqual({ start: '09:30', end: '10:00' });
  });
});
