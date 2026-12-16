import { addDays, dayOfMonthOf, daysBetween, eventHoursOffered, fileName, firstHoursDays, formatDay, lineEndDays, readWeekdayHours, lastOccurrenceTakingPlace, minutesBeforeMoment, readReminders, reminderAnchorOf, occurrenceDates, type ItemLink, type Recurrence, rhythmInterval, ruleValues, rulePattern, skippedDays, weekdayOfDate, zonedInstant } from '@ordo/shared';
import { prisma } from '../../db';
import { orNotFound } from '../../graphql/errors';
import { eventRule, occurrenceInclude, toOccurrence, type EventWithRelations } from './calendar-events';
import { withLinkedRoutines } from './routine-link-days';
import { readLinks } from '../core/links';
import { PARIS } from '../../today';

/** Repeated events without end are written with their exclusions up to this many years ahead. */
const HORIZON_YEARS = 10;
const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * Text of an iCalendar value: backslashes, semicolons, commas and line breaks escaped.
 * @param {string} value Text.
 * @returns {string} Escaped text.
 */
function text(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/**
 * Content line folded at 75 octets (RFC 5545), continuation lines starting with a space.
 * @param {string} line Line.
 * @returns {string} Folded line.
 */
function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + (parts.length ? 74 : 75), bytes.length);
    // Never split a UTF-8 character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1;
    parts.push(bytes.subarray(start, end).toString('utf8'));
    start = end;
  }
  return parts.join('\r\n ');
}

/**
 * YYYYMMDD of a calendar date.
 * @param {string} day YYYY-MM-DD.
 * @returns {string} iCalendar date.
 */
const icsDate = (day: string) => day.replaceAll('-', '');

/**
 * Local date-time of a date and an HH:MM time.
 * @param {string} day YYYY-MM-DD.
 * @param {string} time HH:MM.
 * @returns {string} YYYYMMDDTHHMM00.
 */
const icsDateTime = (day: string, time: string) => `${icsDate(day)}T${time.replace(':', '')}00`;

/**
 * UTC timestamp.
 * @param {Date} date Instant.
 * @returns {string} YYYYMMDDTHHMMSSZ.
 */
