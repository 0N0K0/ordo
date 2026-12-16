import {
  addDays,
  type CalendarEventInput,
  calendarEventInputSchema,
  daysBetween,
  entrySeconds,
  type EventScope,
  type DatedException,
  exceptionsCutAt,
  formatDay,
  formatOptionalDay,
  groupBy,
  type ItemLink,
  maxSpanDays,
  occurrenceDates,
  subtreeOf,
  cutSeries,
  type MovedSeries,
  seriesHolding,
  seriesOn,
  parseDay,
  parseOptionalDay,
  type Recurrence,
  type RuleException,
  type RuleExceptionKind,
  RuleChoiceRequired,
  shiftedDates,
  withoutExceptions,
  type StoredRhythm,
  lastOccurrenceTakingPlace,
  rulePattern,
  skippedDays,
  exceptionDays,
  exceptionOverlapError,
  eventRepetition,
  eventRowFlags,
  eventExceptionWrittenSchema,
  MAX_RULE_EXCEPTIONS,
  shortTextSchema,
  ruleApart,
  ruleEndedBefore,
  prunedExceptions,
  ruleExceptions,
  withException,
  withExceptions,
  withoutException,
  sharePeople,
  spanEnd,
  sumOf,
  zonedInstant,
  occurrenceKey,
  normalizedReminders,
  readReminders,
  type Reminder,
  type EffectiveTask,
  shiftedSeries,
  storedRecurrence,
  shiftedRoutineLink,
  shiftedRoutineLinks,
  linkedEventOccurrence,
  occurrencesShowing,
  postponedRestoreRefusal,
  lastShownOccurrence,
  firstShownOccurrence as firstShownDay,
  newLimitBreak,
  lineEndDays,
  eventHoursKept,
  eventHoursOn,
  readWeekdayHours,
  shiftedWeekdayHours,
  sameInheritedValue,
  type WeekdayHours,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import { PARIS } from '../../today';
import { assertBeneficiaries } from '../core/beneficiaries';
import { Prisma, type CalendarEvent, type CalendarEventException } from '../../generated/prisma/client';
import { linkedSavedCountdowns } from '../tasks/saved-countdowns';
import { copyEventListLinks } from '../shopping/lists';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { z } from 'zod';
import { runInWorkspace } from '../../workspace-context';
import { listSubscriptions, resolveCalendarId } from './calendars';
import { assertProjectContributors, followProject } from '../people/contributors';
import { assertAllExist } from '../core/lookup';
import { assertActive, assertNotArchived, activeIds, archivedOn, refuseArchived } from '../core/archive';
import { CATEGORY_ID, categoryIdsOf, connectIds, CONTRIBUTOR_ID, contributorIdsOf, linkedIds, linkRows, RELATION_ID, relationIdsOf, relinkRows, replaceLinkedRow } from '../core/relations';
import { checkLinkedDocuments, LINKED_DOCUMENTS_SELECT, linkedDocumentIds } from '../projects/linked-documents';
import { loadProjectRootOf } from '../projects/project-tree';
import { releaseSubjectTime, type GoneOccurrences } from '../tasks/time-entries';
import { toJson } from '../core/json';
import { assertLossConfirmed, refusedLoss, type OccurrenceLoss } from '../core/occurrence-rows';
import { confirmLostOccurrences, deleteGoneOccurrenceRows, lostOccurrences, remapOccurrenceRows } from './occurrence-rows';
import { assertRhythmsOnly } from '../core/repetition';
import { placeLegacyComments } from '../core/comments';
import { readLinks } from '../core/links';
import { storedLocation } from '../core/geo';
import { effectiveTasks } from '../tasks/task-inheritance';
import { effectiveRoutineOf, loadRoutineInheritance, type StoredInheritingRoutine } from '../routines/routine-inheritance';
import { linkShownDays, loadLinkShownDays, resolveRoutineLinks, ROUTINE_LINK_SELECT, withLinkedRoutines, type RoutineLinkRow } from './routine-link-days';
import { loadScheduleContext, type ScheduleContext } from '../routines/routine-occurrences';
import { PERSON_WORDS } from '../people/members';

/** One occurrence of an event in a period, with the fields of its series (or of its own changes). */
export interface EventOccurrence {
  /** Unique key: the event id, followed by the occurrence date for a recurring event. */
  key: string;
  eventId: string;
  /** Date of the occurrence in its series (null for a one-off event). */
  occurrenceDate: string | null;
  /** Changed on its own. */
  modified: boolean;
  label: string;
  description: string | null;
  location: string | null;
  /** Point of the location, when known. */
  locationLat: number | null;
  locationLon: number | null;
  links: ItemLink[];
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  /** Start and end instants (midnight UTC of the dates for an all-day event). */
  start: Date;
  end: Date;
  /** Rule of its series, its rhythm alone (its exceptions: those of its table, `calendarEventExceptions`). */
  recurrence: StoredRhythm | null;
  /** First date of the series. */
  seriesStartDate: string;
  /**
   * Hours of its series as its input gives them: its first hours (those of the days no other line chooses; null all
   * day) and its other hours by weekday (« Horaires »); its own hours are `startTime` and `endTime`.
   */
  seriesHours: { startTime: string | null; endTime: string | null; weekdayHours: WeekdayHours[] };
  reminders: Reminder[];
  /** Travel time to the event and back from it, in minutes. */
  travelBefore: number;
  travelAfter: number;
  projectId: string | null;
  /** Calendar of the event (of its series). */
  calendarId: string;
  /** « Occupé(e) » (its whole series): keeps its contributors busy; false: it blocks nothing. */
  busy: boolean;
  /** The event (its series) is archived: hidden by default, read only. */
  archived: boolean;
  contributorIds: string[];
  /** Relations without contributor taking part. */
  relationIds: string[];
  /** « Bénéficiaires »: whom the event is for (contributors, relations). */
  beneficiaryIds: string[];
  beneficiaryRelationIds: string[];
  categoryIds: string[];
  /** Tasks the event is about. */
  taskIds: string[];
  /** Documents linked to the event (its whole series): of the library, and of its project tree. */
  libraryDocumentIds: string[];
  projectResourceIds: string[];
  /** Saved timers launched from the event (its whole series). */
  savedCountdownIds: string[];
  /** Routines of a day of the occurrence it is about (their occurrence of that day is done during it): the day that identifies each occurrence, and the day it shows on. */
  routineLinks: { routineId: string; date: string; shownDate: string }[];
  /** Cancelled but kept in the calendar. */
  calledOff: boolean;
  /** « Motif » of the exception it follows (« Fermeture »), shown with it (struck through when cancelled); null: none. */
  reason: string | null;
  /** Event (and occurrence) this one postpones. */
  postponedFrom: { eventId: string; date: string | null; label: string } | null;
  /** Events postponing this occurrence. */
  postponedTo: { eventId: string; label: string; startDate: string; startTime: string | null }[];
  /** Time tracked on this occurrence, in seconds (running timers until now). */
  trackedSeconds: number;
  /** Changed on its own: its fields as its series has them on its date (what « Toutes les occurrences » edits); else null. */
  series: EventSeriesFields | null;
  /** Last occurrence of its series still shown (the day of its rule; those deleted alone left out): null without an end or for a one-off event. */
  lastShownDate: string | null;
  /** First occurrence of its series still shown (the day of its rule; those deleted alone left out): null for a one-off event. */
  firstShownDate: string | null;
}

/** An occurrence of a series deleted, cancelled or changed alone (`CalendarEventException`), as its exceptions list it. */
export interface EventException {
  /** Day of its rule: the day that identifies it (its comments, times, checklist); a period: its first day. */
  date: string;
  /** A period: its last day, included; null: that day only. */
  to: string | null;
  /** « Motif »; null: none. */
  reason: string | null;
  /** Deleted alone: nothing that day. */
  cancelled: boolean;
  /** Cancelled, kept struck through. */
  calledOff: boolean;
  /** Postponed: the first day of its postponement; else null. */
  postponedTo: string | null;
  /** Its label (that of its series when not changed). */
  label: string;
  /** Days and hours it shows on (those of its series when not moved). */
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  /** Other hours (or days length, or whole day) than its series on its day. */
  otherHours: boolean;
  /** Another label, description, place, links or travel than its series on its day. */
  changed: boolean;
}

/** Fields an occurrence changed on its own may have apart from its series. */
const OWN_FIELDS = ['label', 'description', 'location', 'locationLat', 'locationLon', 'links', 'allDay', 'startDate', 'startTime', 'endDate', 'endTime', 'travelBefore', 'travelAfter'] as const;

/** Fields of an occurrence as its series has them on its date. */
export type EventSeriesFields = Pick<EventOccurrence, (typeof OWN_FIELDS)[number]>;

/** Event with what its occurrences are built from (`occurrenceInclude`). */
export type EventWithRelations = CalendarEvent & {
  exceptions: CalendarEventException[];
  contributors: { contributorId: string }[];
  relations: { relationId: string }[];
  beneficiaries: { contributorId: string }[];
  beneficiaryRelations: { relationId: string }[];
  categories: { categoryId: string }[];
  tasks: { taskId: string }[];
  libraryDocuments: { id: string }[];
  projectResources: { resourceId: string }[];
  savedCountdowns: { savedCountdownId: string }[];
  routineLinks: RoutineLinkRow[];
  postponedFrom: { label: string } | null;
  postponements: { id: string; label: string; startDate: Date; startTime: string | null; postponedFromDate: Date | null }[];
  timeEntryLinks: {
    occurrenceDate: Date | null;
    timeEntry: { startedAt: Date; endedAt: Date | null; pausedAt: Date | null; pausedSeconds: number; duration: number | null; _count: { events: number } };
  }[];
};

/** Prisma `include` of an event for its occurrences (toOccurrence). */
export const occurrenceInclude = {
  exceptions: true,
  contributors: CONTRIBUTOR_ID,
  relations: RELATION_ID,
  beneficiaries: CONTRIBUTOR_ID,
  beneficiaryRelations: RELATION_ID,
  categories: CATEGORY_ID,
  savedCountdowns: { select: { savedCountdownId: true } },
  tasks: { select: { taskId: true } },
  ...LINKED_DOCUMENTS_SELECT,
  routineLinks: { select: ROUTINE_LINK_SELECT },
  postponedFrom: { select: { label: true } },
  postponements: { select: { id: true, label: true, startDate: true, startTime: true, postponedFromDate: true } },
  timeEntryLinks: {
    select: { occurrenceDate: true, timeEntry: { select: { startedAt: true, endedAt: true, pausedAt: true, pausedSeconds: true, duration: true, _count: { select: { events: true } } } } },
  },
} as const;

/** What of the rows of its table (`CalendarEventException`) the rule of an event is read with (`eventRule`). */
const EXCEPTION_ROW_SELECT = { date: true, to: true, reason: true, cancelled: true, calledOff: true } as const;

/** A row of the table of the exceptions of an event, as its rule is read with it. */
type ExceptionRow = { date: Date; to: Date | null; reason: string | null; cancelled: boolean; calledOff: boolean };

/**
 * Row of the exceptions of an event a day of its rule follows: that of the day, else a period covering it (one
 * exception per day).
 * @template R
 * @param {readonly R[]} rows Rows of its table.
 * @param {string} date Day of its rule.
 * @returns {R | undefined} Row.
 */
export function exceptionRowOn<R extends { date: Date; to: Date | null }>(rows: readonly R[], date: string): R | undefined {
  return exceptionRowsByDay(rows)(date);
}

/**
 * Exception rows of an event indexed once (`exceptionRowOn` for many days): the row of a day found by its day, those of
 * a period among the periods only.
 * @template {{ date: Date, to: Date | null }} R
 * @param {readonly R[]} rows Exception rows of the event.
 * @returns {(date: string) => R | undefined} Row of a day: its own, else the period it is in.
 */
export function exceptionRowsByDay<R extends { date: Date; to: Date | null }>(rows: readonly R[]): (date: string) => R | undefined {
  const days = new Map<string, R>();
  const periods: { row: R; from: string; to: string }[] = [];
  for (const row of rows) {
    if (row.to) periods.push({ row, from: formatDay(row.date), to: formatDay(row.to) });
    else if (!days.has(formatDay(row.date))) days.set(formatDay(row.date), row);
  }
  return (date) => days.get(date) ?? periods.find((period) => period.from <= date && date <= period.to)?.row;
}

/**
 * A rule of an event as it is stored: its rhythm alone, its exceptions kept in its table.
 * @param {Recurrence} rule Rule (its exceptions left out).
 * @returns {Prisma.InputJsonValue} JSON.
 */
const storedRhythm = (rule: Recurrence): Prisma.InputJsonValue => toJson(ruleApart(rule).recurrence);

/**
 * First occurrence of a recurring event shown in the calendar: the first day of its rule read with its exceptions
 * (`eventRule`: those deleted alone left out); scanned year by year (`firstShownOccurrence` of `@ordo/shared`).
 * @param {Pick<CalendarEvent, 'id' | 'startDate' | 'recurrence'>} event Event.
 * @param {object} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<string | null>} Day, null for a one-off event or without any.
 */
export async function firstShownOccurrence(event: Pick<CalendarEvent, 'id' | 'startDate' | 'recurrence'>, client: Prisma.TransactionClient = prisma): Promise<string | null> {
  if (!storedRecurrence(event.recurrence)) return null;
  const rows = await client.calendarEventException.findMany({ where: { eventId: event.id }, select: EXCEPTION_ROW_SELECT });
  const rule = eventRule({ ...event, exceptions: rows })!;
  return firstShownDay(rule, formatDay(event.startDate)) ?? null;
}

/**
 * Places the comments of recurring events written before they were on occurrences on the first
 * occurrence shown of their series (`firstShownOccurrence`), and saves them there; those of one-off events are theirs.
 * @param {readonly string[]} ids Events read.
 * @returns {Promise<void>}
 */
export async function placeLegacyEventComments(ids: readonly string[]): Promise<void> {
  await placeLegacyComments('EVENT', ids, async (eventIds) => {
    const events = await prisma.calendarEvent.findMany({ where: { id: { in: eventIds } }, select: { id: true, startDate: true, recurrence: true } });
    const firsts = new Map(await Promise.all(events.map(async (event) => [event.id, await firstShownOccurrence(event)] as const)));
    return (eventId) => firsts.get(eventId) ?? null;
  });
}

/** Days the routine links of an event loaded show on (`linkShownDays`), by its list of links: computed once for all its occurrences. */
const linkDaysOfEvent = new WeakMap<readonly RoutineLinkRow[], (link: RoutineLinkRow) => string>();

/** Without the schedules loaded: the days of the rules only (an occurrence its condition moves back is not seen). */
const RULE_DAYS_ONLY: ScheduleContext = { slotsOn: () => [] };

/**
 * Loads once what tells the days the routine links of some events show on (`linkShownDays`: the real due day of each
 * occurrence, with the schedules of the workspace), before their occurrences are built (`linksWithin`).
 * @param {readonly { routineLinks: readonly RoutineLinkRow[] }[]} events Events loaded.
 * @returns {Promise<void>}
 */
async function primeLinkDays(events: readonly { routineLinks: readonly RoutineLinkRow[] }[]): Promise<void> {
  await withLinkedRoutines(events.flatMap((event) => event.routineLinks));
  const unknown = events.filter((event) => event.routineLinks.length && !linkDaysOfEvent.has(event.routineLinks));
  if (!unknown.length) return;
  const shownDay = linkShownDays(await loadScheduleContext());
  for (const event of unknown) linkDaysOfEvent.set(event.routineLinks, shownDay);
}

/**
 * Routines linked on the days of an occurrence: those shown on one of its days (an occurrence moved there and kept
 * apart included, its link stored on the day of its rule).
 * @param {RoutineLinkRow[]} links Links of the event.
 * @param {string} from First day (YYYY-MM-DD).
 * @param {string} to Last day, included.
 * @returns {{ routineId: string, date: string, shownDate: string }[]} Links of those days (the day that identifies each occurrence, the day it shows on).
 */
function linksWithin(links: readonly RoutineLinkRow[], from: string, to: string): { routineId: string; date: string; shownDate: string }[] {
  // One computation per event loaded, shared by all its occurrences (loaded with the schedules: `primeLinkDays`).
  let shownDay = linkDaysOfEvent.get(links);
  if (!shownDay) linkDaysOfEvent.set(links, (shownDay = linkShownDays(RULE_DAYS_ONLY)));
  return links
    .map((link) => ({ routineId: link.routineId, date: formatDay(link.date), shownDate: shownDay(link) }))
    .filter((link) => link.shownDate >= from && link.shownDate <= to);
}

/** Days of an occurrence (first and last, included). */
interface OccurrenceDays {
  from: string;
  to: string;
}

/**
 * Routine links of an event, with what tells the day each one shows on (`linkShownDays`).
 * @param {string} eventId Event.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<(RoutineLinkRow & { id: string })[]>} Links.
 */
async function heldRoutineLinks(eventId: string, client: Prisma.TransactionClient = prisma): Promise<(RoutineLinkRow & { id: string })[]> {
  const links: (RoutineLinkRow & { id: string })[] = await client.calendarEventRoutine.findMany({ where: { eventId }, select: { id: true, ...ROUTINE_LINK_SELECT } });
  await withLinkedRoutines(links, client);
  return links;
}

/**
 * Where of the routine links of an event on some days: by the day each occurrence shows on (one kept apart is stored
 * on the day of its rule).
 * @param {string} eventId Event.
 * @param {{ from: string, to?: string } | null} days Days (no `to`: from that day on); null: every link of the event.
 * @returns {Promise<Prisma.CalendarEventRoutineWhereInput>} Where of those links.
 */
async function routineLinksOn(eventId: string, days: { from: string; to?: string } | null): Promise<Prisma.CalendarEventRoutineWhereInput> {
  if (!days) return { eventId };
  const held = await heldRoutineLinks(eventId);
  // None held: nothing to place on its days (the schedules are not read).
  if (!held.length) return { eventId, id: { in: [] } };
  const shownDay = linkShownDays(await loadScheduleContext());
  const within = held.filter((link) => {
    const day = shownDay(link);
    return day >= days.from && (days.to === undefined || day <= days.to);
  });
  return { eventId, id: { in: within.map((link) => link.id) } };
}

/**
 * Where of the routine links of occurrences of a series that go (deleted, postponed), by their identity: those shown on
 * the days of these occurrences (as shown, moved alone included), but those shown on a day of an occurrence that
 * stays (an earlier one moved past a cut, another one moved onto those days: they show them too); from a cut on, a
 * link of a day no occurrence shows goes as well.
 * @param {EventWithRelations} event Event (its exceptions as they are before the change).
 * @param {{ on: string } | { from: string }} gone The occurrence identified by that day, or every one from that day on.
 * @returns {Promise<Prisma.CalendarEventRoutineWhereInput>} Where of those links.
 */
async function goneRoutineLinks(event: EventWithRelations, gone: { on: string } | { from: string }): Promise<Prisma.CalendarEventRoutineWhereInput> {
  const { held, occurrences } = await shownRoutineLinks(event);
  const goes = (occurrence: EventOccurrence) => occurrence.occurrenceDate !== null && ('on' in gone ? occurrence.occurrenceDate === gone.on : occurrence.occurrenceDate >= gone.from);
  const within = held.filter(({ day }) => {
    const shown = occurrencesShowing(occurrences, day);
    if (!shown.length) return 'from' in gone && day >= gone.from;
    return shown.some(goes) && shown.every(goes);
  });
  return { eventId: event.id, id: { in: within.map((link) => link.id) } };
}

/**
 * Number of the routine links of an event that go with occurrences a change makes disappear: those following one of
 * them (`linkedEventOccurrence`, as they move with a series: `moveRoutineLinks`); its repetition removed, every link
 * from an occurrence on but those shown on the days of the occurrence edited (they are given anew).
 * @param {EventWithRelations} event Event (its exceptions as they are before the change).
 * @param {(day: string) => boolean} gone Whether an occurrence (the day that identifies it) disappears.
 * @param {{ from: string, kept: OccurrenceDays }} [replaced] Repetition removed: the first occurrence whose links leave
 * the event, and the days of the occurrence edited. Optional. Default = a series kept.
 * @returns {Promise<number>} Links.
 */
async function lostRoutineLinks(event: EventWithRelations, gone: (day: string) => boolean, replaced?: { from: string; kept: OccurrenceDays }): Promise<number> {
  return (await eventRoutineLinksGone(event, gone, replaced)).length;
}

/**
 * Routine links of an event that go with occurrences a change makes disappear (`lostRoutineLinks`).
 * @param {EventWithRelations} event Event (its exceptions as they are before the change).
 * @param {(day: string) => boolean} gone Whether an occurrence (the day that identifies it) disappears.
 * @param {{ from: string, kept: OccurrenceDays }} [replaced] Repetition removed (see `lostRoutineLinks`). Optional.
 * @returns {Promise<{ id: string }[]>} Links.
 */
async function eventRoutineLinksGone(event: EventWithRelations, gone: (day: string) => boolean, replaced?: { from: string; kept: OccurrenceDays }): Promise<{ id: string }[]> {
  const { held, occurrences } = await shownRoutineLinks(event);
  return held.filter((link) => {
    const occurrence = linkedEventOccurrence(occurrences, link.day);
    if (replaced) return (occurrence ?? link.day) >= replaced.from && (link.day < replaced.kept.from || link.day > replaced.kept.to);
    if (occurrence !== null) return gone(occurrence);
    // Several occurrences shown on its day: lost when all of them are.
    const shown = occurrencesShowing(occurrences, link.day);
    return shown.length > 0 && shown.every((other) => other.occurrenceDate !== null && gone(other.occurrenceDate));
  });
}

/**
 * Where of the routine links that a deletion of an event (or of some of its occurrences) takes, for its confirmation:
 * every one of a whole event, those of its occurrences deleted otherwise (`goneRoutineLinks`).
 * @param {GoneOccurrences} gone Occurrences deleted (`goneOccurrences`).
 * @returns {Promise<Prisma.CalendarEventRoutineWhereInput>} Where of those links.
 */
export async function routineLinksGoneWhere(gone: GoneOccurrences): Promise<Prisma.CalendarEventRoutineWhereInput> {
  if (!gone.on && !gone.from) return { eventId: gone.eventId };
  return goneRoutineLinks(await findEventWithRelations(gone.eventId), gone.on ? { on: gone.on } : { from: gone.from! });
}

/**
 * Routine links of an event, each with the day it shows on (`linkShownDays`), and the occurrences of the event shown
 * on those days (as the event is loaded: its exceptions before a change).
 * @param {EventWithRelations} event Event.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<{ held: (RoutineLinkRow & { id: string, day: string })[], occurrences: EventOccurrence[] }>} Links and occurrences.
 */
async function shownRoutineLinks(
  event: EventWithRelations,
  client: Prisma.TransactionClient = prisma,
): Promise<{ held: (RoutineLinkRow & { id: string; day: string })[]; occurrences: EventOccurrence[] }> {
  const links = await heldRoutineLinks(event.id, client);
  // None held: no day to tell (the schedules are not read).
  if (!links.length) return { held: [], occurrences: [] };
  // The days computed when the event was loaded (`findEventWithRelations`), else with the schedules loaded now.
  const shownDay = linkDaysOfEvent.get(event.routineLinks) ?? linkShownDays(await loadScheduleContext());
  const held = links.map((link) => ({ ...link, day: shownDay(link) }));
  const days = held.map((link) => link.day).sort();
  return { held, occurrences: days.length ? seriesOccurrences(event, days[0], days.at(-1)!) : [] };
}

/**
 * Sets the routines of the days of an occurrence: the links of the days it had are replaced by those given (the links
 * of its other days kept, as those already on its new days: another occurrence may have them), each once by
 * `routineId|date`.
 * @param {string} eventId Event the occurrence belongs to.
 * @param {readonly { routineId: string, date: string, shownDate?: string }[]} given Routines of its days (`shownDate`: moved with it, `resolveRoutineLinks`).
 * @param {OccurrenceDays | null} replaced Days whose links are replaced; null: every link of the event (a one-off event).
 * @returns {Promise<void>}
 */
async function saveRoutineLinks(eventId: string, given: readonly { routineId: string; date: string; shownDate?: string }[], replaced: OccurrenceDays | null): Promise<void> {
  // Moved with the event: each goes to the occurrence shown on its new day (none: dropped).
  const links = await resolveRoutineLinks(given);
  // The links of its days: by the day each occurrence shows on.
  const gone = await routineLinksOn(eventId, replaced);
  await prisma.$transaction([
    prisma.calendarEventRoutine.deleteMany({ where: gone }),
    prisma.calendarEventRoutine.createMany({
      data: [...new Map(links.map((link) => [occurrenceKey(link.routineId, link.date), link])).values()].map((link) => ({ eventId, routineId: link.routineId, date: parseDay(link.date) })),
      skipDuplicates: true,
    }),
  ]);
}

/**
 * Moves the routine links of the occurrences of a series from an occurrence, with them: each follows its occurrence
 * (`linkedEventOccurrence`: the one shown on its day, by the day that identifies it, as comments and times do; none or
 * several shown there: by its day), by as many days as it is moved (from the day each occurrence of a routine shows
 * on: the occurrence of that routine shown on the new day is linked, none there: the link is dropped,
 * `resolveRoutineLinks`), and / or to another event (a series split, or split into several).
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {EventWithRelations} event Event, as it was before the change (its exceptions tell the days of its occurrences).
 * @param {string | null} from First occurrence moved (the day that identifies it); null: every link.
 * @param {number} shift Days moved.
 * @param {string | ((day: string, occurrence: string | null, shown: readonly string[]) => string | null)} [to] Event they
 * go to, or the event of each one by the new day it shows on, the day that identifies its occurrence once moved (null:
 * none followed) and those of the occurrences shown on its day once moved (several: none followed); a null event: the
 * link goes, with its occurrence lost by the change. Optional. Default = the same.
 * @returns {Promise<void>}
 */
async function moveRoutineLinks(
  tx: Prisma.TransactionClient,
  event: EventWithRelations,
  from: string | null,
  shift: number,
  to: string | ((day: string, occurrence: string | null, shown: readonly string[]) => string | null) = event.id,
): Promise<void> {
  if (shift === 0 && to === event.id) return;
  const targetOf = typeof to === 'string' ? () => to : to;
  const { held, occurrences } = await shownRoutineLinks(event, tx);
  const moving = held.flatMap((link) => {
    const occurrence = linkedEventOccurrence(occurrences, link.day);
    if (from && (occurrence ?? link.day) < from) return [];
    const shown = occurrence ? [] : occurrencesShowing(occurrences, link.day).flatMap((other) => (other.occurrenceDate ? [addDays(other.occurrenceDate, shift)] : []));
    return [{ id: link.id, occurrence: occurrence && addDays(occurrence, shift), shown, ...shiftedRoutineLink({ routineId: link.routineId, date: formatDay(link.date) }, link.day, shift) }];
  });
  if (!moving.length) return;
  await tx.calendarEventRoutine.deleteMany({ where: { id: { in: moving.map((link) => link.id) } } });
  for (const [target, group] of groupBy(moving, (link) => targetOf(link.shownDate, link.occurrence, link.shown))) {
    if (target === null) continue;
    const links = shift === 0 ? group.map(({ routineId, date }) => ({ routineId, date })) : await resolveRoutineLinks(group);
    await tx.calendarEventRoutine.createMany({
      data: links.map((link) => ({ eventId: target, routineId: link.routineId, date: parseDay(link.date) })),
      skipDuplicates: true,
    });
  }
}

/** Ids of the lists of an event, as its input gives them (`eventRelationIds`). */
type EventRelationIds = Record<'contributorIds' | 'relationIds' | 'beneficiaryIds' | 'beneficiaryRelationIds' | 'categoryIds' | 'taskIds' | 'libraryDocumentIds' | 'projectResourceIds', string[]>;

/** Lists of an event, its project and its repetition as saved, read once before a change (`heldEvent`). */
interface HeldEvent {
  ids: EventRelationIds;
  projectId: string | null;
  recurrence: unknown;
}

/**
 * Lists of an event (contributors, categories, beneficiaries, relations, tasks, documents), its project and its
 * repetition as saved, before a change: what may stay (`keptOf`), and the lists a save writes again only when they
 * change (`eventRelations`).
 * @param {string} id Event.
 * @returns {Promise<HeldEvent>} Its lists, project and repetition (none for an event not found).
 */
async function heldEvent(id: string): Promise<HeldEvent> {
  const event = await prisma.calendarEvent.findUnique({
    where: { id },
    select: {
      projectId: true,
      contributors: CONTRIBUTOR_ID,
      categories: CATEGORY_ID,
      beneficiaries: CONTRIBUTOR_ID,
      beneficiaryRelations: RELATION_ID,
      relations: RELATION_ID,
      tasks: { select: { taskId: true } },
      ...LINKED_DOCUMENTS_SELECT,
      recurrence: true,
    },
  });
  const none = { contributors: [], categories: [], beneficiaries: [], beneficiaryRelations: [], relations: [], tasks: [], libraryDocuments: [], projectResources: [] };
  return { ids: eventRelationIds(event ?? none), projectId: event?.projectId ?? null, recurrence: event?.recurrence ?? null };
}

/**
 * Contributors, categories, beneficiaries and relations of an event (they may stay when its project changes, or once
 * archived), as `parseEvent` keeps them.
 * @param {HeldEvent} held Event as saved (`heldEvent`).
 * @returns {[string[], string[], string[], string[], string[], string[], string[], unknown]} Contributor ids, category ids, beneficiary ids, relation ids (beneficiaries or linked), its project, its documents of projects, its tasks and its repetition as saved.
 */
function keptOf({ ids, projectId, recurrence }: HeldEvent): [string[], string[], string[], string[], string[], string[], string[], unknown] {
  return [ids.contributorIds, ids.categoryIds, ids.beneficiaryIds, [...ids.beneficiaryRelationIds, ...ids.relationIds], projectId ? [projectId] : [], ids.projectResourceIds, ids.taskIds, recurrence];
}

/**
 * Refuses a change of an archived event, or of an event of an archived calendar.
 * @param {Pick<CalendarEvent, 'archivedAt' | 'calendarId'>} event Event, loaded.
 * @returns {Promise<void>}
 */
async function assertEventWritable(event: Pick<CalendarEvent, 'archivedAt' | 'calendarId'>): Promise<void> {
  refuseArchived(event);
  await assertNotArchived('calendar', event.calendarId);
}

/**
 * Validates event fields and the project, contributors (of the project only, those already there stay), relations
 * and categories they point to. Its calendar must not be archived, nor its new categories, beneficiaries and relations
 * (those already there stay).
 * @param {CalendarEventInput} input Event fields.
 * @param {string[]} [keep] Contributors already on the event. Optional.
 * @param {string[]} [keepCategories] Categories already on the event. Optional.
 * @param {string[]} [keepBeneficiaries] Beneficiaries (contributors) already on the event. Optional.
 * @param {string[]} [keepRelations] Relations already on the event (beneficiaries or linked). Optional.
 * @param {string[]} [keepProject] Project already of the event (kept even if archived). Optional.
 * @param {string[]} [keepResources] Documents of projects already linked to the event: those out of its project tree
 * stay while its tree does not change, and are dropped when it moves to another one. Optional.
 * @param {string[]} [keepTasks] Tasks already linked to the event (kept even if archived or out of its project tree). Optional.
 * @param {unknown} [keepRule] Repetition already of the event: saved out of the limits of its duration, it stays. Optional.
 * @returns {Promise<ReturnType<typeof calendarEventInputSchema.parse>>} Validated fields.
 */
async function parseEvent(
  input: CalendarEventInput,
  keep: string[] = [],
  keepCategories: string[] = [],
  keepBeneficiaries: string[] = [],
  keepRelations: string[] = [],
  keepProject: string[] = [],
  keepResources: string[] = [],
  keepTasks: string[] = [],
  keepRule: unknown = null,
) {
  const event = parseInput(calendarEventInputSchema, input);
  // A page opened before the exceptions were kept in the table sends them in the rule: refused rather than lost.
  assertRhythmsOnly([event.recurrence]);
  // Its repetition within the limits of the duration of its occurrences (one saved before that breaks them stays).
  const broken = newLimitBreak([{ rule: event.recurrence }], [{ rule: storedRecurrence(keepRule) }]);
  if (broken) throw fieldError('recurrence', broken.message);
  await assertActive(prisma.project, event.projectId, 'Projet', { keep: keepProject, field: 'projectId' });
  const rootOf = await loadProjectRootOf();
  event.projectResourceIds =
    (await checkLinkedDocuments(event, { projectId: event.projectId, previous: keepResources, moved: rootOf(keepProject[0] ?? null) !== rootOf(event.projectId), rootOf })) ?? [];
  await assertAllExist(prisma.contributor, event.contributorIds, PERSON_WORDS.assignee);
  await assertProjectContributors(event.projectId ?? null, event.contributorIds, keep, 'contributorIds');
  await assertBeneficiaries({ contributorIds: event.beneficiaryIds, relationIds: event.beneficiaryRelationIds }, { keep: { contributorIds: keepBeneficiaries, relationIds: keepRelations } });
  await activeIds(prisma.treasuryRelation, event.relationIds, 'Relation', { keep: keepRelations, field: 'relationIds' });
  await usableCategoryIds('EVENTS', event.categoryIds, { keep: keepCategories, field: 'categoryIds' });
  const tasks = await prisma.task.findMany({ where: { id: { in: event.taskIds } }, select: { id: true, label: true, projectId: true, archivedAt: true } });
  if (tasks.length !== new Set(event.taskIds).size) throw notFound('Tâche');
  // Tasks added: not archived; with a project, of its project, its sub-projects or of none (those already linked stay).
  const added = tasks.filter((task) => !keepTasks.includes(task.id));
  for (const task of added) refuseArchived(task, 'taskIds');
  if (event.projectId && added.some((task) => task.projectId !== null)) {
    const subtree = subtreeOf(await prisma.project.findMany({ select: { id: true, parentId: true } }), event.projectId);
    if (added.some((task) => task.projectId !== null && !subtree.has(task.projectId))) throw fieldError('taskIds', 'Les tâches doivent être du projet de l’évènement, de l’un de ses sous-projets, ou sans projet.');
  }
  // A task is about an event of someone of its assignees, its own or inherited (or either side has nobody).
  const taskAssignees = tasks.length ? await effectiveTasks(tasks.map((task) => task.id)) : new Map<string, EffectiveTask>();
  const apart: { label: string }[] = tasks.filter((task) => !sharePeople([...(taskAssignees.get(task.id)?.assigneeIds ?? [])], event.contributorIds));
  // Routines of a day of the event (the one edited, for an occurrence): by the day each occurrence shows on (one moved
  // there and kept apart is identified by the day of its rule).
  const loaded = await loadLinkShownDays(event.routineLinks);
  // Moved with the event: the day it shows on now is given.
  const shownOn = (link: { routineId: string; date: string; shownDate?: string }) => link.shownDate ?? loaded(link);
  // Its last day: that of the hours of its first day too (a night of its « Horaires » ends the day after).
  const lastDay = [event.endDate, addDays(event.startDate, eventHoursOn(event, event.startDate).endDays ?? 0)].sort().at(-1)!;
  if (event.routineLinks.some((link) => shownOn(link) < event.startDate || shownOn(link) > lastDay)) {
    const message = 'Une routine rattachée doit l’être un jour de l’évènement.';
    throw fieldError('routineLinks', message);
  }
  const routineIds = [...new Set(event.routineLinks.map((link) => link.routineId))];
  const routines = await prisma.routine.findMany({ where: { id: { in: routineIds } }, select: { id: true, label: true } });
  if (routines.length !== routineIds.length) throw notFound('Routine');
  const inheritance = routines.length ? await loadRoutineInheritance() : new Map<string, StoredInheritingRoutine>();
  apart.push(...routines.filter((routine) => !sharePeople(effectiveRoutineOf(inheritance, routine.id)?.routine.assigneeIds ?? [], event.contributorIds)));
  if (apart.length) {
    const message = `Sans contributeur en commun avec l’évènement : ${apart.map((task) => `« ${task.label} »`).join(', ')}.`;
    throw fieldError(routines.some((routine) => apart.includes(routine)) && !tasks.some((task) => apart.includes(task)) ? 'routineLinks' : 'taskIds', message);
  }
  Object.assign(event, storedLocation(event));
  if (event.allDay) {
    event.startTime = null;
    event.endTime = null;
    // No travel time to a whole day.
    event.travelBefore = 0;
    event.travelAfter = 0;
  }
  const calendarId = await resolveCalendarId(event.calendarId);
  await assertNotArchived('calendar', calendarId, { field: 'calendarId' });
  return { ...event, calendarId };
}

/**
 * Prisma writes of the relations of validated event fields: each list connected (a new event), or set (a changed one:
 * only the lists that change, those given as the event holds them are not written again).
 * @param {Awaited<ReturnType<typeof parseEvent>>} event Fields.
 * @param {EventRelationIds} [held] Lists of the event changed, as saved (`heldEvent`); none: a new event. Optional.
 * @returns {object} Relations.
 */
function eventRelations(event: Awaited<ReturnType<typeof parseEvent>>, held?: EventRelationIds) {
  /**
   * Write of one list: connected, set when it changes, none when it stays.
   * @param {keyof EventRelationIds} field List.
   * @returns {object | undefined} Write.
   */
  const write = (field: keyof EventRelationIds) => {
    if (!held) return { connect: connectIds(event[field]) };
    return sameInheritedValue(held[field], event[field]) ? undefined : { set: connectIds(event[field]) };
  };
  /**
   * Write of one list kept in a link table (`CalendarEventTask`, `CalendarEventContributor`…): created, replaced when it changes, none when it stays.
   * @param {keyof EventRelationIds} field List.
   * @param {K} key Column of the link rows holding the id of the row linked.
   * @returns {object | undefined} Write.
   */
  const linksWrite = <K extends string>(field: keyof EventRelationIds, key: K) => {
    if (!held) return linkRows(key, event[field]);
    return sameInheritedValue(held[field], event[field]) ? undefined : relinkRows(key, event[field]);
  };
  return {
    contributors: linksWrite('contributorIds', 'contributorId'),
    relations: linksWrite('relationIds', 'relationId'),
    beneficiaries: linksWrite('beneficiaryIds', 'contributorId'),
    beneficiaryRelations: linksWrite('beneficiaryRelationIds', 'relationId'),
    categories: linksWrite('categoryIds', 'categoryId'),
    tasks: linksWrite('taskIds', 'taskId'),
    libraryDocuments: write('libraryDocumentIds'),
    projectResources: linksWrite('projectResourceIds', 'resourceId'),
  };
}

/**
 * Ids of the relations of a loaded event, as its input gives them.
 * @param {Pick<EventWithRelations, 'contributors' | 'relations' | 'beneficiaries' | 'beneficiaryRelations' | 'categories' | 'tasks' | 'libraryDocuments' | 'projectResources'>} event Event (its lists, each item with its id).
 * @returns {EventRelationIds} Ids of its contributors, relations, beneficiaries, categories, tasks and documents.
 */
function eventRelationIds(
  event: Pick<EventWithRelations, 'contributors' | 'relations' | 'beneficiaries' | 'beneficiaryRelations' | 'categories' | 'tasks' | 'libraryDocuments' | 'projectResources'>,
): EventRelationIds {
  return {
    contributorIds: contributorIdsOf(event.contributors),
    relationIds: relationIdsOf(event.relations),
    beneficiaryIds: contributorIdsOf(event.beneficiaries),
    beneficiaryRelationIds: relationIdsOf(event.beneficiaryRelations),
    categoryIds: categoryIdsOf(event.categories),
    taskIds: linkedIds(event.tasks, 'taskId'),
    ...linkedDocumentIds(event),
  };
}

/**
 * Prisma data of validated event fields.
 * @param {Awaited<ReturnType<typeof parseEvent>>} event Fields.
 * @returns {object} Scalar data and relations.
 */
function eventData(event: Awaited<ReturnType<typeof parseEvent>>) {
  return {
    label: event.label,
    description: event.description,
    location: event.location,
    locationLat: event.locationLat,
    locationLon: event.locationLon,
    links: event.links,
    allDay: event.allDay,
    startDate: parseDay(event.startDate),
    ...hoursData(event, event.recurrence, event.startDate),
    recurrence: event.recurrence ? storedRhythm(event.recurrence) : undefined,
    reminders: toJson(normalizedReminders(event.reminders)),
    travelBefore: event.travelBefore,
    travelAfter: event.travelAfter,
    projectId: event.projectId,
    calendarId: event.calendarId,
    busy: event.busy,
  };
}

/**
 * Hours of validated event fields on a rule, moved by some days (`hoursData`).
 * @param {Awaited<ReturnType<typeof parseEvent>>} event Fields.
 * @param {Recurrence | null} rule Rule of the series written (moved already).
 * @param {number} shift Days the series moves by.
 * @returns {{ startTime: string | null, endTime: string | null, endDays: number, weekdayHours: WeekdayHours[] }} Hours, and the days from its start to its end.
 */
const keptHours = (event: Awaited<ReturnType<typeof parseEvent>>, rule: Recurrence | null, shift: number) =>
  eventHoursKept({ ...event, recurrence: rule, weekdayHours: shiftedWeekdayHours(event.weekdayHours, shift) });

/**
 * Prisma data of the hours and last day of validated event fields on a rule, from a first day, moved by some days (a
 * series moved or cut: its other hours by weekday turn with its rule, `shiftedWeekdayHours`), kept to the weekdays of
 * that rule (`eventHoursKept`: a day no longer repeated leaves its line, a line without a day goes; none left: null; a
 * line become its first hours gives its last day, the next one for a night).
 * @param {Awaited<ReturnType<typeof parseEvent>>} event Fields.
 * @param {Recurrence | null} rule Rule of the series written (moved already).
 * @param {string} start First day of the series written.
 * @param {number} [shift=0] Days the series moves by. Optional. Default = 0.
 * @returns {{ endDate: Date, startTime: string | null, endTime: string | null, weekdayHours: Prisma.InputJsonValue | typeof Prisma.DbNull }} Data.
 */
function hoursData(event: Awaited<ReturnType<typeof parseEvent>>, rule: Recurrence | null, start: string, shift = 0) {
  const kept = keptHours(event, rule, shift);
  return { endDate: parseDay(addDays(start, kept.endDays)), startTime: kept.startTime, endTime: kept.endTime, weekdayHours: kept.weekdayHours.length ? toJson(kept.weekdayHours) : Prisma.DbNull };
}

/** Other hours by weekday of an event once read (each occurrence of it reads them). */
const weekdayHoursOfEvent = new WeakMap<object, WeekdayHours[]>();

/**
 * Hours of a stored event: its first hours and its other hours by weekday (`readWeekdayHours`, read once per event).
 * @param {CalendarEvent} event Event.
 * @returns {{ allDay: boolean, startTime: string | null, endTime: string | null, weekdayHours: WeekdayHours[] }} Hours.
 */
function storedHours(event: CalendarEvent): { allDay: boolean; startTime: string | null; endTime: string | null; weekdayHours: WeekdayHours[] } {
  let weekdayHours = weekdayHoursOfEvent.get(event);
  if (!weekdayHours) weekdayHoursOfEvent.set(event, (weekdayHours = readWeekdayHours(event.weekdayHours)));
  return { allDay: event.allDay, startTime: event.startTime, endTime: event.endTime, weekdayHours };
}

/**
 * Start and end hours of a series on a day of its rule (the line of its weekday, else its first hours).
 * @param {CalendarEvent} event Event.
 * @param {string} date Day of its rule.
 * @returns {{ startTime: string | null, endTime: string | null }} Hours.
 */
function seriesTimesOn(event: CalendarEvent, date: string): { startTime: string | null; endTime: string | null } {
  const { startTime, endTime } = eventHoursOn(storedHours(event), date);
  return { startTime, endTime };
}

/**
 * Days from the start of an occurrence with hours of its own (« modifiée », no last day of its own) to its end: on a
 * series of a day or a night, the next day for a night (its end not after its start, `lineEndDays`), else the same
 * day; on a longer one, those of its series.
 * @param {{ startTime: string | null, endTime: string | null }} hours Its hours.
 * @param {number} seriesSpan Days of its series that day.
 * @returns {number} Days.
 */
const ownHoursSpan = (hours: { startTime: string | null; endTime: string | null }, seriesSpan: number): number =>
  seriesSpan <= 1 && hours.startTime && hours.endTime ? lineEndDays({ startTime: hours.startTime, endTime: hours.endTime }) : seriesSpan;

/**
 * Loads an event with the rows of its exceptions (its rule is read with them, `eventRule`), or throws NOT_FOUND.
 * @param {string} id Event id.
 * @returns {Promise<CalendarEvent & { exceptions: ExceptionRow[] }>} Event.
 */
function findEvent(id: string): Promise<CalendarEvent & { exceptions: ExceptionRow[] }> {
  return orNotFound(prisma.calendarEvent.findUnique({ where: { id }, include: { exceptions: { select: EXCEPTION_ROW_SELECT } } }), 'Évènement');
}

/**
 * Creates an event, with the exceptions written in its list (a day or a period, kept in its table:
 * `writeEventExceptions`). A rule sent with exceptions in it (a page opened before they were kept
 * apart) is refused (`assertRhythmsOnly`). A copy (« Dupliquer ») of an event archived, or of an archived calendar, is
 * refused (read only: restored first, then copied); it keeps the saved timers of the event copied, in the same
 * transaction.
 * @param {CalendarEventInput} input Event.
 * @param {readonly EventExceptionWritten[]} [written] Exceptions written from its list (`writeEventExceptions`). Optional. Default = none.
 * @param {string | null} [copyOf] Event it is a copy of. Optional. Default = not a copy.
 * @returns {Promise<CalendarEvent>} Event.
 */
export async function createCalendarEvent(input: CalendarEventInput, written: readonly EventExceptionWritten[] = [], copyOf: string | null = null): Promise<CalendarEvent> {
  if (copyOf) await assertEventWritable(await orNotFound(prisma.calendarEvent.findUnique({ where: { id: copyOf }, select: { archivedAt: true, calendarId: true } }), 'Évènement'));
  const event = await parseEvent(input);
  return inTransaction(async () => {
    const created = await prisma.calendarEvent.create({
      data: { ...eventData(event), ...eventRelations(event), ...(copyOf && { savedCountdowns: await linkedSavedCountdowns('EVENT', copyOf) }) },
    });
    await saveRoutineLinks(created.id, event.routineLinks, null);
    if (event.recurrence && written.length) await writeEventExceptions(created.id, written);
    return created;
  });
}

/** Rules of the events loaded, read once per event (`eventRule`). */
const eventRules = new WeakMap<object, Recurrence | null>();

/**
 * Rule of an event as everything reads it: its rule as stored (its rhythm alone) with the rows of its table
 * (`CalendarEventException`, the one place its exceptions live, `eventRepetition`): an occurrence deleted alone
 * « supprimée », one cancelled « annulée » (neither takes one of its number of times), any other « modifiée ».
 * @param {{ recurrence: unknown, exceptions?: readonly ExceptionRow[] }} event Event (its rows loaded; none: none).
 * @returns {Recurrence | null} Rule, none for a one-off event.
 */
export function eventRule(event: { recurrence: unknown; exceptions?: readonly ExceptionRow[] }): Recurrence | null {
  const known = eventRules.get(event);
  if (known !== undefined) return known;
  const rule = eventRepetition(
    event.recurrence,
    (event.exceptions ?? []).map((row) => ({ date: formatDay(row.date), to: formatOptionalDay(row.to), reason: row.reason, cancelled: row.cancelled, calledOff: row.calledOff })),
  );
  eventRules.set(event, rule);
  return rule;
}

/**
 * Rule of an event as it is given: its rhythm alone (its exceptions are those of its table, `calendarEventExceptions`).
 * @param {{ recurrence: unknown, exceptions?: readonly ExceptionRow[] }} event Event.
 * @returns {StoredRhythm | null} Rule, none for a one-off event.
 */
function eventRhythm(event: { recurrence: unknown; exceptions?: readonly ExceptionRow[] }): StoredRhythm | null {
  const rule = eventRule(event);
  return rule && ruleApart(rule).recurrence;
}

/**
 * Days of a rule up to a day, computed once: its occurrences (cancelled ones included), and the days its occurrences
 * deleted alone take away (days of its pattern, up to its end: its end date, or its last one that takes place).
 * @param {Recurrence} rule Rule (with its exceptions).
 * @param {string} start First day of the series.
 * @param {string} to Last day looked at.
 * @returns {(day: string) => boolean} Whether a day is one of it.
 */
function ruleDays(rule: Recurrence, start: string, to: string): (day: string) => boolean {
  const shown = new Set(occurrenceDates(rule, start, start, to));
  const skipped = skippedDays(rule);
  const end = rule.until ?? (rule.count !== null ? lastOccurrenceTakingPlace(rule, start) : undefined);
  const pattern = new Set(skipped.size ? occurrenceDates(rulePattern(rule), start, start, to) : []);
  return (day) => shown.has(day) || (skipped.has(day) && (end === undefined || day <= end) && pattern.has(day));
}

/**
 * Whether a day is one of a rule: an occurrence, or a day its exception there takes away (an occurrence deleted alone).
 * @param {Recurrence} rule Rule (with its exceptions).
 * @param {string} start First day of the series.
 * @param {string} day Day.
 * @returns {boolean} A day of it.
 */
const isRuleDay = (rule: Recurrence, start: string, day: string): boolean => day >= start && ruleDays(rule, start, day)(day);

/**
 * Checks the occurrence a scoped change applies to.
 * @param {CalendarEvent} event Event (the rows of its exceptions loaded).
 * @param {string | null | undefined} occurrenceDate Occurrence.
 * @returns {{ rule: Recurrence, date: string } | null} Rule and date, or null for a one-off event (NOT_FOUND-like refusal
 * « Occurrence introuvable. » for a date that is not one of its rule).
 */
function occurrenceOf(event: CalendarEvent & { exceptions?: readonly ExceptionRow[] }, occurrenceDate: string | null | undefined): { rule: Recurrence; date: string } | null {
  const rule = eventRule(event);
  if (!rule) return null;
  if (!occurrenceDate) throw clientError('BAD_USER_INPUT', 'Occurrence manquante.');
  // One of its days (one deleted alone too, to restore it): another date (before its start, out of its rule) would
  // change the series from nowhere.
  if (!isRuleDay(rule, formatDay(event.startDate), occurrenceDate)) throw clientError('BAD_USER_INPUT', 'Occurrence introuvable.');
  return { rule, date: occurrenceDate };
}

/**
 * Ends a series the day before a date, its occurrences before it unchanged, cancelled ones included (`ruleEndedBefore`),
 * and drops its exceptions from then.
 * @param {CalendarEvent} event Series.
 * @param {Recurrence} rule Its rule (with its exceptions).
 * @param {string} date First date no longer in the series.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @returns {Promise<void>}
 */
async function endSeriesBefore(event: CalendarEvent, rule: Recurrence, date: string, tx: Prisma.TransactionClient): Promise<void> {
  // None before it (all deleted): it ends the day before, not on it.
  const ended = ruleEndedBefore(rule, formatDay(event.startDate), date) ?? { ...rule, count: null, until: addDays(date, -1) };
  await tx.calendarEvent.update({ where: { id: event.id }, data: { recurrence: storedRhythm(ended) } });
  await tx.calendarEventException.deleteMany({ where: { eventId: event.id, date: { gte: parseDay(date) } } });
  // A period reaching it ends the day before.
  await periodsEndedBefore(tx, event.id, date);
  // Its count kept, it may end before an exception of its own: no longer a day of it.
  await pruneEventExceptions(event.id, tx);
}

/**
 * A period of the exceptions of an event reaching a day from before, cut there (`exceptionsCutAt`): its part before
 * (ending the day before) and its part from that day (one day left: that day).
 * @param {{ date: Date, to: Date | null }} row Exception (its period).
 * @param {string} date Day it is cut at.
 * @returns {{ before: DatedException, after: DatedException }} Its two parts.
 */
function periodCutAt(row: { date: Date; to: Date | null }, date: string): { before: DatedException; after: DatedException } {
  const { before, after } = exceptionsCutAt([{ date: formatDay(row.date), to: formatOptionalDay(row.to) }], date);
  return { before: before[0], after: after[0] };
}

/**
 * Periods of the exceptions of an event ending the day before a day when they reach it (one day left: that day).
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} eventId Event.
 * @param {string} date First day cut away.
 * @returns {Promise<void>}
 */
async function periodsEndedBefore(tx: Prisma.TransactionClient, eventId: string, date: string): Promise<void> {
  const reaching = await tx.calendarEventException.findMany({ where: { eventId, date: { lt: parseDay(date) }, to: { gte: parseDay(date) } }, select: { id: true, date: true, to: true } });
  for (const row of reaching) {
    await tx.calendarEventException.update({ where: { id: row.id }, data: { to: parseOptionalDay(periodCutAt(row, date).before.to ?? null) } });
  }
}

/**
 * Event with a day of a period of its exceptions standing apart from it (`withDayApart`): the period cut into what is
 * before, that day alone (its kind, reason and hours, with the other fields of its series that day, as a change of an
 * occurrence alone writes them) and what is after. What a change of one occurrence within a period starts from: one
 * exception per day, that day's own. Loaded again when cut.
 * @param {EventWithRelations} event Event (its rows loaded).
 * @param {string} date Day.
 * @returns {Promise<EventWithRelations>} Event, its rows as they are now.
 */
async function withDayApartRow(event: EventWithRelations, date: string): Promise<EventWithRelations> {
  const row = event.exceptions.find((item) => item.to && formatDay(item.date) <= date && date <= formatDay(item.to));
  if (!row?.to) return event;
  const from = formatDay(row.date);
  const to = formatDay(row.to);
  const day = toOccurrence(event, date, row);
  const { id: _id, date: _date, to: _to, ...kind } = row;
  const piece = (first: string, last: string) => ({ ...kind, links: kind.links ?? Prisma.DbNull, date: parseDay(first), to: parseOptionalDay(last > first ? last : null) });
  await prisma.$transaction(async (tx) => {
    if (from < date) await tx.calendarEventException.update({ where: { id: row.id }, data: { to: parseOptionalDay(addDays(date, -1) > from ? addDays(date, -1) : null) } });
    else await tx.calendarEventException.delete({ where: { id: row.id } });
    await tx.calendarEventException.create({
      data: {
        eventId: event.id,
        date: parseDay(date),
        reason: row.reason,
        cancelled: row.cancelled,
        calledOff: row.calledOff,
        ...(!row.cancelled && {
          label: day.label,
          description: day.description,
          location: day.location,
          locationLat: day.locationLat,
          locationLon: day.locationLon,
          links: toJson(day.links),
          allDay: day.allDay,
          startDate: parseDay(day.startDate),
          startTime: day.startTime,
          endDate: parseDay(day.endDate),
          endTime: day.endTime,
          travelBefore: day.travelBefore,
          travelAfter: day.travelAfter,
        }),
      },
    });
    if (date < to) await tx.calendarEventException.create({ data: piece(addDays(date, 1), to) });
  });
  return findEventWithRelations(event.id);
}

/**
 * Writes exceptions given from the list of the exceptions of a series (`EventExceptionWritten`), each on its day or its
 * period, replacing the one starting there: « supprimée » (`cancelled`), « annulée » (`calledOff`) or « modifiée »
 * with other hours; a day with the other fields of its series that day, a period with none (they stay its series').
 * Refused when two exceptions would share a day (`exceptionOverlapError`), or a « modifiée » one has no hours. Their
 * occurrences gone take their comments, times, checklists and routine links (`leavingOccurrences`), to confirm with
 * the save.
 * @param {string} id Event.
 * @param {readonly EventExceptionWritten[]} written Exceptions.
 * @returns {Promise<OccurrenceLoss>} What they take.
 */
async function writeEventExceptions(id: string, written: readonly EventExceptionWritten[]): Promise<OccurrenceLoss> {
  const loaded = await findEventWithRelations(id);
  await assertEventWritable(loaded);
  const rule = eventRule(loaded);
  if (!rule) throw clientError('BAD_USER_INPUT', 'Un évènement qui ne se répète pas n’a pas d’exceptions.');
  const given = parseInput(z.array(eventExceptionWrittenSchema).max(MAX_RULE_EXCEPTIONS), written).map((item) => ({ ...item, to: item.to && item.to > item.date ? item.to : null, reason: item.reason || null }));
  const replaced = new Set(given.map((item) => item.date));
  const kept = loaded.exceptions.filter((row) => !replaced.has(formatDay(row.date)));
  const overlap = exceptionOverlapError([...kept.map((row) => ({ date: formatDay(row.date), to: formatOptionalDay(row.to) })), ...given]);
  if (overlap) throw clientError('BAD_USER_INPUT', overlap.message);
  const after = withExceptions(rule, [
    ...ruleExceptions(rule).filter((exception) => !replaced.has(exception.date)),
    ...given.map((item): RuleException => ({ date: item.date, ...(item.to && { to: item.to }), kind: item.kind })),
  ]);
  const leaving = await leavingOccurrences(loaded, after);
  await prisma.$transaction(async (tx) => {
    await leaving.settle(tx);
    for (const item of given) {
      const series = toOccurrence(loaded, item.date, undefined);
      const hours = item.kind === 'MOVED' ? { allDay: Boolean(item.allDay), startTime: item.allDay ? null : (item.startTime ?? null), endTime: item.allDay ? null : (item.endTime ?? null) } : {};
      // A day « modifiée » with hours of its own: its last day told by them (a night: the next day).
      const ownEnd = item.kind === 'MOVED' && !item.allDay ? { endDate: parseDay(addDays(series.startDate, ownHoursSpan(hours as { startTime: string | null; endTime: string | null }, daysBetween(series.startDate, series.endDate)))) } : {};
      const data = {
        to: parseOptionalDay(item.to),
        reason: item.reason,
        ...eventRowFlags(item.kind),
        ...(item.to
          ? { label: null, description: null, location: null, locationLat: null, locationLon: null, links: Prisma.DbNull, startDate: null, endDate: null, travelBefore: null, travelAfter: null, allDay: null, startTime: null, endTime: null, ...hours }
          : {
              label: series.label,
              description: series.description,
              location: series.location,
              locationLat: series.locationLat,
              locationLon: series.locationLon,
              links: toJson(series.links),
              allDay: series.allDay,
              startDate: parseDay(series.startDate),
              startTime: series.startTime,
              endDate: parseDay(series.endDate),
              endTime: series.endTime,
              travelBefore: series.travelBefore,
              travelAfter: series.travelAfter,
              ...hours,
              ...ownEnd,
            }),
      };
      await tx.calendarEventException.upsert({ where: { eventId_date: { eventId: id, date: parseDay(item.date) } }, create: { eventId: id, date: parseDay(item.date), ...data }, update: data });
    }
  });
  return leaving.loss;
}

/**
 * Updates an event. For a recurring event, the change applies to one occurrence (THIS: calendar, project,
 * contributors and categories stay those of the series), to it and the following ones (FOLLOWING: the
 * series is split), or to the whole series (ALL: dates moved by as much as the occurrence was).
 * @param {string} id Event id.
 * @param {CalendarEventInput} input New fields (dates of the occurrence; its rule, its rhythm alone).
 * @param {EventScope} scope Scope.
 * @param {string | null} [occurrenceDate] Occurrence changed. Optional for a one-off event.
 * @param {boolean} [confirmLoss] Occurrences made to disappear, with comments, times or checklists, confirmed (`confirmLostOccurrences`). Optional.
 * @param {Recurrence | null} [movedRule] New rule of a series on the last day of the month moved to another day (FOLLOWING,
 * ALL), chosen by the user; none there: refused with the rule proposed (`RULE_CHOICE_REQUIRED`). Optional.
 * @param {EventExceptionsChange} [exceptions] Exceptions of the series restored (`restoreEventException`), changed
 * alone (`changeEventException`) and written from its list (`writeEventExceptions`) with the save, first, in the same
 * transaction: all or nothing. Optional.
 * @param {ReadonlySet<string>} [touched] Fields a patch gives (`patchCalendarEvent`): its links to routines written again only when they or its days change. Optional. Default = every field.
 * @returns {Promise<CalendarEvent>} Updated (or new, after a split) event.
 */
export async function updateCalendarEvent(
  id: string,
  input: CalendarEventInput,
  scope: EventScope,
  occurrenceDate?: string | null,
  confirmLoss?: boolean,
  movedRule?: Recurrence | null,
  exceptions?: EventExceptionsChange,
  touched?: ReadonlySet<string>,
): Promise<CalendarEvent> {
  // Its exceptions restored, changed and deleted first, on the series as it is, then the save: all or nothing. Their
  // losses and those of the save are confirmed together: added up, then nothing changed while unconfirmed.
  return inTransaction(async () => {
    const losses: OccurrenceLoss[] = [];
    if (exceptions) {
      const { restored, changed, written } = exceptions;
      for (const date of restored) losses.push(await restoreEventException(id, date));
      // One restored is not changed too.
      for (const change of changed.filter((item) => !restored.includes(item.date))) await changeEventException(id, change);
      if (written.length) losses.push(await writeEventExceptions(id, written));
    }
    let saved: CalendarEvent;
    try {
      saved = await savedCalendarEvent(id, input, scope, occurrenceDate, confirmLoss, movedRule, touched);
    } catch (error) {
      const lost = refusedLoss(error);
      if (lost) assertLossConfirmed([lost, ...losses], false);
      throw error;
    }
    assertLossConfirmed(losses, confirmLoss);
    await pruneEventExceptions(saved.id);
    return saved;
  });
}

/**
 * Removes the exceptions of an event that are no longer days of its rule once saved or cut (`prunedExceptions`, as the
 * other repetitions do): a day that becomes a day of the rule again has none.
 * @param {string} id Event.
 * @param {Prisma.TransactionClient | typeof prisma} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<void>}
 */
async function pruneEventExceptions(id: string, client: Prisma.TransactionClient | typeof prisma = prisma): Promise<void> {
  const event = await client.calendarEvent.findUnique({ where: { id }, include: { exceptions: { select: EXCEPTION_ROW_SELECT } } });
  const rule = event && eventRule(event);
  if (!event || !rule || !event.exceptions.length) return;
  const kept = new Set(ruleExceptions(prunedExceptions(rule, formatDay(event.startDate))).map((exception) => exception.date));
  const gone = event.exceptions.filter((row) => !kept.has(formatDay(row.date)));
  if (gone.length) await client.calendarEventException.deleteMany({ where: { eventId: id, date: { in: gone.map((row) => row.date) } } });
}

/**
 * Changes some fields of a one-off event (its panel, saved field by field): its fields as stored with those given
 * (`undefined`: unchanged), saved as the whole event (`updateCalendarEvent`, the same checks). A recurring event is
 * changed for a scope chosen (`updateCalendarEvent`), never by a patch.
 * @param {string} id Event.
 * @param {Partial<CalendarEventInput>} changes Fields given.
 * @param {boolean} [confirmLoss] Loss confirmed. Optional.
 * @returns {Promise<EventOccurrence[]>} Its occurrence as saved (a one-off event has one).
 */
export async function patchCalendarEvent(id: string, changes: Partial<CalendarEventInput>, confirmLoss?: boolean): Promise<EventOccurrence[]> {
  const event = await findEventWithRelations(id);
  if (eventRhythm(event)) throw clientError('BAD_USER_INPUT', 'Un évènement répété se modifie pour les occurrences choisies : cette occurrence, celle-ci et les suivantes, ou toutes.');
  const given: Partial<CalendarEventInput> = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
  const stored = seriesInput(event, formatDay(event.startDate));
  // Moved to other days without its links given: its links move with it, those out of its new days dropped.
  if ((given.startDate !== undefined || given.endDate !== undefined) && given.routineLinks === undefined) {
    const startDate = given.startDate ?? stored.startDate;
    const endDate = given.endDate ?? stored.endDate;
    given.routineLinks = shiftedRoutineLinks(stored.routineLinks ?? [], daysBetween(stored.startDate, startDate), startDate, endDate);
  }
  const saved = await updateCalendarEvent(id, { ...stored, ...given }, 'ALL', null, confirmLoss, null, undefined, new Set(Object.keys(given)));
  return (await eventOccurrences(formatDay(saved.startDate), formatDay(saved.endDate))).filter((occurrence) => occurrence.eventId === id);
}

/**
 * Marks an occurrence of a series deleted alone (`cancelled`), its own fields kept in its row.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} eventId Event.
 * @param {string} date Day of its rule.
 * @returns {Promise<void>}
 */
async function markDeleted(tx: Prisma.TransactionClient, eventId: string, date: string): Promise<void> {
  await tx.calendarEventException.upsert({ where: { eventId_date: { eventId, date: parseDay(date) } }, create: { eventId, date: parseDay(date), cancelled: true }, update: { cancelled: true } });
}

/**
 * What a series loses once an exception changes its occurrences (one given back takes a place of its number of times:
 * its last one leaves it): the comments, times, started checklists and routine links of the occurrences it no longer
 * has, with the rules of an occurrence deleted (`lostOccurrences`), and their deletion.
 * @param {EventWithRelations} event Event, as it is.
 * @param {Recurrence} after Its rule once the exception changed.
 * @returns {Promise<{ loss: OccurrenceLoss, settle: (tx: Prisma.TransactionClient) => Promise<void> }>} Numbers, and their deletion.
 */
async function leavingOccurrences(event: EventWithRelations, after: Recurrence): Promise<{ loss: OccurrenceLoss; settle: (tx: Prisma.TransactionClient) => Promise<void> }> {
  const before = eventRule(event);
  const start = formatDay(event.startDate);
  const gone = (day: string) => before !== null && occursOn(before, start, day) && !occursOn(after, start, day);
  const lost = await lostOccurrences('eventId', event.id, gone);
  const links = await eventRoutineLinksGone(event, gone);
  return {
    loss: { times: lost.times, comments: lost.comments, checklists: lost.checklists, links: links.length, shoppingLists: 0 },
    settle: async (tx) => {
      await lost.settle(tx);
      if (links.length) await tx.calendarEventRoutine.deleteMany({ where: { id: { in: links.map((link) => link.id) } } });
    },
  };
}

/** Fields of an event its links to routines follow: the links themselves and its days. */
const EVENT_LINK_KEYS = ['routineLinks', 'allDay', 'startDate', 'startTime', 'endDate', 'endTime'] as const;

/**
 * Saves a change of an event (`updateCalendarEvent` without exceptions given).
 * @param {string} id Event id.
 * @param {CalendarEventInput} input Fields.
 * @param {EventScope} scope Scope.
 * @param {string | null} [occurrenceDate] Occurrence. Optional for a one-off event.
 * @param {boolean} [confirmLoss] Loss confirmed. Optional.
 * @param {Recurrence | null} [movedRule] New rule chosen for a series on the last day of the month. Optional.
 * @param {ReadonlySet<string>} [touched] Fields a patch gives. Optional. Default = every field.
 * @returns {Promise<CalendarEvent>} Event saved.
 */
async function savedCalendarEvent(
  id: string,
  input: CalendarEventInput,
  scope: EventScope,
  occurrenceDate?: string | null,
  confirmLoss?: boolean,
  movedRule?: Recurrence | null,
  touched?: ReadonlySet<string>,
): Promise<CalendarEvent> {
  const before = (await findEvent(id)).projectId;
  const { event: updated, linkDays, linkShift = 0 } = await updateEventFields(id, input, scope, occurrenceDate, confirmLoss, movedRule ?? null);
  const fields = parseInput(calendarEventInputSchema, input);
  // A new project (not for one occurrence: it keeps the one of its series): the contributors follow the event into it.
  await followProject(before, updated.projectId, fields.contributorIds);
  // The routines of the days of the occurrence edited, on the event it now belongs to (given on the days of its series,
  // they go to its own days when it was changed alone: shown on other days).
  const shownOn = linkShift ? await loadLinkShownDays(fields.routineLinks) : null;
  const links = shownOn ? fields.routineLinks.map((link) => shiftedRoutineLink(link, link.shownDate ?? shownOn(link), linkShift)) : fields.routineLinks;
  // A patch leaving them and its days as they are: its links to routines stay as stored.
  if (!touched || EVENT_LINK_KEYS.some((key) => touched.has(key))) await saveRoutineLinks(updated.id, links, linkDays);
  return updated;
}

/** Fields of a recurring event that are those of its whole series: one occurrence alone (`THIS`) does not change them. */
const SERIES_FIELDS = [
  'recurrence',
  'weekdayHours',
  'reminders',
  'projectId',
  'calendarId',
  'busy',
  'contributorIds',
  'relationIds',
  'beneficiaryIds',
  'beneficiaryRelationIds',
  'categoryIds',
  'taskIds',
  'libraryDocumentIds',
  'projectResourceIds',
] as const;

/** Fields of the series given as lists of ids: compared whatever their order. */
const SERIES_ID_LISTS = new Set<string>(['contributorIds', 'relationIds', 'beneficiaryIds', 'beneficiaryRelationIds', 'categoryIds', 'taskIds', 'libraryDocumentIds', 'projectResourceIds']);

/** Message of the error refusing a field of the series changed for one occurrence alone. */
const SERIES_FIELD_MESSAGE = 'Ce champ vaut pour toute la série : modifiez « Celle-ci et les suivantes » ou « Toutes les occurrences ».';

/**
 * Refuses, for one occurrence alone, a field of the series given with another value than the series has
 * (BAD_USER_INPUT under the field): sent unchanged, they are kept as the series has them. A calendar not given
 * (null) is that of the series. Nothing is compared when the series' own values no longer pass the rules (former data).
 * @param {CalendarEventInput} given Fields given (validated), with the calendar as sent.
 * @param {CalendarEventInput} series Fields of the series on that occurrence (`seriesInput`).
 * @returns {void}
 */
function assertSeriesFieldsKept(given: CalendarEventInput, series: CalendarEventInput): void {
  const stored = calendarEventInputSchema.safeParse(series);
  if (!stored.success) return;
  /**
   * Comparable form of a field's value.
   * @param {string} field Field.
   * @param {unknown} value Value.
   * @returns {string} JSON (a list of ids sorted).
   */
  const comparable = (field: string, value: unknown): string => JSON.stringify(SERIES_ID_LISTS.has(field) && Array.isArray(value) ? [...(value as string[])].sort() : (value ?? null));
  for (const field of SERIES_FIELDS) {
    if (field === 'calendarId' && !given.calendarId) continue;
    if (comparable(field, given[field]) !== comparable(field, stored.data[field])) throw fieldError(field, SERIES_FIELD_MESSAGE);
  }
}

/**
 * Fields of an event (or of some of its occurrences) changed, the routines of its days aside; the routine links of the
 * occurrences moved follow them.
 * @param {string} id Event.
 * @param {CalendarEventInput} input Fields.
 * @param {EventScope} scope Occurrences changed.
 * @param {string | null} [occurrenceDate] Occurrence edited. Optional.
 * @param {boolean} [confirmLoss] Occurrences made to disappear confirmed (`confirmLostOccurrences`). Optional.
 * @param {Recurrence | null} [movedRule] New rule chosen for a series on the last day of the month moved (`shiftedSeries`,
 * `cutSeries`). Optional. Default = none.
 * @returns {Promise<{ event: CalendarEvent, linkDays: OccurrenceDays | null, linkShift?: number }>} Event the occurrence
 * belongs to, the days whose routine links its own replace (null: every link of a one-off event), and the days from
 * those the input gives to its own (an occurrence changed alone, edited with its series: shown on other days).
 */
async function updateEventFields(
  id: string,
  input: CalendarEventInput,
  scope: EventScope,
  occurrenceDate?: string | null,
  confirmLoss?: boolean,
  movedRule: Recurrence | null = null,
): Promise<{ event: CalendarEvent; linkDays: OccurrenceDays | null; linkShift?: number }> {
  const event = await findEvent(id);
  await assertEventWritable(event);
  // Comments written before they were on occurrences: placed before the occurrences change.
  await placeLegacyEventComments([id]);
  const held = await heldEvent(id);
  const fields = await parseEvent(input, ...keptOf(held));
  const occurrence = occurrenceOf(event, occurrenceDate);
  const relations = eventRelations(fields, held.ids);
  const newDays = { from: fields.startDate, to: fields.endDate };

  if (!occurrence) {
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.calendarEvent.update({ where: { id }, data: { ...eventData(fields), recurrence: fields.recurrence ? storedRhythm(fields.recurrence) : Prisma.DbNull, ...relations } });
      // Now repeating: the comments and times of its single occurrence go to its first one shown.
      const first = fields.recurrence ? await firstShownOccurrence(saved, tx) : null;
      if (first) await remapOccurrenceRows('eventId', id, (date) => (date === null ? first : undefined), { client: tx });
      return saved;
    });
    return { event: updated, linkDays: null };
  }
  const seriesStart = formatDay(event.startDate);
  // As it is before the change: the days of its occurrences tell those their routine links follow.
  let loaded = await findEventWithRelations(id);

  if (scope === 'THIS') {
    assertSeriesFieldsKept({ ...fields, calendarId: input.calendarId ?? null }, seriesInput(loaded, occurrence.date));
    // A day of a period stands apart from it first: its own exception changes.
    loaded = await withDayApartRow(loaded, occurrence.date);
    // One deleted alone comes back first, as « Rétablir » gives it back (its checks; a count: the last one that
    // leaves), then is changed as it is back in its series.
    if (exceptionRowOn(loaded.exceptions, occurrence.date)?.cancelled) {
      assertLossConfirmed([await restoreEventException(id, occurrence.date)], confirmLoss);
      loaded = await findEventWithRelations(id);
    }
    // Its days as they were: their routine links are its own, moved with it (those of its new days stay).
    const shown = shownOccurrence(loaded, occurrence.date);
    const override = {
      cancelled: false,
      label: fields.label,
      description: fields.description,
      location: fields.location,
      locationLat: fields.locationLat,
      locationLon: fields.locationLon,
      links: fields.links,
      allDay: fields.allDay,
      startDate: parseDay(fields.startDate),
      startTime: fields.startTime,
      endDate: parseDay(fields.endDate),
      endTime: fields.endTime,
      travelBefore: fields.travelBefore,
      travelAfter: fields.travelAfter,
    };
    await prisma.calendarEventException.upsert({
      where: { eventId_date: { eventId: id, date: parseDay(occurrence.date) } },
      create: { eventId: id, date: parseDay(occurrence.date), ...override },
      update: override,
    });
    return { event, linkDays: { from: shown.startDate, to: shown.endDate } };
  }

  // Days the occurrence edited moves by; its series moves with it (its rule too: on the same days of the week, of the
  // month or of the year, once moved). Weekly with its weeks counted, the weekdays changing week apart from the others
  // make series of their own (a single rule cannot hold both).
  const shift = daysBetween(occurrence.date, fields.startDate);
  const span = daysBetween(fields.startDate, fields.endDate);
  // The rule given (its rhythm) read with the exceptions of the series, as its occurrences are: moved with it; the
  // new rule chosen for a series on the last day of the month too, with them moved as much.
  const rule = fields.recurrence && withExceptions(fields.recurrence, ruleExceptions(occurrence.rule));
  if (movedRule) assertRhythmsOnly([movedRule]);
  const chosen = movedRule && withExceptions(movedRule, ruleExceptions(shiftedDates(occurrence.rule, shift)));

  if (scope === 'ALL' || occurrence.date === seriesStart) {
    // Its repetition removed: the event becomes the occurrence edited, on its day; else the series moves by as much as
    // the occurrence did, the event keeping the series of the occurrence edited.
    // On the last day of the month: the new rule chosen (none: refused with the rule proposed for the day it goes to).
    const series = rule ? rhythmProposed(() => shiftedSeries(rule, seriesStart, shift, chosen, fields.startDate)) : [];
    const own = series.length ? seriesOn(series, fields.startDate) : null;
    const startDate = own ? own.start : fields.startDate;
    const moved = own ? movedOccurrence(seriesStart, shift, true) : movedOccurrence(occurrence.date, 0, false);
    // Occurrences that no longer exist once moved (another rule, no longer repeating): their comments, times,
    // checklists and routine links go, with the save.
    const gone = (day: string) => {
      if (!occursOn(occurrence.rule, seriesStart, day)) return false;
      const after = moved(day);
      if (after === null) return false;
      return !series.some((item) => occursOn(item.rule, item.start, after ?? day));
    };
    // No longer repeating: the links of its other occurrences go (`saveRoutineLinks` replaces every one).
    const shown = shownOccurrence(loaded, occurrence.date);
    const replaced = own ? undefined : { from: seriesStart, kept: { from: shown.startDate, to: shown.endDate } };
    const settle = await confirmLostOccurrences('eventId', id, gone, confirmLoss, await lostRoutineLinks(loaded, gone, replaced));
    const updated = await prisma.$transaction(async (tx) => {
      await settle(tx);
      if (own) {
        // The other series are new events; the occurrences edited alone, comments, times and routine links follow
        // their occurrence into its series (moved, the fields changed applied).
        const others = series.filter((item) => item !== own);
        const created = await createSeries(tx, event, fields, others, shift);
        const targets = [{ ...own, to: id }, ...others.map((item, index) => ({ ...item, to: created[index].id }))];
        await followSeries(tx, loaded, fields, { from: seriesStart, shift, targets, span });
      } else {
        // A one-off event now: no occurrence of its own.
        await tx.calendarEventException.deleteMany({ where: { eventId: id } });
        await remapOccurrenceRows('eventId', id, moved, { client: tx });
      }
      return tx.calendarEvent.update({
        where: { id },
        data: {
          ...eventData(fields),
          startDate: parseDay(startDate),
          ...hoursData(fields, own?.rule ?? null, startDate, shift),
          recurrence: own?.rule ? storedRhythm(own.rule) : Prisma.DbNull,
          ...relations,
        },
      });
    });
    // A one-off event now: its routine links are those of its days.
    return own ? { event: updated, ...(await editedOccurrenceDays(updated.id, addDays(occurrence.date, shift), newDays)) } : { event: updated, linkDays: null };
  }

  // FOLLOWING: the series ends before the occurrence, a new one starts with the changes (one per group of weekdays
  // changing week apart, see above).
  const series = rule ? rhythmProposed(() => cutSeries(rule, occurrence.rule, seriesStart, occurrence.date, shift, chosen)) : [];
  const own = series.length ? seriesOn(series, fields.startDate) : null;
  // Following occurrences that the new series do not have once moved: their comments, times, checklists and routine
  // links go, with the save.
  const gone = (day: string) =>
    day >= occurrence.date && occursOn(occurrence.rule, seriesStart, day) && (own ? !series.some((item) => occursOn(item.rule, item.start, addDays(day, shift))) : day !== occurrence.date);
  // No longer repeating: the links of the following occurrences go with them (moved, then replaced: `saveRoutineLinks`).
  const shown = shownOccurrence(loaded, occurrence.date);
  const replaced = own ? undefined : { from: occurrence.date, kept: { from: shown.startDate, to: shown.endDate } };
  const settle = await confirmLostOccurrences('eventId', id, gone, confirmLoss, await lostRoutineLinks(loaded, gone, replaced));
  const created = await prisma.$transaction(async (tx) => {
    await settle(tx);
    if (!own) {
      // No longer repeating: the occurrence edited is the new event.
      const [split] = await createSeries(tx, event, fields, [{ rule: null, start: fields.startDate }], shift);
      await endSeriesBefore(event, occurrence.rule, occurrence.date, tx);
      await remapOccurrenceRows('eventId', id, movedOccurrence(occurrence.date, shift, false), { to: split.id, client: tx });
      await moveRoutineLinks(tx, loaded, occurrence.date, shift, split.id);
      return split;
    }
    // Its following occurrences edited alone, comments, times and routine links go to the new series of their
    // occurrence, moved as the occurrence was; then the old one ends before the cut.
    const created = await createSeries(tx, event, fields, series, shift);
    const targets = series.map((item, index) => ({ ...item, to: created[index].id }));
    const ownTarget = targets[series.indexOf(own)];
    await followSeries(tx, loaded, fields, { from: occurrence.date, shift, targets: [ownTarget, ...targets.filter((target) => target !== ownTarget)], span });
    await endSeriesBefore(event, occurrence.rule, occurrence.date, tx);
    return created[series.indexOf(own)];
  });
  return own ? { event: created, ...(await editedOccurrenceDays(created.id, addDays(occurrence.date, shift), newDays)) } : { event: created, linkDays: null };
}

