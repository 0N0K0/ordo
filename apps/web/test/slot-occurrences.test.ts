import { describe, expect, it } from 'vitest';
import { changedScheduleSlot, DEFAULT_RECURRENCE, plannedSlots, type WorkScheduleRule } from '@ordo/shared';
import { slotOccurrenceKey } from '../src/features/calendar/lib/slot-occurrences';

// The days of an occurrence over several days share one key (`slotOccurrenceKey`): the agenda shows and changes them
// as one item; the hours of a single day have none.

/**
 * Schedule of a test, from 2026-12-19 to 2027-01-03, with one case.
 * @param {WorkScheduleRule['cases'][number]} item Case.
 * @returns {WorkScheduleRule} Schedule.
 */
const schedule = (item: WorkScheduleRule['cases'][number]): WorkScheduleRule => ({ id: 's', label: 'Vacances', startDate: '2026-12-19', endDate: '2027-01-03', cases: [item], exceptions: [] });

/**
 * Keys of the slots of a schedule over a week, one per slot.
 * @param {WorkScheduleRule} rule Schedule.
 * @returns {(string | null)[]} Keys.
 */
const keys = (rule: WorkScheduleRule) => plannedSlots([rule], '2026-12-21', '2026-12-27').map(slotOccurrenceKey);

describe('occurrences des créneaux sur plusieurs jours', () => {
  it('one key for the days of a whole-day occurrence of three days', () => {
    const three = schedule({ start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [1], duration: { unit: 'DAYS', count: 3, day: null, month: null, week: null } }, times: { allDay: true, ranges: [] } });
    expect(new Set(keys(three)).size).toBe(1);
  });

  it('one key for a whole-day occurrence of three days moved alone to another day', () => {
    const three = schedule({ start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [1], duration: { unit: 'DAYS', count: 3, day: null, month: null, week: null } }, times: { allDay: true, ranges: [] } });
    const day = { date: '2026-12-21', start: '00:00', end: '24:00', allDay: true };
    const moved = { ...three, ...changedScheduleSlot(three, day, { ...day, date: '2026-12-22' }, 'THIS') };
    const slots = plannedSlots([moved], '2026-12-21', '2026-12-27');
    expect(slots.map((item) => item.date)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24']);
    expect(new Set(slots.map(slotOccurrenceKey)).size).toBe(1);
  });

  it('one key for the pieces of hours over several days, none for hours of a day', () => {
    const weekend = schedule({ start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [5] }, times: { allDay: false, ranges: [{ start: '20:00', end: '14:00', days: 2 }] } });
    expect(new Set(keys(weekend)).size).toBe(1);
    const mornings = schedule({ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, times: { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] } });
    expect(keys(mornings).every((key) => key === null)).toBe(true);
  });

  it('a key per day for a period of whole days, each day its own occurrence', () => {
    const days = schedule({ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, times: { allDay: true, ranges: [] } });
    expect(new Set(keys(days)).size).toBe(7);
  });
});