const icsStamp = (date: Date) => `${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

/**
 * Property of a moment: a date for an all-day event, a Paris time otherwise (every event is in Paris time).
 * @param {string} name Property (DTSTART…).
 * @param {string} day YYYY-MM-DD.
 * @param {string | null} time HH:MM, null for an all-day event.
 * @returns {string} Content line.
 */
function moment(name: string, day: string, time: string | null): string {
  return time ? `${name};TZID=${PARIS}:${icsDateTime(day, time)}` : `${name};VALUE=DATE:${icsDate(day)}`;
}

/**
 * Dates of a rule falling on the last day of a month that lacks its day (the 30th of April for the 31st): the
 * iCalendar rule skips those months, they are added as RDATE (up to the end of the rule, or the horizon). The last day
 * of the month (`LAST_DAY`, written BYMONTHDAY=-1) misses none: no RDATE.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string | null} until Last date, if any.
 * @returns {string[]} Dates.
 */
function clampedDates(rule: Recurrence, start: string, until: string | null): string[] {
  const day = ruleValues(rule, start).monthDay;
  if (day <= 28 || rule.monthlyMode !== 'DAY' || (rule.frequency !== 'YEARLY' && rule.frequency !== 'MONTHLY')) return [];
  const horizon = addDays(start, 366 * HORIZON_YEARS);
  return occurrenceDates(rulePattern(rule), start, start, until && until < horizon ? until : horizon).filter((date) => dayOfMonthOf(date) !== day);
}

/**
 * RRULE of a rule, ending on its last occurrence (a count of Ordo leaves out its exceptions, an
 * iCalendar count does not: the end date keeps the same occurrences).
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string | null} time Time of the occurrences (none: all day), in Paris time.
 * @returns {string[]} RRULE content line, and RDATE ones for the months lacking the day.
 */
function rrule(rule: Recurrence, start: string, time: string | null): string[] {
  // Values of the monthly and yearly modes: chosen, else those of the first date.
  const values = ruleValues(rule, start);
  // Even or odd weeks: every other week (every 2n weeks for one out of n) from a first date of the right week
  // (`parityDates` fixes the years of 53 weeks).
  const parts = [`FREQ=${rule.frequency}`, `INTERVAL=${rhythmInterval(rule)}`];
  if (rule.frequency === 'WEEKLY') {
    parts.push(`BYDAY=${(rule.weekdays.length ? rule.weekdays : [weekdayOfDate(start)]).map((day) => WEEKDAYS[day - 1]).join(',')}`, 'WKST=MO');
  }
  if (rule.frequency === 'MONTHLY') {
    // A weekday of an even or odd week of the month: the nth weekday of the month (`parityDates` fixes the others).
    if (rule.monthlyMode === 'WEEKDAY') parts.push(`BYDAY=${values.position}${WEEKDAYS[values.weekday - 1]}`);
    else parts.push(`BYMONTHDAY=${values.monthDay}`);
  }
  if (rule.frequency === 'YEARLY') {
    if (rule.monthlyMode === 'WEEK') parts.push(`BYWEEKNO=${values.week}`, `BYDAY=${WEEKDAYS[values.weekday - 1]}`, 'WKST=MO');
    else if (rule.monthlyMode === 'WEEKDAY') parts.push(`BYMONTH=${values.month}`, `BYDAY=${values.position}${WEEKDAYS[values.weekday - 1]}`);
    else parts.push(`BYMONTH=${values.month}`, `BYMONTHDAY=${values.monthDay}`);
  }
  let until = rule.until;
  if (rule.count !== null) {
    const dates = occurrenceDates(rule, start, start, addDays(start, 366 * 100));
    until = dates.at(-1) ?? start;
  }
  // With a time zone, the end is in UTC (RFC 5545): the end of its last day.
  if (until) parts.push(`UNTIL=${time ? icsStamp(zonedInstant(until, '23:59', PARIS)) : icsDate(until)}`);
  return [`RRULE:${parts.join(';')}`, ...clampedDates(rule, start, until).map((date) => moment('RDATE', date, time))];
}

/**
 * Dates of the pattern of a rule that do not occur: its occurrences « supprimées » (read with the rows of its table,
 * `eventRule`) that are days of its pattern, and the dates its iCalendar rule has more.
 * @param {Recurrence} rule Rule (with its exceptions).
 * @param {string} start First date.
 * @param {string[]} extra Dates of its iCalendar rule Ordo does not have (`parityDates`).
 * @returns {string[]} Dates.
 */
function excludedDates(rule: Recurrence, start: string, extra: string[]): string[] {
  const pattern = rulePattern(rule);
  const skipped = [...skippedDays(rule)].filter((date) => date >= start && occurrenceDates(pattern, start, date, date).length > 0);
  // A number of times: past its last one that takes place, its cancelled ones are still shown (its end is the last of
  // them), the other days of its pattern up to there are none.
  const counted = rule.count !== null ? lastOccurrenceTakingPlace(rule, start) : undefined;
  const shown = counted && occurrenceDates(rule, start, addDays(counted, 1), addDays(start, 366 * 100));
  const past = shown?.length ? occurrenceDates(pattern, start, addDays(counted!, 1), shown.at(-1)!).filter((date) => !shown.includes(date)) : [];
  return [...new Set([...skipped, ...past, ...extra])].filter((date) => date >= start).sort();
}

/**
 * Rule written as the iCalendar rule of a rule iCalendar cannot tell (`rrule`): even or odd weeks, every other week
 * (every 2n weeks for one out of n) from its first date; a weekday of an even or odd week of the month, the nth
 * weekday of the month. None for the others (written exactly).
 * @param {Recurrence} rule Rule (without end nor exceptions).
 * @param {string} start First date.
 * @returns {Recurrence | null} Rule, or null.
 */
function icsApproximation(rule: Recurrence, start: string): Recurrence | null {
  if (rule.frequency === 'WEEKLY' && rule.weekParity) return { ...rule, weekParity: null, parityInterval: null, parityShift: null, interval: rhythmInterval(rule) };
  if (rule.frequency === 'MONTHLY' && rule.monthlyMode === 'WEEKDAY' && rule.weekdayParity) {
    const values = ruleValues(rule, start);
    return { ...rule, weekdayParity: null, position: values.position, weekday: values.weekday };
  }
  return null;
}

/**
 * Dates where a rule iCalendar cannot tell (even or odd weeks, a weekday of an even or odd week of the month) and its
 * iCalendar rule (`icsApproximation`) differ, up to its end or the horizon: after a year of 53 weeks the parity of
 * the weeks no longer alternates; the nth weekday of a month is not always in a week of that parity.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date (in a week of the right parity).
 * @param {string | null} until Last date, if any (a number of occurrences: up to the last one).
 * @returns {{ extra: string[], missing: string[] }} Dates of the iCalendar rule Ordo does not have (EXDATE), and dates
 * of Ordo it does not have (RDATE).
 */
function parityDates(rule: Recurrence, start: string, until: string | null): { extra: string[]; missing: string[] } {
  const bare = rulePattern(rule);
  const approximation = icsApproximation(bare, start);
  if (!approximation) return { extra: [], missing: [] };
  const horizon = addDays(start, 366 * HORIZON_YEARS);
  // A number of occurrences: up to the last one.
  const end = rule.count !== null ? (occurrenceDates(rule, start, start, addDays(start, 366 * 100)).at(-1) ?? start) : until;
  const last = end && end < horizon ? end : horizon;
  const ordo = new Set(occurrenceDates(bare, start, start, last));
  const ics = new Set(occurrenceDates(approximation, start, start, last));
  return { extra: [...ics].filter((date) => !ordo.has(date)), missing: [...ordo].filter((date) => !ics.has(date)) };
}

/**
 * First date of a rule from the start of its series (the pattern alone: a first date with an exception is excluded
 * by EXDATE), looked for close first, then further; the start itself when none is found.
 * @param {Recurrence} rule Rule.
 * @param {string} start Start of the series.
 * @returns {string} First date.
 */
function firstRuleDate(rule: Recurrence, start: string): string {
  const pattern = rulePattern(rule);
  for (const days of [14, 400, 366 * HORIZON_YEARS]) {
    const [first] = occurrenceDates(pattern, start, start, addDays(start, days));
    if (first) return first;
  }
  return start;
}

/**
 * Time zone of the events (every event is in Paris time), for the readers that need it written (Outlook).
 * @returns {string[]} Content lines.
 */
const parisTimeZone = (): string[] => [
  'BEGIN:VTIMEZONE',
  `TZID:${PARIS}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * Travel time to an event, as Apple Calendar reads it (others ignore it; the way back has no property).
 * @param {number} minutes Travel time to the event.
 * @returns {string[]} Content lines, none without travel.
 */