/**
 * Series a rule makes once moved or cut; a rule on the last day of the month moved without its new rule is refused
 * with the rule proposed as its rhythm alone (`RuleChoiceRequired`: its exceptions stay in the table).
 * @param {() => MovedSeries[]} series Series computed.
 * @returns {MovedSeries[]} Series.
 */
function rhythmProposed(series: () => MovedSeries[]): MovedSeries[] {
  try {
    return series();
  } catch (error) {
    if (error instanceof RuleChoiceRequired) throw new RuleChoiceRequired(withoutExceptions(error.proposal), error.start);
    throw error;
  }
}

/** A series an event's occurrences go to once moved: its rule, its first day, and its event. */
interface SeriesTarget extends MovedSeries {
  to: string;
}

/**
 * Creates the events of new series of an event changed (a cut, or the series its weekdays changing week apart make):
 * its fields changed, each on its rule and from its first day, cancelled if the event was (`calledOff` kept), with its
 * saved timers and its lists.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {CalendarEvent} event Event before the change.
 * @param {Awaited<ReturnType<typeof parseEvent>>} fields Its fields once changed.
 * @param {readonly { rule: Recurrence | null, start: string }[]} series Series (no rule: a one-off event).
 * @param {number} shift Days the occurrences move by (the other hours by weekday turn with their rule).
 * @returns {Promise<CalendarEvent[]>} Events created, in the order of the series.
 */
