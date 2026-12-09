import { describe, expect, it } from 'vitest';
import { oneOffEventPatch } from '../src/features/calendar/lib/event-input';

describe('change of an event outside its panel: the fields changed only for a one-off event', () => {
  it('a one-off event: the fields changed, nothing else', () => {
    expect(oneOffEventPatch({ occurrenceDate: null }, { reminders: [] })).toEqual({ reminders: [] });
    expect(oneOffEventPatch({ occurrenceDate: null }, { startDate: '2026-12-10', startTime: '10:00', endDate: '2026-12-10', endTime: '11:00', allDay: false })).toEqual({
      startDate: '2026-12-10',
      startTime: '10:00',
      endDate: '2026-12-10',
      endTime: '11:00',
      allDay: false,
    });
  });

  it('an occurrence of a series: saved whole for its scope', () => {
    expect(oneOffEventPatch({ occurrenceDate: '2026-12-10' }, { label: 'Réunion' })).toBeNull();
  });

  it('a one-off event given a repetition or hours by weekday: saved whole', () => {
    expect(oneOffEventPatch({ occurrenceDate: null }, { recurrence: null })).toBeNull();
    expect(oneOffEventPatch({ occurrenceDate: null }, { weekdayHours: [] })).toBeNull();
  });
});
