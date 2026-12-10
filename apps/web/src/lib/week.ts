import type { WeekSpan } from '@ordo/shared';

/**
 * First day of the week of the calendar (FullCalendar): 0 (Sunday) to 6 (Saturday). The date pickers always start on
 * Monday.
 * @param {WeekSpan} week Week.
 * @returns {0 | 1 | 2 | 3 | 4 | 5 | 6} Day.
 */
export const calendarFirstDay = (week: WeekSpan) => (week.start % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