async function createSeries(
  tx: Prisma.TransactionClient,
  event: CalendarEvent,
  fields: Awaited<ReturnType<typeof parseEvent>>,
  series: readonly { rule: Recurrence | null; start: string }[],
  shift: number,
): Promise<CalendarEvent[]> {
  const created: CalendarEvent[] = [];
  for (const item of series) {
    const made = await tx.calendarEvent.create({
      data: {
        ...eventData(fields),
        startDate: parseDay(item.start),
        ...hoursData(fields, item.rule, item.start, shift),
        recurrence: item.rule ? storedRhythm(item.rule) : undefined,
        // A cancelled series stays so.
        calledOff: event.calledOff,
        ...eventRelations(fields),
        // The new series keeps the saved timers of the event.
        savedCountdowns: await linkedSavedCountdowns('EVENT', event.id, tx),
      },
    });
    // And its lists: the checklists of its occurrences to come.
    await copyEventListLinks(event.id, made.id, tx);
    created.push(made);
  }
  return created;
}

/**
 * The series of an occurrence among those an event's occurrences go to: the one with an occurrence starting on a day or
 * within the days before it the occurrences last (a day shown by a routine link); the first one otherwise.
 * @param {readonly SeriesTarget[]} targets Series (the first: that of the occurrence edited).
 * @param {string} day Day, once moved.
 * @param {number} [span=0] Days an occurrence lasts after its first. Optional. Default = 0 (the day an occurrence starts).
 * @returns {SeriesTarget} Series.
 */
