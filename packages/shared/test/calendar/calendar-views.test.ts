import { describe, expect, it } from 'vitest';
import { calendarViewConfig } from '../../src/calendar/calendar-views';

describe('calendarViewConfig: fields of the blocks', () => {
  it('shows nothing more than the time and the label by default', () => {
    expect(calendarViewConfig().blockFields).toEqual({ events: [], routines: [], tasks: [] });
    expect(calendarViewConfig({ display: 'DAY' }).blockFields).toEqual({ events: [], routines: [], tasks: [] });
  });

  it('keeps the fields chosen for each kind', () => {
    const config = calendarViewConfig({ blockFields: { events: ['location', 'calendar'], tasks: ['project'] } });
    expect(config.blockFields).toEqual({ events: ['location', 'calendar'], routines: [], tasks: ['project'] });
  });

  it('reads an invalid choice as none, the rest of the view kept', () => {
    const config = calendarViewConfig({ display: 'DAY', blockFields: { events: 'location', routines: [3], tasks: ['project'] } });
    expect(config.display).toBe('DAY');
    expect(config.blockFields).toEqual({ events: [], routines: [], tasks: ['project'] });
    expect(calendarViewConfig({ blockFields: 'all' }).blockFields).toEqual({ events: [], routines: [], tasks: [] });
  });
});
