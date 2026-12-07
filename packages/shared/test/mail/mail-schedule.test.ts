import { describe, expect, it } from 'vitest';
import { canScheduleAt, earliestSchedule, SCHEDULE_MIN_DELAY_MS, scheduleInstant } from '../../src/mail/mail';

describe('canScheduleAt', () => {
  const now = Date.parse('2026-11-25T10:00:00Z');

  it('accepts a moment at least the least delay after now', () => {
    expect(canScheduleAt(new Date(now + SCHEDULE_MIN_DELAY_MS), now)).toBe(true);
    expect(canScheduleAt(new Date(now + 3_600_000), now)).toBe(true);
  });

  it('refuses a moment passed, too close or invalid', () => {
    expect(canScheduleAt(new Date(now - 60_000), now)).toBe(false);
    expect(canScheduleAt(new Date(now + SCHEDULE_MIN_DELAY_MS - 1), now)).toBe(false);
    expect(canScheduleAt(new Date(Number.NaN), now)).toBe(false);
  });

  it('gives the earliest moment', () => {
    expect(earliestSchedule(now)).toBe(now + SCHEDULE_MIN_DELAY_MS);
  });
});

describe('scheduleInstant', () => {
  // 25 October 2026: in Paris, 02:00 to 03:00 is lived twice (00:00 to 01:00 UTC, then 01:00 to 02:00 UTC).
  it('takes the first passage of a time lived twice while it is to come', () => {
    expect(scheduleInstant('2026-10-25', '02:40', Date.parse('2026-10-25T00:10:00Z')).toISOString()).toBe('2026-10-25T00:40:00.000Z');
  });

  it('takes the second passage once the first is past', () => {
    expect(scheduleInstant('2026-10-25', '02:40', Date.parse('2026-10-25T01:10:00Z')).toISOString()).toBe('2026-10-25T01:40:00.000Z');
  });

  it('takes the passages of the bounds of the hour lived twice', () => {
    expect(scheduleInstant('2026-10-25', '02:00', Date.parse('2026-10-24T23:00:00Z')).toISOString()).toBe('2026-10-25T00:00:00.000Z');
    expect(scheduleInstant('2026-10-25', '02:00', Date.parse('2026-10-25T00:30:00Z')).toISOString()).toBe('2026-10-25T01:00:00.000Z');
    expect(scheduleInstant('2026-10-25', '03:00', Date.parse('2026-10-24T23:00:00Z')).toISOString()).toBe('2026-10-25T02:00:00.000Z');
  });

  it('takes the hour after a time skipped when the clocks go forward', () => {
    expect(scheduleInstant('2026-03-29', '02:30', Date.parse('2026-03-28T10:00:00Z')).toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('takes the only passage of other times', () => {
    expect(scheduleInstant('2026-10-25', '03:30', Date.parse('2026-10-25T00:10:00Z')).toISOString()).toBe('2026-10-25T02:30:00.000Z');
    expect(scheduleInstant('2026-11-25', '08:00', Date.parse('2026-11-25T06:00:00Z')).toISOString()).toBe('2026-11-25T07:00:00.000Z');
    expect(scheduleInstant('2026-03-29', '01:30', Date.parse('2026-03-28T10:00:00Z')).toISOString()).toBe('2026-03-29T00:30:00.000Z');
  });
});