function targetOn(targets: readonly SeriesTarget[], day: string, span = 0): SeriesTarget {
  return seriesHolding(targets, day, span) ?? targets[0];
}

/**
 * Everything kept per occurrence of a series follows its occurrence from a day into the series it goes to, moved by as
 * many days: the occurrences edited alone (`carryExceptions`), their comments and times (`remapOccurrenceRows`), the
 * routine links with the occurrence shown on their day (`moveRoutineLinks`, by their day when none or several show
 * it); what fits none goes to the series of the occurrence edited.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {EventWithRelations} event Series before the change (its exceptions as they were).
 * @param {Awaited<ReturnType<typeof parseEvent>>} fields Its fields once changed.
 * @param {{ from: string, shift: number, targets: SeriesTarget[], span: number }} change First occurrence moved, days
 * moved, series they go to (the first: that of the occurrence edited) and days an occurrence lasts after its first.
 * @returns {Promise<void>}
 */
async function followSeries(
  tx: Prisma.TransactionClient,
  event: EventWithRelations,
  fields: Awaited<ReturnType<typeof parseEvent>>,
  change: { from: string; shift: number; targets: SeriesTarget[]; span: number },
): Promise<void> {
  const { from, shift, targets } = change;
  await carryExceptions(tx, event, fields, { from, shift, targets });
  // Those leaving the event first, then those staying on it: a row leaves a day before another takes it.
  const ordered = [...targets.filter((target) => target.to !== event.id), ...targets.filter((target) => target.to === event.id)];
  for (const target of ordered) {
    await remapOccurrenceRows(
      'eventId',
      event.id,
      (date) => {
        if (date === null || date < from) return undefined;
        const after = addDays(date, shift);
        return targetOn(targets, after) === target ? after : undefined;
      },
      { to: target.to, client: tx },
    );
  }
  // A link of an occurrence goes to the series of that occurrence, as its comments (none has it: it goes with its
  // comments); one of a day showing several occurrences goes with them when none is left (counted lost,
  // `eventRoutineLinksGone`), else by its day, as one of no occurrence.
  await moveRoutineLinks(tx, event, from, shift, (day, occurrence, shown) => {
    if (occurrence) return seriesHolding(targets, occurrence)?.to ?? null;
    if (shown.length && shown.every((other) => !seriesHolding(targets, other))) return null;
    return targetOn(targets, day, change.span).to;
  });
}