function travel(minutes: number): string[] {
  return minutes > 0 ? [`X-APPLE-TRAVEL-DURATION;VALUE=DURATION:PT${minutes}M`] : [];
}

/**
 * Alarms of an event: one per reminder, relative to its start (a time of its first day too: before or after the start),
 * or to its end for a reminder from the end (`RELATED=END`, a time of its last day).
 * @param {unknown} stored Reminders as stored.
 * @param {string} summary Title.
 * @param {{ startTime: string | null, endTime: string | null }} times Times of the start and of the end (null: all day,
 *   from midnight of the first day to midnight after the last one).
 * @returns {string[]} Content lines.
 */
function alarms(stored: unknown, summary: string, { startTime, endTime }: { startTime: string | null; endTime: string | null }): string[] {
  return readReminders(stored).flatMap((reminder) => {
    const end = reminderAnchorOf(reminder) === 'end';
    const minutes = end ? minutesBeforeMoment(reminder, endTime ?? 24 * 60) : minutesBeforeMoment(reminder, startTime ?? '00:00');
    return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(summary)}`, `TRIGGER${end ? ';RELATED=END' : ''}:${minutes >= 0 ? '-' : ''}PT${Math.abs(minutes)}M`, 'END:VALARM'];
  });
}

export type ExportedEvent = Omit<EventWithRelations, 'categories'> & { categories: { categoryId: string; category: { label: string } }[] };

/**
 * Weekdays and hours of each VEVENT of a series: one for its first hours (the days no other line chooses), one per
 * line of other hours by weekday (« Horaires »); a single one, on every day of its rule, without them.
 * @param {ExportedEvent} event Event.
 * @returns {{ weekdays: number[] | null, startTime: string | null, endTime: string | null, endDays: number }[]} Groups (`weekdays` null: every day of its rule; `endDays`: days from the start of an occurrence to its end, 1 for a night of a line).
 */
function hoursGroups(event: ExportedEvent): { weekdays: number[] | null; startTime: string | null; endTime: string | null; endDays: number }[] {
  const lines = readWeekdayHours(event.weekdayHours);
  const first = { startTime: event.startTime, endTime: event.endTime, endDays: daysBetween(formatDay(event.startDate), formatDay(event.endDate)) };
  const offered = eventHoursOffered({ ...event, startDate: formatDay(event.startDate), endDate: formatDay(event.endDate), recurrence: eventRule(event) });
  if (!offered || !lines.length) return [{ weekdays: null, ...first }];
  return [{ weekdays: firstHoursDays(offered, lines), ...first }, ...lines.map((line) => ({ ...line, endDays: lineEndDays(line) }))];
}

/**
 * VEVENT blocks of an event: the series (with its repetition and the dates that do not occur) and its occurrences
 * changed on their own. A series with other hours by weekday (« Horaires ») is one VEVENT per line of hours, each on
 * its weekdays (`BYDAY`), its UID `<id>@ordo` for the first one, `<id>-2@ordo`… for the next ones, its occurrences not
 * taking place and changed on their own in the VEVENT of their weekday; the end of the series is the same for all.
 * @param {ExportedEvent} event Event.
 * @param {Date} stamp Time of the export.
 * @returns {string[]} Content lines.
 */
export function eventLines(event: ExportedEvent, stamp: Date): string[] {
  const rule = eventRule(event);
  const seriesStart = formatDay(event.startDate);
  // The series starts on its first occurrence (a day of its rule, in a week of the right parity): readers count the
  // DTSTART as an occurrence even off the rule.
  const start = rule ? firstRuleDate(rule, seriesStart) : seriesStart;
  // Each day of an exception that is an occurrence of the rule (deleted alone: an EXDATE; the rule changed since: left
  // out), a period one per day.
  const current = rule
    ? event.exceptions.flatMap((change) => occurrenceDates(rule, seriesStart, formatDay(change.date), formatDay(change.to ?? change.date)).map((date) => ({ change, date })))
    : [];

  /**
   * Fields of an occurrence (the series, or one changed on its own).
   * @param {object} fields Fields.
   * @returns {string[]} Content lines.
   */
  const body = (fields: {
    label: string;
    links: ItemLink[];
    description: string | null;
    location: string | null;
    allDay: boolean;
    startDate: string;
    startTime: string | null;
    endDate: string;
    endTime: string | null;
    calledOff: boolean;
  }) => [
    `SUMMARY:${text(fields.label)}`,
    ...(fields.description || fields.links.length
      ? [`DESCRIPTION:${text([...(fields.description ? [fields.description] : []), ...fields.links.map((link) => `${link.label}: ${link.url}`)].join('\n'))}`]
      : []),
    ...(fields.location ? [`LOCATION:${text(fields.location)}`] : []),
    ...(fields.links[0] ? [`URL:${fields.links[0].url}`] : []),
    moment('DTSTART', fields.startDate, fields.allDay ? null : fields.startTime),
    // All-day: the end date is exclusive.
    fields.allDay ? moment('DTEND', addDays(fields.endDate, 1), null) : moment('DTEND', fields.endDate, fields.endTime),
    ...(fields.calledOff ? ['STATUS:CANCELLED'] : ['STATUS:CONFIRMED']),
    // « Occupé(e) » of the whole series: shown as busy time, or free time, by the calendar apps.
    event.busy ? 'TRANSP:OPAQUE' : 'TRANSP:TRANSPARENT',
  ];

  // Dates the iCalendar rule has more or less (even or odd weeks), and those not taking place, for the whole series.
  const { extra, missing } = rule ? parityDates(rule, start, rule.until) : { extra: [], missing: [] };
  const excluded = rule ? excludedDates(rule, start, extra) : [];
  // A number of occurrences: its last one, the end of every VEVENT of its lines.
  const until = rule && rule.count !== null ? (occurrenceDates(rule, start, start, addDays(start, 366 * 100)).at(-1) ?? start) : (rule?.until ?? null);

  return hoursGroups(event).flatMap((group, index) => {
    const uid = index === 0 ? `${event.id}@ordo` : `${event.id}-${index + 1}@ordo`;
    const mine = (date: string) => !group.weekdays || group.weekdays.includes(weekdayOfDate(date));
    // A line of hours: the rule on its weekdays alone, up to the end of the series.
    const own = rule && group.weekdays ? { ...rule, weekdays: group.weekdays, count: null, until } : rule;
    const first = own && group.weekdays ? firstRuleDate(own, start) : start;
    // A line without occurrence (its weekdays all after the end): no VEVENT.
    if (own && group.weekdays && (!mine(first) || (until && first > until))) return [];
    const series = [
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${icsStamp(stamp)}`,
      `LAST-MODIFIED:${icsStamp(event.updatedAt)}`,
      ...body({
        label: event.label,
        links: readLinks(event.links),
        description: event.description,
        location: event.location,
        allDay: event.allDay,
        startDate: first,
        startTime: group.startTime,
        endDate: addDays(first, group.endDays),
        endTime: group.endTime,
        calledOff: event.calledOff,
      }),
      ...(event.categories.length ? [`CATEGORIES:${event.categories.map((link) => text(link.category.label)).join(',')}`] : []),
    ];
    const time = event.allDay ? null : group.startTime;
    if (own) {
      series.push(...rrule(own, first, time));
      for (const date of missing.filter(mine)) series.push(moment('RDATE', date, time));
      for (const date of excluded.filter((date) => mine(date) && date >= first)) series.push(moment('EXDATE', date, time));
    }
    series.push(...travel(event.allDay ? 0 : event.travelBefore), ...alarms(event.reminders, event.label, event.allDay ? { startTime: null, endTime: null } : group), 'END:VEVENT');

    // Occurrences changed on their own: the same event at its original date (RECURRENCE-ID), as the app shows them.
    const changed = current
      .filter(({ change, date }) => !change.cancelled && mine(date))
      .flatMap(({ change, date }) => {
        const occurrence = toOccurrence(event, date, change);
        return [
          'BEGIN:VEVENT',
          `UID:${uid}`,
          `DTSTAMP:${icsStamp(stamp)}`,
          moment('RECURRENCE-ID', date, time),
          ...body(occurrence),
          ...travel(occurrence.allDay ? 0 : occurrence.travelBefore),
          ...alarms(event.reminders, occurrence.label, occurrence.allDay ? { startTime: null, endTime: null } : occurrence),
          'END:VEVENT',
        ];
      });
    return [...series, ...changed];
  });
}

