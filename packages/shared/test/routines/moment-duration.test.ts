import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DURATION_OVER_RANGE, momentDurationFits, momentFromSpan, momentSpan, routineSlotSchema } from '../../src/routines/routines';

/**
 * Message of the « Durée » of a moment, if refused.
 * @param {object} moment Moment as sent.
 * @returns {string | undefined} Message.
 */
const durationError = (moment: object) => routineSlotSchema.safeParse(moment).error?.issues.find((issue) => issue.path[0] === 'duration')?.message;

describe('« Durée » of a moment of a routine, apart from its range', () => {
  it('a « Durée » alone, without range: any time, 1 minute to 24 hours', () => {
    expect(routineSlotSchema.parse({ fromTime: null, dueTime: null, duration: 30 })).toEqual({ fromTime: null, dueTime: null, duration: 30, optional: false });
    expect(durationError({ fromTime: null, dueTime: null, duration: 1440 })).toBeUndefined();
    expect(durationError({ fromTime: null, dueTime: null, duration: 1441 })).toBe('24 heures maximum.');
    expect(durationError({ fromTime: null, dueTime: null, duration: 0 })).toBe('Au moins 1 minute.');
    expect(durationError({ fromTime: null, dueTime: null, duration: 1 })).toBeUndefined();
    expect(durationError({ fromTime: null, dueTime: null, duration: null })).toBeUndefined();
  });

  it('a range alone: no « Durée »', () => {
    expect(routineSlotSchema.parse({ fromTime: '09:00', dueTime: '19:00', minutes: 600 })).toEqual({ fromTime: '09:00', dueTime: '19:00', minutes: 600, optional: false });
  });

  it('a range and a « Durée » that fits in it, up to its whole length', () => {
    expect(durationError({ fromTime: '09:00', dueTime: '19:00', minutes: 600, duration: 30 })).toBeUndefined();
    expect(durationError({ fromTime: '09:00', dueTime: '19:00', minutes: 600, duration: 600 })).toBeUndefined();
  });

  it('a « Durée » longer than its range is refused, a night over two days counted whole', () => {
    expect(durationError({ fromTime: '09:00', dueTime: '10:00', duration: 61 })).toBe(DURATION_OVER_RANGE);
    expect(DURATION_OVER_RANGE).toBe('La durée dépasse la plage.');
    // 22:00 to 06:00 the next day: 8 hours.
    const night = momentFromSpan({ fromTime: null, dueTime: null, optional: false }, { start: '22:00', minutes: 480 });
    expect(durationError({ ...night, duration: 480 })).toBeUndefined();
    expect(durationError({ ...night, duration: 481 })).toBe(DURATION_OVER_RANGE);
    // Over two nights (J+2): longer than a day, the bound of 24 hours still holds.
    const twoDays = momentFromSpan({ fromTime: null, dueTime: null, optional: false }, { start: '22:00', minutes: 2 * 1440 });
    expect(durationError({ ...twoDays, duration: 1440 })).toBeUndefined();
    expect(durationError({ ...twoDays, duration: 1441 })).toBe('24 heures maximum.');
    // A range saved before with a start only: 30 min.
    expect(momentDurationFits({ fromTime: '08:00', dueTime: null, duration: 30 })).toBe(true);
    expect(momentDurationFits({ fromTime: '08:00', dueTime: null, duration: 31 })).toBe(false);
  });

  it('changing the end of its range keeps its « Durée », and its range never reads it', () => {
    const moment = { fromTime: '09:00', dueTime: '19:00', minutes: 600, duration: 30, optional: false };
    const changed = { ...moment, ...momentFromSpan({ fromTime: null, dueTime: null }, { start: '09:00', minutes: 120 }) };
    expect(changed).toEqual({ fromTime: '09:00', dueTime: '11:00', minutes: 120, duration: 30, optional: false });
    expect(momentSpan(changed)).toEqual(momentSpan({ fromTime: '09:00', dueTime: '11:00', minutes: 120 }));
    // Its range shortened under its « Durée »: refused, the « Durée » left as it is.
    expect(durationError({ ...moment, ...momentFromSpan({ fromTime: null, dueTime: null }, { start: '09:00', minutes: 20 }) })).toBe(DURATION_OVER_RANGE);
  });

  it('moments saved before, without « Durée », are read and saved unchanged', () => {
    const saved = [
      { fromTime: '07:30', dueTime: '08:00', optional: false },
      { fromTime: '22:00', dueTime: '06:00', minutes: 480, optional: true },
      { fromTime: null, dueTime: null, optional: false },
    ];
    // Read as the API reads its stored moments (`storedMoments`), and checked again when saved.
    const parsed = z.array(routineSlotSchema).parse(saved);
    expect(parsed).toEqual(saved);
    expect(parsed.every((moment) => !('duration' in moment))).toBe(true);
  });
});