/**
 * Days an occurrence edited with its series shows on once saved: those of its series (`newDays`), or, changed alone
 * (an exception carried with the series), its own (as many as its series has, from its first: those it has more keep
 * their links); and the days from the former to the latter.
 * @param {string} eventId Event it now belongs to.
 * @param {string} date Day that identifies it now.
 * @param {OccurrenceDays} newDays Its days in the series, as given.
 * @returns {Promise<{ linkDays: OccurrenceDays, linkShift: number }>} Its days whose routine links are replaced, and the days its routine links move by.
 */
async function editedOccurrenceDays(eventId: string, date: string, newDays: OccurrenceDays): Promise<{ linkDays: OccurrenceDays; linkShift: number }> {
  const exception = await prisma.calendarEventException.findUnique({ where: { eventId_date: { eventId, date: parseDay(date) } }, select: { startDate: true, endDate: true } });
  if (!exception?.startDate || !exception.endDate) return { linkDays: newDays, linkShift: 0 };
  const from = formatDay(exception.startDate);
  const to = formatDay(exception.endDate);
  // The links given are those of its days in the series, moved onto its own: longer than its series, the links of its
  // days past those are not given, and stay.
  const given = addDays(from, daysBetween(newDays.from, newDays.to));
  return { linkDays: { from, to: given < to ? given : to }, linkShift: daysBetween(newDays.from, from) };
}

