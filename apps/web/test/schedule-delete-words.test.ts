import { describe, expect, it } from 'vitest';
import { scheduleDeleteWords } from '../src/features/calendar/lib/schedule-text';

const slot = { id: 's', label: 'Semaine type', ephemeris: false };
const holiday = { id: 'e', label: 'Vacances', ephemeris: true };

describe('scheduleDeleteWords', () => {
  it('names the schedules of one nature by it', () => {
    expect(scheduleDeleteWords([holiday], false)).toMatchObject({ noun: 'éphéméride', the: 'l’éphéméride' });
    expect(scheduleDeleteWords([holiday], false).risks('L’éphéméride', true)).not.toContain('temps prévu');
    expect(scheduleDeleteWords([slot], false).risks('Le créneau', true)).toContain('il ne comptera plus dans le temps prévu');
    expect(scheduleDeleteWords([slot], true).risks('Le créneau', true)).not.toContain('temps prévu');
  });

  it('names a mixed selection « éléments », its créneaux in the risks', () => {
    const words = scheduleDeleteWords([slot, holiday], false);
    expect(words).toMatchObject({ noun: 'élément', many: 'éléments' });
    expect(words.risks('Les 2 éléments', false)).toContain('les créneaux ne compteront plus dans le temps prévu');
  });
});
