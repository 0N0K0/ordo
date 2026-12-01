import { describe, expect, it } from 'vitest';
import { taskDayMoved } from '../src/features/calendar/lib/day-block-items';

describe('taskDayMoved: dates of a task whose block goes to another day', () => {
  it('makes the day its « Ouverture », and its « Échéance » too when after the real one', () => {
    expect(taskDayMoved({ minDate: null, deadline: '2026-09-19', dueDay: '2026-09-19' }, '2026-09-17')).toEqual({ minDate: '2026-09-17' });
    expect(taskDayMoved({ minDate: '2026-09-15', deadline: '2026-09-19', dueDay: '2026-09-19' }, '2026-09-21')).toEqual({ minDate: '2026-09-21', deadline: '2026-09-21' });
  });

  it('keeps a task without « Échéance » without one', () => {
    expect(taskDayMoved({ minDate: '2026-09-15', deadline: null, dueDay: null }, '2026-09-21')).toEqual({ minDate: '2026-09-21' });
  });

  it('sends only the dates that change', () => {
    expect(taskDayMoved({ minDate: '2026-09-17', deadline: '2026-09-19', dueDay: '2026-09-19' }, '2026-09-17')).toEqual({});
  });
});