/** Fields of an occurrence edited alone that a change of its series gives it too, when the series' value changes. */
const EXCEPTION_FIELDS = ['label', 'description', 'location', 'locationLat', 'locationLon', 'links', 'allDay', 'travelBefore', 'travelAfter'] as const;

/**
 * The occurrences of a series edited alone (its exceptions) follow a change of the series: moved to the new series of
 * a cut and / or shifted by as many days as the series, each into the series that has it once moved, a deleted one
 * staying deleted, a called off one called off, its postponements still pointing at it; the fields the change gives the
 * series another value take that value, the others stay theirs; its start and end hours, those its series has on its
 * day (`eventHoursOn`: the line of its weekday, if any), compared before and after. One that no series has once moved
 * goes (its comments and times went with it).
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {CalendarEvent} event Series before the change.
 * @param {Awaited<ReturnType<typeof parseEvent>>} fields Its fields once changed.
 * @param {{ from: string, shift: number, targets: SeriesTarget[] }} change From which occurrence, days moved, series
 * they go to (the first: that of the occurrence edited).
 * @returns {Promise<void>}
 */
async function carryExceptions(
  tx: Prisma.TransactionClient,
  event: CalendarEvent,
  fields: Awaited<ReturnType<typeof parseEvent>>,
  change: { from: string; shift: number; targets: SeriesTarget[] },
): Promise<void> {
  const since = { gte: parseDay(change.from) };
  // A period reaching it from before: its part from then on goes with the change.
  const reaching = await tx.calendarEventException.findMany({ where: { eventId: event.id, date: { lt: parseDay(change.from) }, to: { gte: parseDay(change.from) } } });
  await periodsEndedBefore(tx, event.id, change.from);
  for (const row of reaching) {
    const { id: _id, ...rest } = row;
    const { after } = periodCutAt(row, change.from);
    await tx.calendarEventException.create({ data: { ...rest, links: rest.links ?? Prisma.DbNull, date: parseDay(after.date), to: parseOptionalDay(after.to ?? null) } });
  }
  const exceptions = await tx.calendarEventException.findMany({ where: { eventId: event.id, date: since }, orderBy: { date: change.shift > 0 ? 'desc' : 'asc' } });
  // The days of each series, once (one deleted alone stays deleted there).
  const last = exceptions.reduce((latest, row) => (formatDay(row.to ?? row.date) > latest ? formatDay(row.to ?? row.date) : latest), change.from);
  const days = new Map(change.targets.map((item) => [item, ruleDays(item.rule, item.start, addDays(last, change.shift))]));
  const comparable = (field: (typeof EXCEPTION_FIELDS)[number], value: unknown) => JSON.stringify(field === 'links' ? readLinks(value as Prisma.JsonValue) : (value ?? null));
  const changed = Object.fromEntries(EXCEPTION_FIELDS.filter((field) => comparable(field, event[field]) !== comparable(field, fields[field])).map((field) => [field, field === 'links' ? toJson(fields.links) : fields[field]]));
  // Its length that day changed (the series', or the line of its weekday: a night): theirs too.
  const oldSpan = daysBetween(formatDay(event.startDate), formatDay(event.endDate));
  for (const exception of exceptions) {
    const date = addDays(formatDay(exception.date), change.shift);
    const to = exception.to && addDays(formatDay(exception.to), change.shift);
    // A period: the series that has one of its days.
    const target = change.targets.find((item) => exceptionDays({ date, to, kind: 'NONE' }).some((day) => days.get(item)!(day)));
    if (!target) {
      await tx.calendarEventException.delete({ where: { id: exception.id } });
      continue;
    }
    // Its hours in its series that day, before and after: those changed are given to it.
    const before = eventHoursOn(storedHours(event), formatDay(exception.date));
    const kept = keptHours(fields, target.rule, change.shift);
    const after = eventHoursOn({ allDay: fields.allDay, ...kept }, date);
    const span = after.endDays ?? kept.endDays;
    const spanChanged = span !== (before.endDays ?? oldSpan);
    const hours = { ...(before.startTime !== after.startTime && { startTime: after.startTime }), ...(before.endTime !== after.endTime && { endTime: after.endTime }) };
    const startDate = exception.startDate ? addDays(formatDay(exception.startDate), change.shift) : null;
    const endDate = spanChanged && startDate ? addDays(startDate, span) : exception.endDate ? addDays(formatDay(exception.endDate), change.shift) : null;
    await tx.calendarEventException.update({
      where: { id: exception.id },
      data: { eventId: target.to, date: parseDay(date), to: to && parseDay(to), startDate: startDate && parseDay(startDate), endDate: endDate && parseDay(endDate), ...changed, ...hours },
    });
  }
  // Its postponements still come from it.
  const postponed = await tx.calendarEvent.findMany({ where: { postponedFromId: event.id, postponedFromDate: since }, select: { id: true, postponedFromDate: true } });
  for (const item of postponed) {
    const from = formatOptionalDay(item.postponedFromDate);
    const date = from && addDays(from, change.shift);
    await tx.calendarEvent.update({ where: { id: item.id }, data: { postponedFromId: date ? targetOn(change.targets, date).to : change.targets[0].to, postponedFromDate: parseOptionalDay(date) } });
  }
}

/**
 * Whether a day is an occurrence of a rule (its excluded dates left out).
 * @param {Recurrence} rule Rule.
 * @param {string} start First day of the series.
 * @param {string} day Day.
 * @returns {boolean} An occurrence.
 */
function occursOn(rule: Recurrence, start: string, day: string): boolean {
  return occurrenceDates(rule, start, day, day).includes(day);
}

/**
 * Day of the occurrences of a series from a date once moved (a series moved, or split from that date): as many days
 * later or earlier; for a series that no longer repeats, its first occurrence becomes the single one (null) and the
 * others are left.
 * @param {string} from First occurrence moved.
 * @param {number} shift Days moved.
 * @param {boolean} recurring The series still repeats.
 * @returns {(date: string | null) => string | null | undefined} New day of an occurrence (undefined: left).
 */
function movedOccurrence(from: string, shift: number, recurring: boolean): (date: string | null) => string | null | undefined {
  return (date) => {
    if (date === null || date < from) return undefined;
    if (recurring) return addDays(date, shift);
    return date === from ? null : undefined;
  };
}

/**
 * Occurrences an event deletion takes: the whole event (a one-off event, every occurrence, or from the first one), one
 * occurrence, or it and the following ones.
 * @param {string} id Event id.
 * @param {EventScope} scope Scope.
 * @param {string | null} [occurrenceDate] Occurrence. Optional for a one-off event.
 * @returns {Promise<GoneOccurrences>} Occurrences deleted.
 */
export async function goneOccurrences(id: string, scope: EventScope, occurrenceDate?: string | null): Promise<GoneOccurrences> {
  const event = await findEvent(id);
  const occurrence = occurrenceOf(event, occurrenceDate);
  // From its first occurrence shown (an earlier one deleted alone does not count): the whole event.
  const first = scope === 'FOLLOWING' && occurrence ? ((await firstShownOccurrence(event)) ?? formatDay(event.startDate)) : null;
  if (!occurrence || scope === 'ALL' || (first !== null && occurrence.date <= first)) return { eventId: id };
  return scope === 'THIS' ? { eventId: id, on: occurrence.date } : { eventId: id, from: occurrence.date };
}

/**
 * Deletes an event, or for a recurring one: one occurrence, it and the following ones, or the whole series. The times
 * left with nothing attached are deleted first (billed ones kept), the times on the
 * occurrences deleted leave them, and their comments, checklists and the routine links of their days are deleted. All
 * or nothing: a day of a period standing apart from it first is undone with the rest.
 * @param {string} id Event id.
 * @param {EventScope} scope Scope.
 * @param {string | null} [occurrenceDate] Occurrence. Optional for a one-off event.
 * @returns {Promise<void>}
 */
export function deleteCalendarEvent(id: string, scope: EventScope, occurrenceDate?: string | null): Promise<void> {
  return inTransaction(() => deletedCalendarEvent(id, scope, occurrenceDate));
}

/**
 * Deletes an event or some of its occurrences (`deleteCalendarEvent`), in its transaction.
 * @param {string} id Event id.
 * @param {EventScope} scope Scope.
 * @param {string | null} [occurrenceDate] Occurrence. Optional for a one-off event.
 * @returns {Promise<void>}
 */
async function deletedCalendarEvent(id: string, scope: EventScope, occurrenceDate?: string | null): Promise<void> {
  const event = await findEvent(id);
  const occurrence = occurrenceOf(event, occurrenceDate);
  const gone = await goneOccurrences(id, scope, occurrenceDate);
  await placeLegacyEventComments([id]);
  // The routine links of the occurrences deleted, by their identity (a whole event: in cascade).
  const loaded = gone.on || gone.from ? await findEventWithRelations(id) : null;
  const goneLinks = loaded ? await goneRoutineLinks(loaded, gone.on ? { on: gone.on } : { from: gone.from! }) : null;
  if (loaded && gone.on && occurrence) await withDayApartRow(loaded, occurrence.date);
  // Together: their times, comments and routine links go only with the occurrences.
  await prisma.$transaction(async (tx) => {
    await releaseSubjectTime({ events: [gone] }, tx);
    // The comments and checklists of the occurrences deleted go with them (a whole event: in cascade).
    if (gone.on || gone.from) await deleteGoneOccurrenceRows({ events: [{ id, on: gone.on, from: gone.from }] }, tx);
    if (goneLinks) await tx.calendarEventRoutine.deleteMany({ where: goneLinks });
    if (!occurrence || (!gone.on && !gone.from)) {
      await tx.calendarEvent.delete({ where: { id } });
      return;
    }
    if (gone.on) {
      // A day of a period stands apart from it first (`withDayApartRow`).
      await markDeleted(tx, id, occurrence.date);
      return;
    }
    await endSeriesBefore(event, occurrence.rule, occurrence.date, tx);
  });
}

