import { describe, expect, it } from 'vitest';
import type { Routine } from '../src/features/routines/api';
import { momentRow, momentsWithoutHours, timeOfDayText } from '../src/features/routines/lib/routine-format';

// « À partir de » / « Avant » of a routine in words (`timeOfDayText`): its own times, or why it has none; the block of
// one of its moments in the agenda shows that moment's.

const routine = (fields: Partial<Routine>) => ({ fromTime: '07:00', dueTime: '09:00', moments: null, cases: null, slotCondition: null, ...fields }) as unknown as Routine;

describe('timeOfDayText', () => {
  it('writes the times of a routine of one moment', () => {
    expect(timeOfDayText(routine({}), 'fromTime')).toBe('07:00');
  });

  it('says why a routine has no times of its own', () => {
    const two = routine({ moments: [{}, {}] as unknown as Routine['moments'] });
    expect(timeOfDayText(two, 'fromTime')).toBe('Plusieurs moments');
    expect(timeOfDayText(routine({ cases: [{}] as unknown as Routine['cases'] }), 'dueTime')).toBe('Selon les cas');
    expect(timeOfDayText(routine({ slotCondition: {} as Routine['slotCondition'] }), 'dueTime')).toBe('Selon les créneaux');
    // The block of its moment of 18:00: that moment's times.
    expect(timeOfDayText(momentRow(two, { fromTime: '18:00', dueTime: '20:00' }), 'fromTime')).toBe('18:00');
  });
});

describe('momentsWithoutHours', () => {
  /**
   * A routine of moments (its own or inherited) and cases, without inheritance unless told.
   * @param {Partial<Routine>} fields Fields.
   * @returns {Routine} Routine.
   */
  const timed = (fields: Partial<Routine>) => routine({ parentId: null, inheritedFields: [], effective: {} as Routine['effective'], ...fields });

  it('« N’importe quand »: no moment with hours, in its rule nor in its cases', () => {
    expect(momentsWithoutHours(timed({ moments: [{ fromTime: null, dueTime: null }] as unknown as Routine['moments'] }))).toBe(true);
    expect(momentsWithoutHours(timed({ moments: null }))).toBe(true);
    expect(momentsWithoutHours(timed({ moments: [{ fromTime: null, dueTime: null }, { fromTime: '18:00', dueTime: null }] as unknown as Routine['moments'] }))).toBe(false);
    expect(momentsWithoutHours(timed({ cases: [{ slots: [{ fromTime: null, dueTime: '09:00' }] }] as unknown as Routine['cases'] }))).toBe(false);
  });

  it('the moments it inherits from its parent', () => {
    const child = timed({
      parentId: 'p',
      inheritedFields: ['MOMENTS'],
      moments: [{ fromTime: null, dueTime: null }] as unknown as Routine['moments'],
      effective: { moments: [{ fromTime: '08:00', dueTime: '09:00' }] } as unknown as Routine['effective'],
    });
    expect(momentsWithoutHours(child)).toBe(false);
  });
});
