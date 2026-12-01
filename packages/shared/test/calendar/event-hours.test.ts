import { describe, expect, it } from 'vitest';
import {
  calendarEventInputSchema,
  DEFAULT_RECURRENCE,
  eventHoursKept,
  eventHoursOffered,
  eventHoursOn,
  firstHoursDays,
  shiftedSeries,
  shiftedWeekdayHours,
  withHoursOn,
  weekdayHoursOverlaps,
  weekdayHoursOverlapWarning,
  lineEndDays,
  type CalendarEventInput,
  type Recurrence,
  type WeekdayHours,
} from '../../src';

/** Monday and Thursday every week. */
const MON_THU: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 4] };

/** A course: Monday 18:00–19:00, Thursday 19:00–20:30. */
const THURSDAY: WeekdayHours = { weekdays: [4], startTime: '19:00', endTime: '20:30' };

/**
 * Hours and frame of a course from Monday 2 November 2026, with other hours.
 * @param {WeekdayHours[]} weekdayHours Other lines.
 * @param {Partial<{ recurrence: Recurrence | null, allDay: boolean, endDate: string }>} [fields] Other fields. Optional.
 * @returns {object} Event.
 */
const course = (weekdayHours: WeekdayHours[], fields: Partial<{ recurrence: Recurrence | null; allDay: boolean; endDate: string }> = {}) => ({
  allDay: false,
  startDate: '2026-11-02',
  endDate: '2026-11-02',
  startTime: '18:00',
  endTime: '19:00',
  recurrence: MON_THU,
  weekdayHours,
  ...fields,
});

/**
 * Input of a course.
 * @param {WeekdayHours[]} weekdayHours Other lines.
 * @returns {CalendarEventInput} Input.
 */
const input = (weekdayHours: WeekdayHours[]): CalendarEventInput => ({
  label: 'Cours',
  description: null,
  location: null,
  links: [],
  ...course(weekdayHours),
  reminders: [],
  projectId: null,
  contributorIds: [],
  categoryIds: [],
  taskIds: [],
});