/**
 * A row of a period as one of its days reads it: its kind, reason and hours (« modifiée »), the other fields those of
 * its series (a period never has a label, place, links, days nor travel of its own).
 * @param {CalendarEvent} event Event.
 * @param {CalendarEventException} row Row of a period.
 * @returns {CalendarEventException} Row of a day.
 */
const periodDay = (event: CalendarEvent, row: CalendarEventException, date: string): CalendarEventException => ({
  ...row,
  label: null,
  description: event.description,
  location: event.location,
  locationLat: event.locationLat,
  locationLon: event.locationLon,
  links: null,
  startDate: null,
  endDate: null,
  travelBefore: null,
  travelAfter: null,
  // Its own hours (« modifiée »), else those of its series.
  ...(row.allDay === null && { allDay: event.allDay, ...seriesTimesOn(event, date) }),
});

/**
 * Occurrence of an event on a date, with its own changes: the same in the app and in its exports (ICS).
 * @param {EventWithRelations} event Event.
 * @param {string | null} date Occurrence date (null for a one-off event).
 * @param {CalendarEventException | undefined} given Own changes (`exceptionRowOn`: that of its day, or of a period covering it).
 * @returns {EventOccurrence} Occurrence.
 */
export function toOccurrence(event: EventWithRelations, date: string | null, given: CalendarEventException | undefined): EventOccurrence {
  // A period changes its kind and hours only: the rest is its series'.
  const change = given?.to && date ? periodDay(event, given, date) : given;
  const seriesStart = formatDay(event.startDate);
  const span = daysBetween(seriesStart, formatDay(event.endDate));
  const allDay = change?.allDay ?? event.allDay;
  const startDate = change?.startDate ? formatDay(change.startDate) : (date ?? seriesStart);
  // Its length: that of the rule (weeks, months, up to a week or a month of the year), else that of the event.
  const duration = date ? storedRecurrence(event.recurrence)?.duration : null;
  const hours = storedHours(event);
  // Its series' hours that day: those of the line of its weekday, if any (a night ends the next day).
  const own = date ? eventHoursOn(hours, date) : { ...hours, endDays: null };
  // Its days those of its series that day (no hours of its own): the length of the line of its weekday; a period with
  // hours of its own, a night the next day.
  const seriesSpan = (date ? own.endDays : null) ?? span;
  const daySpan = !given ? seriesSpan : given.to ? (given.allDay === null ? seriesSpan : given.allDay ? span : ownHoursSpan(given, seriesSpan)) : span;
  const endDate = change?.endDate ? formatDay(change.endDate) : duration && duration.unit !== 'DAYS' ? spanEnd(duration, startDate) : addDays(startDate, daySpan);
  const startTime = allDay ? null : change ? change.startTime : own.startTime;
  const endTime = allDay ? null : change ? change.endTime : own.endTime;
  const instant = (day: string, time: string | null) => (time ? zonedInstant(day, time, PARIS) : parseDay(day));
  return {
    key: date ? occurrenceKey(event.id, date) : event.id,
    eventId: event.id,
    occurrenceDate: date,
    modified: change !== undefined,
    label: change?.label ?? event.label,
    description: change ? change.description : event.description,
    location: change ? change.location : event.location,
    locationLat: change ? change.locationLat : event.locationLat,
    locationLon: change ? change.locationLon : event.locationLon,
    links: readLinks(change?.links ?? event.links),
    allDay,
    startDate,
    startTime,
    endDate,
    endTime,
    start: instant(startDate, startTime),
    end: allDay ? parseDay(addDays(endDate, 1)) : instant(endDate, endTime),
    recurrence: eventRhythm(event),
    seriesStartDate: seriesStart,
    seriesHours: { startTime: hours.startTime, endTime: hours.endTime, weekdayHours: hours.weekdayHours },
    reminders: readReminders(event.reminders),
    travelBefore: change?.travelBefore ?? event.travelBefore,
    travelAfter: change?.travelAfter ?? event.travelAfter,
    projectId: event.projectId,
    calendarId: event.calendarId,
    archived: event.archivedAt !== null,
    busy: event.busy,
    ...eventRelationIds(event),
    savedCountdownIds: linkedIds(event.savedCountdowns, 'savedCountdownId'),
    routineLinks: linksWithin(event.routineLinks, startDate, endDate),
    calledOff: event.calledOff || (change?.calledOff ?? false),
    reason: change?.reason ?? null,
    postponedFrom: event.postponedFromId ? { eventId: event.postponedFromId, date: formatOptionalDay(event.postponedFromDate), label: event.postponedFrom?.label ?? '' } : null,
    postponedTo: event.postponements
      .filter((postponement) => formatOptionalDay(postponement.postponedFromDate) === date)
      .map((postponement) => ({ eventId: postponement.id, label: postponement.label, startDate: formatDay(postponement.startDate), startTime: postponement.startTime })),
    // A time on several events (occurrences) is shared equally between them, as between its tasks.
    trackedSeconds: Math.round(
      sumOf(
        event.timeEntryLinks.filter((link) => formatOptionalDay(link.occurrenceDate) === date),
        ({ timeEntry: entry }) =>
          entrySeconds({
            startedAt: entry.startedAt.toISOString(),
            endedAt: entry.endedAt?.toISOString() ?? null,
            pausedAt: entry.pausedAt?.toISOString() ?? null,
            pausedSeconds: entry.pausedSeconds,
            duration: entry.duration,
          }) / Math.max(1, entry._count.events),
      ),
    ),
    series: change ? seriesFieldsOf(toOccurrence(event, date, undefined)) : null,
    lastShownDate: date ? shownBoundsOf(event).last : null,
    firstShownDate: date ? shownBoundsOf(event).first : null,
  };
}

/** First and last days shown of the series of an event once computed (every occurrence of it read gives them). */
const shownBoundsOfEvent = new WeakMap<object, ShownBounds>();

/** First and last occurrences of a series still shown, the days of its rule (null: a one-off event; last null: no end). */
interface ShownBounds {
  first: string | null;
  last: string | null;
}

/**
 * First and last occurrences of a series still shown, the days of its rule (`firstShownOccurrence`,
 * `lastShownOccurrence`: those deleted alone left out); the last one null without an end. « Celle-ci et les
 * suivantes » is not offered from either.
 * @param {EventWithRelations} event Event.
 * @returns {ShownBounds} Days.
 */
function shownBoundsOf(event: EventWithRelations): ShownBounds {
  const known = shownBoundsOfEvent.get(event);
  if (known) return known;
  const rule = eventRule(event);
  const start = formatDay(event.startDate);
  // Read with its exceptions: those deleted alone left out.
  const bounds = rule ? { first: firstShownDay(rule, start) ?? start, last: lastShownOccurrence(rule, start) ?? start } : { first: null, last: null };
  shownBoundsOfEvent.set(event, bounds);
  return bounds;
}

/** Fields of an occurrence whose change makes it « modified » apart from its days and hours. */
const CHANGED_FIELDS = ['label', 'description', 'location', 'travelBefore', 'travelAfter'] as const;

/**
 * Occurrences of a recurring event deleted, cancelled or changed alone, sorted by day: those on a day of its rule
 * (one its rule no longer has is left, as in its exports).
 * @param {EventWithRelations} event Event.
 * @returns {EventException[]} Exceptions.
 */
function eventExceptions(event: EventWithRelations): EventException[] {
  const rule = eventRule(event);
  const start = formatDay(event.startDate);
  // A day of it: an occurrence, or one deleted alone (`ruleDays`, once for all).
  const last = event.exceptions.reduce((latest, row) => (formatDay(row.to ?? row.date) > latest ? formatDay(row.to ?? row.date) : latest), start);
  const isDay = rule && ruleDays(rule, start, last);
  // A period while it covers a day of the rule.
  const holds = (from: string, to: string | null) => exceptionDays({ date: from, to, kind: 'NONE' }).some((day) => isDay!(day));
  return rule && isDay
    ? event.exceptions
        .map((change) => ({ change, date: formatDay(change.date), to: formatOptionalDay(change.to) }))
        .filter(({ date, to }) => holds(date, to))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ change, date, to }): EventException => {
          const own = toOccurrence(event, date, change);
          const series = toOccurrence(event, date, undefined);
          const postponement = own.postponedTo[0];
          return {
            date,
            to,
            reason: change.reason,
            cancelled: change.cancelled,
            calledOff: change.calledOff,
            postponedTo: postponement ? postponement.startDate : null,
            label: own.label,
            allDay: own.allDay,
            startDate: own.startDate,
            startTime: own.startTime,
            endDate: own.endDate,
            endTime: own.endTime,
            otherHours: own.allDay !== series.allDay || own.startTime !== series.startTime || own.endTime !== series.endTime || daysBetween(own.startDate, own.endDate) !== daysBetween(series.startDate, series.endDate),
            changed: CHANGED_FIELDS.some((field) => own[field] !== series[field]) || JSON.stringify(own.links) !== JSON.stringify(series.links),
          };
        })
    : [];
}

/**
 * Occurrences of an event deleted, cancelled or changed alone, sorted by day (`eventExceptions`); none for a one-off
 * event.
 * @param {string} id Event.
 * @returns {Promise<EventException[]>} Exceptions.
 */
export async function calendarEventExceptions(id: string): Promise<EventException[]> {
  return eventExceptions(await findEventWithRelations(id));
}

/**
 * Refuses to give back an occurrence that was postponed: its postponement stays an event of its own, both would take
 * place (`postponedRestoreRefusal`, BAD_USER_INPUT).
 * @param {EventWithRelations} event Event.
 * @param {string | null} date Day of the rule of the occurrence (null: a one-off event).
 * @returns {void}
 */
function assertNotPostponed(event: EventWithRelations, date: string | null): void {
  const postponement = event.postponements.find((item) => formatOptionalDay(item.postponedFromDate) === date);
  if (postponement) throw clientError('BAD_USER_INPUT', postponedRestoreRefusal(formatDay(postponement.startDate)));
}

/** An occurrence of a series changed alone from the list of its exceptions: its label, days and hours. */
export interface EventExceptionChange {
  /** Day of its rule. */
  date: string;
  /** « Motif »; none: unchanged. Optional. */
  reason?: string | null;
  label: string;
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
}

/**
 * Exceptions of a series changed with a save of it: those restored (days of their rule), those changed, and the
 * occurrences deleted (days of their rule).
 */
export interface EventExceptionsChange {
  restored: readonly string[];
  changed: readonly EventExceptionChange[];
  /** Exceptions written from the list (a day or a period). */
  written: readonly EventExceptionWritten[];
}

/**
 * An exception written from the list of the exceptions of a series: a day or a period (`to`), « supprimée »,
 * « annulée » or « modifiée » (other hours: the whole day, or its start and end, Paris time), with its reason.
 */
export interface EventExceptionWritten {
  date: string;
  to?: string | null;
  kind: RuleExceptionKind;
  reason?: string | null;
  allDay?: boolean | null;
  startTime?: string | null;
  endTime?: string | null;
}

/**
 * Changes an occurrence of a series alone (« Cette occurrence », the `THIS` write) from the list of its exceptions:
 * its label, days and hours; its other fields as it has them; its routine links moved with it, as from its panel.
 * @param {string} id Event.
 * @param {EventExceptionChange} change Change.
 * @returns {Promise<void>}
 */
async function changeEventException(id: string, change: EventExceptionChange): Promise<void> {
  const loaded = await findEventWithRelations(id);
  if (!occurrenceOf(loaded, change.date)) throw notFound('Exception');
  // Deleted alone (nothing that day) or postponed: not changed from here.
  if (exceptionRowOn(loaded.exceptions, change.date)?.cancelled) throw notFound('Exception');
  assertNotPostponed(loaded, change.date);
  const shown = shownOccurrence(loaded, change.date);
  const shift = daysBetween(shown.startDate, change.startDate);
  const { label, allDay, startDate, endDate } = change;
  await updateCalendarEvent(
    id,
    {
      ...seriesInput(loaded, change.date),
      ...seriesFieldsOf(shown),
      label,
      allDay,
      startDate,
      endDate,
      startTime: allDay ? null : change.startTime,
      endTime: allDay ? null : change.endTime,
      // Moved with it, those of its new days only (as from its panel).
      routineLinks: shiftedRoutineLinks(shown.routineLinks, shift, startDate, endDate),
    },
    'THIS',
    change.date,
  );
  if (change.reason !== undefined) await prisma.calendarEventException.updateMany({ where: { eventId: id, date: parseDay(change.date), to: null }, data: { reason: parseInput(shortTextSchema.nullable(), change.reason) || null } });
}

/**
 * Removes an exception of a recurring event (an occurrence deleted, cancelled or changed alone): the occurrence goes
 * back to its series, on its day and hours there, with the fields of its series. Its comments, times and checklist
 * stay (they are on the day that identifies it); its routine links follow it back (each moved by as many days as it
 * is, to the occurrence of its routine shown on the new day, `shiftedRoutineLink`, `resolveRoutineLinks`); those that
 * then fall on no day of it, or find no occurrence of their routine, go. Given back, a deleted or cancelled one takes
 * a place of its number of times: its last one leaves the series with its comments, times, checklist and routine links
 * (`leavingOccurrences`). What goes is given back, confirmed with the other losses of the save (`updateCalendarEvent`),
 * in its transaction.
 * @param {string} id Event.
 * @param {string} occurrenceDate Day of the rule of the occurrence.
 * @returns {Promise<OccurrenceLoss>} What it takes.
 */
async function restoreEventException(id: string, occurrenceDate: string): Promise<OccurrenceLoss> {
  const found = await findEventWithRelations(id);
  await assertEventWritable(found);
  // A period is restored whole from its first day (a day of its rule or not); another day of it stands apart from it first.
  const period = exceptionRowOn(found.exceptions, occurrenceDate);
  if (period?.to && formatDay(period.date) === occurrenceDate) return restoredPeriod(found, period);
  const loaded = period?.to ? await withDayApartRow(found, occurrenceDate) : found;
  const occurrence = occurrenceOf(loaded, occurrenceDate);
  const change = occurrence && loaded.exceptions.find((item) => formatDay(item.date) === occurrence.date);
  if (!occurrence || !change) throw notFound('Exception');
  assertNotPostponed(loaded, occurrence.date);
  // Its days as shown now and once back in its series: its routine links move by as many days.
  const back = toOccurrence(loaded, occurrence.date, undefined);
  const { held, occurrences } = await shownRoutineLinks(loaded);
  const own = change.cancelled ? [] : held.filter((link) => linkedEventOccurrence(occurrences, link.day) === occurrence.date);
  const shift = change.cancelled ? 0 : daysBetween(shownOccurrence(loaded, occurrence.date).startDate, back.startDate);
  const moved = own.map((link) => shiftedRoutineLink({ routineId: link.routineId, date: formatDay(link.date) }, link.day, shift));
  const within = moved.filter((link) => link.shownDate >= back.startDate && link.shownDate <= back.endDate);
  const resolved = shift === 0 ? within.map(({ routineId, date }) => ({ routineId, date })) : await resolveRoutineLinks(within);
  // Each once by `routineId|date`: two going to the same occurrence of a routine make one, the other is lost.
  const links = [...new Map(resolved.map((link) => [occurrenceKey(link.routineId, link.date), link])).values()];
  const leaving = await leavingOccurrences(loaded, withoutException(occurrence.rule, occurrence.date, formatOptionalDay(change.to)));
  await prisma.$transaction(async (tx) => {
    await leaving.settle(tx);
    await tx.calendarEventException.delete({ where: { id: change.id } });
    if (!own.length) return;
    await tx.calendarEventRoutine.deleteMany({ where: { id: { in: own.map((link) => link.id) } } });
    await tx.calendarEventRoutine.createMany({ data: links.map((link) => ({ eventId: id, routineId: link.routineId, date: parseDay(link.date) })), skipDuplicates: true });
  });
  return { ...leaving.loss, links: leaving.loss.links + own.length - links.length };
}