/**
 * iCalendar file of a calendar of the workspace, or of all of them: its events, repeated ones with their
 * repetition, exclusions and changed occurrences, reminders as alarms.
 * @param {string | null} calendarId Calendar, or null for every calendar of the workspace.
 * @returns {Promise<{ filename: string, content: string }>} File name and content (as the other exports).
 */
export async function calendarIcs(calendarId: string | null): Promise<{ filename: string; content: string }> {
  const calendar = calendarId ? await orNotFound(prisma.calendar.findUnique({ where: { id: calendarId }, select: { label: true } }), 'Calendrier') : null;
  const events = await prisma.calendarEvent.findMany({
    // Archived events left out, and the archived calendars from the file of all of them.
    where: calendarId ? { calendarId, archivedAt: null } : { archivedAt: null, calendar: { archivedAt: null } },
    include: { ...occurrenceInclude, categories: { select: { categoryId: true, category: { select: { label: true } } } } },
    orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
  });
  await withLinkedRoutines(events.flatMap((event) => event.routineLinks));
  const name = calendar?.label ?? 'Agenda';
  const stamp = new Date();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ordo//Agenda//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${text(name)}`,
    ...parisTimeZone(),
    ...events.flatMap((event) => eventLines(event, stamp)),
    'END:VCALENDAR',
  ];
  return { filename: fileName(name, 'ics'), content: `${lines.map(fold).join('\r\n')}\r\n` };
}