describe('hours of an event by weekday', () => {
  it('each occurrence takes the hours of the line of its weekday, else the first ones (Monday / Thursday)', () => {
    const event = course([THURSDAY]);
    expect(eventHoursOn(event, '2026-11-02')).toMatchObject({ startTime: '18:00', endTime: '19:00' });
    expect(eventHoursOn(event, '2026-11-05')).toMatchObject({ startTime: '19:00', endTime: '20:30' });
    expect(eventHoursOn(event, '2026-11-12')).toMatchObject({ startTime: '19:00', endTime: '20:30' });
    expect(eventHoursOn({ ...event, allDay: true }, '2026-11-05')).toMatchObject({ startTime: null, endTime: null });
  });

  it('offered for a weekly series on two weekdays at least, with hours, on a single day; every n weeks too', () => {
    expect(eventHoursOffered(course([]))).toEqual([1, 4]);
    expect(eventHoursOffered(course([], { recurrence: { ...MON_THU, interval: 2 } }))).toEqual([1, 4]);
    expect(eventHoursOffered(course([], { recurrence: { ...MON_THU, weekdays: [1] } }))).toBeNull();
    expect(eventHoursOffered(course([], { recurrence: { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' } }))).toBeNull();
    expect(eventHoursOffered(course([], { allDay: true }))).toBeNull();
    // Ending the next day (a night): offered; later: not.
    expect(eventHoursOffered(course([], { endDate: '2026-11-03' }))).toEqual([1, 4]);
    expect(eventHoursOffered(course([], { endDate: '2026-11-04' }))).toBeNull();
    expect(eventHoursOffered(course([], { recurrence: null }))).toBeNull();
  });

  it('the first line takes the days no other line chooses', () => {
    expect(firstHoursDays([1, 2, 4, 5], [THURSDAY, { weekdays: [2], startTime: '08:00', endTime: '09:00' }])).toEqual([1, 5]);
  });

  it('a weekday on two lines is refused: « Un jour est choisi deux fois. »', () => {
    const result = calendarEventInputSchema.safeParse(input([THURSDAY, { weekdays: [4], startTime: '08:00', endTime: '09:00' }]));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([['weekdayHours.1.weekdays', 'Un jour est choisi deux fois.']]);
    // An end before the start: a night, never refused.
    expect(calendarEventInputSchema.safeParse(input([{ weekdays: [4], startTime: '22:00', endTime: '01:00' }])).success).toBe(true);
    expect(calendarEventInputSchema.safeParse(input([THURSDAY])).success).toBe(true);
  });

  it('a weekday no longer repeated leaves its line on saving, a line without a day goes; never refused', () => {
    const lines = [{ weekdays: [2, 4], startTime: '08:00', endTime: '09:00' }, { weekdays: [5], startTime: '10:00', endTime: '11:00' }];
    const kept = eventHoursKept(course(lines, { recurrence: { ...MON_THU, weekdays: [1, 2] } }));
    expect(kept).toMatchObject({ startTime: '18:00', endTime: '19:00', weekdayHours: [{ weekdays: [2], startTime: '08:00', endTime: '09:00' }] });
    // No longer on several weekdays: no other line, the hours of the weekday left (Monday removed: Thursday keeps its own).
    expect(eventHoursKept(course([THURSDAY], { recurrence: { ...MON_THU, weekdays: [4] } }))).toMatchObject({ startTime: '19:00', endTime: '20:30', weekdayHours: [] });
    expect(eventHoursKept(course([THURSDAY], { recurrence: { ...MON_THU, weekdays: [1] } }))).toMatchObject({ startTime: '18:00', endTime: '19:00', weekdayHours: [] });
    // No longer repeated, from a Thursday (its first day): the Thursday hours.
    expect(eventHoursKept({ ...course([THURSDAY], { recurrence: null }), startDate: '2026-11-05', endDate: '2026-11-05' })).toMatchObject({ startTime: '19:00', endTime: '20:30', weekdayHours: [] });
    // All day: none.
    expect(eventHoursKept({ ...course([THURSDAY], { allDay: true }), startTime: null, endTime: null })).toMatchObject({ startTime: null, endTime: null, weekdayHours: [] });
    // Each weekday chosen on another line: the first one of them becomes the first hours.
    expect(eventHoursKept(course([{ weekdays: [1, 4], startTime: '19:00', endTime: '20:30' }]))).toMatchObject({ startTime: '19:00', endTime: '20:30', weekdayHours: [] });
    // A line added, no day chosen yet: kept (the input asks for one).
    expect(eventHoursKept(course([{ weekdays: [], startTime: '08:00', endTime: '09:00' }])).weekdayHours).toHaveLength(1);
  });

  it('a series moved by some days: the weekdays of its lines move as much', () => {
    expect(shiftedWeekdayHours([THURSDAY, { weekdays: [6, 7], startTime: '08:00', endTime: '09:00' }], 2)).toEqual([
      { ...THURSDAY, weekdays: [6] },
      { weekdays: [1, 2], startTime: '08:00', endTime: '09:00' },
    ]);
    expect(shiftedWeekdayHours([THURSDAY], -4)).toEqual([{ ...THURSDAY, weekdays: [7] }]);
    // Dragged a day later with « Toutes »: Tuesday / Friday, the Friday line at the Thursday hours.
    const [moved] = shiftedSeries(MON_THU, '2026-11-02', 1);
    expect(moved.rule?.weekdays).toEqual([2, 5]);
    expect(eventHoursKept({ ...course([]), startDate: '2026-11-03', endDate: '2026-11-03', recurrence: moved.rule, weekdayHours: shiftedWeekdayHours([THURSDAY], 1) })).toMatchObject({
      startTime: '18:00',
      endTime: '19:00',
      weekdayHours: [{ ...THURSDAY, weekdays: [5] }],
    });
  });

  it('dragged with its series: new hours on Thursday change the Thursday line only, on Monday the first hours only', () => {
    const event = course([THURSDAY]);
    expect(withHoursOn(event, '2026-11-05', { startTime: '20:00', endTime: '21:00' })).toMatchObject({ startTime: '18:00', endTime: '19:00', weekdayHours: [{ weekdays: [4], startTime: '20:00', endTime: '21:00' }] });
    expect(withHoursOn(event, '2026-11-02', { startTime: '17:00', endTime: '18:00' })).toMatchObject({ startTime: '17:00', endTime: '18:00', weekdayHours: [THURSDAY] });
  });

  it('a night on a line: its end the next day; a line become the first hours gives its last day', () => {
    const night = { weekdays: [4], startTime: '22:00', endTime: '01:00' };
    expect(lineEndDays(night)).toBe(1);
    expect(lineEndDays(THURSDAY)).toBe(0);
    expect(eventHoursOn(course([night]), '2026-11-05')).toEqual({ startTime: '22:00', endTime: '01:00', endDays: 1 });
    expect(eventHoursOn(course([night]), '2026-11-02')).toEqual({ startTime: '18:00', endTime: '19:00', endDays: null });
    // Monday removed: the Thursday night becomes the event's hours, ending the next day.
    expect(eventHoursKept(course([night], { recurrence: { ...MON_THU, weekdays: [4] } }))).toEqual({ startTime: '22:00', endTime: '01:00', endDays: 1, weekdayHours: [] });
    expect(eventHoursKept(course([night])).endDays).toBe(0);
  });

  it('hours past midnight on a day of a line (dragged with its series): only that line becomes a night', () => {
    const moved = withHoursOn(course([THURSDAY]), '2026-11-05', { startTime: '23:00', endTime: '00:30' });
    expect(moved).toMatchObject({ startTime: '18:00', endTime: '19:00', endDate: '2026-11-02', weekdayHours: [{ weekdays: [4], startTime: '23:00', endTime: '00:30' }] });
  });

  it('overlapping hours from a day to the next are told, never refused', () => {
    const lines = [
      { weekdays: [4], startTime: '22:00', endTime: '01:00' },
      { weekdays: [5], startTime: '00:30', endTime: '02:00' },
    ];
    const event = course(lines, { recurrence: { ...MON_THU, weekdays: [1, 4, 5] } });
    const overlaps = weekdayHoursOverlaps(event);
    expect(weekdayHoursOverlapWarning(overlaps)).toBe('Des horaires se chevauchent : le jeudi 22:00–01:00 et le vendredi 00:30–02:00.');
    expect(calendarEventInputSchema.safeParse({ ...input(lines), recurrence: event.recurrence }).success).toBe(true);
    // Friday from 01:00: none.
    expect(weekdayHoursOverlaps(course([lines[0], { ...lines[1], startTime: '01:00' }], { recurrence: event.recurrence }))).toEqual([]);
    // Sunday night to Monday: every week only.
    const sunday = { weekdays: [7], startTime: '23:00', endTime: '19:00' };
    expect(weekdayHoursOverlaps(course([sunday], { recurrence: { ...MON_THU, weekdays: [1, 7] } }))).toHaveLength(1);
    expect(weekdayHoursOverlaps(course([sunday], { recurrence: { ...MON_THU, weekdays: [1, 7], interval: 2 } }))).toEqual([]);
  });
});