/**
 * Removes a period of the exceptions of a series (« Rétablir » from the list): its occurrences go back to their series;
 * given back, deleted or cancelled ones take places of its number of times (`leavingOccurrences`, to confirm with the
 * save). A period changes neither days nor routine links: nothing else follows.
 * @param {EventWithRelations} event Event (its rows loaded).
 * @param {CalendarEventException} period Row of the period.
 * @returns {Promise<OccurrenceLoss>} What it takes.
 */
async function restoredPeriod(event: EventWithRelations, period: CalendarEventException): Promise<OccurrenceLoss> {
  const rule = eventRule(event);
  if (!rule) throw notFound('Exception');
  const leaving = await leavingOccurrences(event, withoutException(rule, formatDay(period.date), formatOptionalDay(period.to)));
  await prisma.$transaction(async (tx) => {
    await leaving.settle(tx);
    await tx.calendarEventException.delete({ where: { id: period.id } });
  });
  return leaving.loss;
}

/**
 * Fields an occurrence changed on its own may have apart from its series, of an occurrence.
 * @param {EventOccurrence} occurrence Occurrence.
 * @returns {EventSeriesFields} Fields.
 */
function seriesFieldsOf(occurrence: EventOccurrence): EventSeriesFields {
  return Object.fromEntries(OWN_FIELDS.map((field) => [field, occurrence[field]])) as EventSeriesFields;
}

/**
 * Occurrence of a recurring event on a date, as shown: with its own changes.
 * @param {EventWithRelations} event Event.
 * @param {string} date Occurrence date.
 * @returns {EventOccurrence} Occurrence.
 */
function shownOccurrence(event: EventWithRelations, date: string): EventOccurrence {
  return toOccurrence(event, date, exceptionRowOn(event.exceptions, date));
}

/**
 * Occurrences of an event overlapping a period (dates included), as shown: with their own changes, those deleted alone
 * left out; archived, those started before the day it was archived only.
 * @param {EventWithRelations} event Event.
 * @param {string} from First date.
 * @param {string} to Last date.
 * @returns {EventOccurrence[]} Occurrences.
 */
function seriesOccurrences(event: EventWithRelations, from: string, to: string): EventOccurrence[] {
  const result: EventOccurrence[] = [];
  const rule = eventRule(event);
  // Archived: its occurrences started before the day it was archived stay (archived), none starting on or after it.
  const archived = archivedOn(event);
  const span = daysBetween(formatDay(event.startDate), formatDay(event.endDate));
  // Moved occurrences may come from a little outside the period.
  const longest = Math.max(span, rule?.duration ? maxSpanDays(rule.duration) : 0);
  const near: (string | null)[] = rule ? occurrenceDates(rule, formatDay(event.startDate), addDays(from, -longest - 62), addDays(to, 62)) : [null];
  const nearDays = new Set(near);
  // Each day's exception row found by its day (the rows read once).
  const rowOn = exceptionRowsByDay(event.exceptions);
  // Occurrences moved alone into the period from further away (one of the rule's days).
  const far = rule
    ? event.exceptions
        .filter((change) => !change.cancelled && change.startDate && formatDay(change.startDate) <= to && formatDay(change.endDate ?? change.startDate) >= from)
        .map((change) => formatDay(change.date))
        .filter((date) => !nearDays.has(date) && occursOn(rule, formatDay(event.startDate), date))
    : [];
  const dates = [...near, ...far];
  for (const date of dates) {
    const change = date ? rowOn(date) : undefined;
    if (change?.cancelled) continue;
    const occurrence = toOccurrence(event, date, change);
    if (archived && occurrence.startDate >= archived) continue;
    if (occurrence.endDate >= from && occurrence.startDate <= to) result.push(occurrence);
  }
  return result;
}

/**
 * Occurrences of the events overlapping a period (dates included).
 * @param {string} from First date.
 * @param {string} to Last date.
 * @param {string[]} [calendarIds] Only the events of these calendars. Optional.
 * @param {boolean} [activeOnly] Without the archived events nor those of archived calendars. Optional. Default = all.
 * @returns {Promise<EventOccurrence[]>} Occurrences, by start.
 */
export async function eventOccurrences(from: string, to: string, calendarIds?: string[], activeOnly = false): Promise<EventOccurrence[]> {
  const events = await prisma.calendarEvent.findMany({
    // Recurring events may occur in the period whatever their first date (a one-off one: no rule, or a JSON null left by
    // a former change).
    where: {
      OR: [
        { startDate: { lte: parseDay(addDays(to, 62)) }, OR: [{ AND: [{ recurrence: { not: Prisma.DbNull } }, { recurrence: { not: Prisma.JsonNull } }] }, { endDate: { gte: parseDay(addDays(from, -62)) } }] },
        // An occurrence moved alone into the period from further away.
        { exceptions: { some: { cancelled: false, startDate: { lte: parseDay(to) }, endDate: { gte: parseDay(from) } } } },
      ],
      ...(calendarIds ? { calendarId: { in: calendarIds } } : {}),
      ...(activeOnly ? { archivedAt: null, calendar: { archivedAt: null } } : {}),
    },
    include: occurrenceInclude,
  });
  await primeLinkDays(events);
  const result = events.flatMap((event) => seriesOccurrences(event, from, to));
  return result.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/**
 * Occurrences, in a period, of the calendars of other workspaces this one shows (read in their workspaces), archived
 * events and calendars left out.
 * @param {string} from First date.
 * @param {string} to Last date.
 * @returns {Promise<EventOccurrence[]>} Occurrences, by start.
 */
export async function subscribedOccurrences(from: string, to: string): Promise<EventOccurrence[]> {
  const byWorkspace = new Map<string, { workspace: { id: string; kind: 'PRO' | 'PERSO' }; calendarIds: string[] }>();
  for (const subscription of await listSubscriptions()) {
    const entry = byWorkspace.get(subscription.workspace.id) ?? { workspace: subscription.workspace, calendarIds: [] };
    entry.calendarIds.push(subscription.calendarId);
    byWorkspace.set(subscription.workspace.id, entry);
  }
  const lists = await Promise.all([...byWorkspace.values()].map(({ workspace, calendarIds }) => runInWorkspace(workspace, () => eventOccurrences(from, to, calendarIds, true))));
  return lists.flat().sort((a, b) => a.start.getTime() - b.start.getTime());
}

/**
 * Fields of a series (or one-off event) moved to start on a date, as an input of a change.
 * @param {EventWithRelations} event Event.
 * @param {string} date New first date.
 * @returns {CalendarEventInput} Input.
 */
function seriesInput(event: EventWithRelations, date: string): CalendarEventInput {
  const span = daysBetween(formatDay(event.startDate), formatDay(event.endDate));
  return {
    label: event.label,
    description: event.description,
    location: event.location,
    locationLat: event.locationLat,
    locationLon: event.locationLon,
    links: readLinks(event.links),
    allDay: event.allDay,
    startDate: date,
    startTime: event.startTime,
    endDate: addDays(date, span),
    endTime: event.endTime,
    weekdayHours: readWeekdayHours(event.weekdayHours),
    recurrence: eventRhythm(event),
    reminders: readReminders(event.reminders),
    travelBefore: event.travelBefore,
    travelAfter: event.travelAfter,
    projectId: event.projectId,
    calendarId: event.calendarId,
    busy: event.busy,
    ...eventRelationIds(event),
    routineLinks: linksWithin(event.routineLinks, date, addDays(date, span)),
  };
}

/**
 * Loads an event with what its occurrences need, or throws NOT_FOUND.
 * @param {string} id Event id.
 * @returns {Promise<EventWithRelations>} Event.
 */
async function findEventWithRelations(id: string): Promise<EventWithRelations> {
  const event = await orNotFound(prisma.calendarEvent.findUnique({ where: { id }, include: occurrenceInclude }), 'Évènement');
  await primeLinkDays([event]);
  return event;
}

/**
 * Cancels an event, keeping it in the calendar struck through, or restores it. For a recurring event: one
 * occurrence, it and the following ones (the series is split), or the whole series. One occurrence given back takes
 * a place of its number of times: its last one leaves the series, with what it holds once confirmed
 * (`leavingOccurrences`; unconfirmed: CONFIRMATION_REQUIRED, nothing changed).
 * @param {string} id Event id.
 * @param {EventScope} scope Scope.
 * @param {string | null | undefined} occurrenceDate Occurrence. Optional for a one-off event.
 * @param {boolean} calledOff Cancelled (true) or restored (false).
 * @param {boolean} [confirmLoss] Loss confirmed (true), to confirm (false). Optional. Default = no question (internal change).
 * @returns {Promise<void>}
 */
export function setEventCalledOff(id: string, scope: EventScope, occurrenceDate: string | null | undefined, calledOff: boolean, confirmLoss?: boolean): Promise<void> {
  // All or nothing: a day of a period standing apart from it first is undone with the rest (a loss unconfirmed).
  return inTransaction(() => calledOffEvent(id, scope, occurrenceDate, calledOff, confirmLoss));
}

/**
 * Cancels or restores an event or some of its occurrences (`setEventCalledOff`), in its transaction.
 * @param {string} id Event id.
 * @param {EventScope} scope Scope.
 * @param {string | null | undefined} occurrenceDate Occurrence. Optional for a one-off event.
 * @param {boolean} calledOff Cancelled (true) or restored (false).
 * @param {boolean} [confirmLoss] Loss confirmed (true), to confirm (false). Optional.
 * @returns {Promise<void>}
 */
async function calledOffEvent(id: string, scope: EventScope, occurrenceDate: string | null | undefined, calledOff: boolean, confirmLoss?: boolean): Promise<void> {
  const event = await findEventWithRelations(id);
  await assertEventWritable(event);
  const occurrence = occurrenceOf(event, occurrenceDate);
  // A one-off event postponed is not given back either.
  if (!occurrence && !calledOff) assertNotPostponed(event, null);
  if (!occurrence || scope === 'ALL') {
    // The series only: its occurrences called off one by one (or postponed) stay so when it is restored.
    await prisma.calendarEvent.update({ where: { id }, data: { calledOff } });
    return;
  }
  if (scope === 'THIS') {
    if (!calledOff) assertNotPostponed(event, occurrence.date);
    // A day of a period stands apart from it first: its own exception changes.
    const apart = await withDayApartRow(event, occurrence.date);
    const existing = apart.exceptions.find((change) => formatDay(change.date) === occurrence.date && !change.to);
    // A restored occurrence of a cancelled series stays cancelled with it: only its own flag changes.
    if (existing) {
      // Given back (taking place again): the last one of a count may leave the series.
      const leaving = existing.calledOff && !calledOff && !existing.cancelled ? await leavingOccurrences(event, withException(occurrence.rule, { date: occurrence.date, kind: 'MOVED' })) : null;
      if (leaving) assertLossConfirmed([leaving.loss], confirmLoss);
      await prisma.$transaction(async (tx) => {
        await leaving?.settle(tx);
        await tx.calendarEventException.update({ where: { id: existing.id }, data: { calledOff } });
      });
      return;
    }
    // The exception keeps the fields of the occurrence (an exception overrides them all).
    const current = toOccurrence(event, occurrence.date, undefined);
    await prisma.calendarEventException.create({
      data: {
        eventId: id,
        date: parseDay(occurrence.date),
        calledOff,
        label: current.label,
        description: current.description,
        location: current.location,
        locationLat: current.locationLat,
        locationLon: current.locationLon,
        links: toJson(current.links),
        allDay: current.allDay,
        startDate: parseDay(current.startDate),
        startTime: current.startTime,
        endDate: parseDay(current.endDate),
        endTime: current.endTime,
        travelBefore: current.travelBefore,
        travelAfter: current.travelAfter,
      },
    });
    return;
  }
  // FOLLOWING: the series is split at the occurrence, the new one carries the state. Nothing else changes: the routine
  // links follow their occurrences into it as they are (none given anew: an occurrence moved alone keeps its own).
  const { event: split } = await updateEventFields(id, seriesInput(event, occurrence.date), 'FOLLOWING', occurrence.date);
  await prisma.calendarEvent.update({ where: { id: split.id }, data: { calledOff } });
}

/**
 * Postpones an event (one occurrence of a recurring one): it is cancelled and kept struck through, and a new
 * one-off event, linked to it, takes the new date, with the comments, times and checklist of the occurrence, and the
 * saved timers and lists of the event.
 * @param {string} id Event id.
 * @param {string | null | undefined} occurrenceDate Occurrence. Optional for a one-off event.
 * @param {CalendarEventInput} input New event (its dates, label…).
 * @returns {Promise<CalendarEvent>} New event.
 */
export async function postponeCalendarEvent(id: string, occurrenceDate: string | null | undefined, input: CalendarEventInput): Promise<CalendarEvent> {
  const event = await findEvent(id);
  await assertEventWritable(event);
  await placeLegacyEventComments([id]);
  const occurrence = occurrenceOf(event, occurrenceDate);
  // A one-off event: its hours as given, no « Horaires ».
  const fields = await parseEvent({ ...input, recurrence: null, weekdayHours: [] }, ...keptOf(await heldEvent(id)));
  const created = await inTransaction(async () => {
    const made = await prisma.calendarEvent.create({
      data: {
        ...eventData(fields),
        recurrence: undefined,
        postponedFromId: id,
        postponedFromDate: parseOptionalDay(occurrence?.date ?? null),
        ...eventRelations(fields),
        savedCountdowns: await linkedSavedCountdowns('EVENT', id),
      },
    });
    // And its lists, as a new series of a cut: the checklist of the occurrence follows it below.
    await copyEventListLinks(id, made.id);
    return made;
  });
  // Its routine links before it is postponed (by its identity: not those of another occurrence on its days) go with it.
  const goneLinks = occurrence ? await goneRoutineLinks(await findEventWithRelations(id), { on: occurrence.date }) : { eventId: id };
  await setEventCalledOff(id, 'THIS', occurrence?.date ?? null, true);
  // The comments and times of the occurrence follow it to its postponement (a one-off event: its single occurrence),
  // and its routine links (those given, on its new days).
  const from = occurrence?.date ?? null;
  await remapOccurrenceRows('eventId', id, (date) => (date === from ? null : undefined), { to: created.id });
  await prisma.calendarEventRoutine.deleteMany({ where: goneLinks });
  await saveRoutineLinks(created.id, fields.routineLinks, null);
  // Postponed into another project: its contributors follow.
  await followProject(event.projectId, created.projectId, fields.contributorIds);
  return created;
}

/** Reads and writes of the events whose people are replaced (`replaceLinkedRow`). */
const EVENT_LINKED_ROWS = {
  rows: (where: Prisma.CalendarEventWhereInput) => prisma.calendarEvent.findMany({ where, select: { id: true, updatedAt: true } }),
  write: (id: string, data: Prisma.CalendarEventUpdateInput) => prisma.calendarEvent.update({ where: { id }, data }),
};

/**
 * Gives the events a relation takes part in, and those it is a beneficiary of, its contributor instead (a relation
 * become a member), in the transaction of its caller; each event keeps its time of last change.
 * @param {string} relationId Relation replaced.
 * @param {string} contributorId Its contributor.
 * @returns {Promise<void>}
 */
export async function replaceRelationInEvents(relationId: string, contributorId: string): Promise<void> {
  await replaceLinkedRow({ field: 'relations', key: 'relationId', id: relationId }, { field: 'contributors', key: 'contributorId', id: contributorId }, EVENT_LINKED_ROWS);
  await replaceLinkedRow({ field: 'beneficiaryRelations', key: 'relationId', id: relationId }, { field: 'beneficiaries', key: 'contributorId', id: contributorId }, EVENT_LINKED_ROWS);
}

/**
 * Links events to a task (a routine made a task: the events of its occurrence kept go to it), each once. Run inside the
 * transaction of the conversion (`inTransaction`).
 * @param {string} taskId Task.
 * @param {readonly string[]} eventIds Events.
 * @returns {Promise<void>}
 */
export async function linkEventsToTask(taskId: string, eventIds: readonly string[]): Promise<void> {
  if (eventIds.length) await prisma.calendarEventTask.createMany({ data: [...new Set(eventIds)].map((eventId) => ({ eventId, taskId })), skipDuplicates: true });
}
