import { calendarFormSchema, type CalendarFormValues } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import { prisma, unscopedPrisma } from '../../db';
import type { SettingsListRows } from '../core/settings-lists';
import type { Calendar, Prisma, WorkspaceKind } from '../../generated/prisma/client';
import { clientError, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { currentWorkspaceId } from '../../workspace-context';
import { currentWorkspaceFields } from '../workspaces/current-workspace';
import { BY_POSITION_ONLY, nextPositionIn } from '../core/ordering';
import { type ArchiveTargets, firstActive, refuseArchived, refuseForeignArchived, archivedRows, type ArchiveWrites } from '../core/archive';
import { findOrNotFound } from '../core/lookup';
import { assertLabelFree } from '../core/labels';
import { releaseSubjectTime } from '../tasks/time-entries';

/** A label taken by another calendar of the workspace (archived ones too). */
const CALENDAR_TAKEN = 'Un calendrier porte déjà ce libellé.';

/** Color of the calendar a workspace starts with. */
const DEFAULT_COLOR = '#228be6';

/** Calendar of another workspace shown in this one, read only. */
export interface CalendarSubscriptionView {
  id: string;
  calendarId: string;
  label: string;
  color: string;
  workspace: { id: string; label: string; kind: WorkspaceKind };
}

/** Calendar of another workspace this one can subscribe to. */
export interface SubscribableCalendar {
  id: string;
  label: string;
  color: string;
  workspace: { id: string; label: string; kind: WorkspaceKind };
  subscribed: boolean;
}

/**
 * Loads a calendar of the workspace or throws NOT_FOUND.
 * @param {string} id Calendar.
 * @returns {Promise<Calendar>} Calendar.
 */
function findCalendar(id: string): Promise<Calendar> {
  return findOrNotFound(prisma.calendar, id, 'Calendrier');
}

/**
 * Calendar an event goes into: the one asked for (of the workspace), or else the first one not archived, else the
 * first one (all archived: the caller refuses it), created (named after the workspace) when the workspace has none.
 * @param {string | null | undefined} [id] Calendar asked for. Optional.
 * @returns {Promise<string>} Calendar id.
 */
export async function resolveCalendarId(id?: string | null): Promise<string> {
  if (id) return (await findCalendar(id)).id;
  // An archived calendar takes no new event: the first one that is not, else the first one (refused then).
  const first = await firstActive(prisma.calendar);
  if (first) return first.id;
  const workspace = await currentWorkspaceFields({ label: true });
  return (await prisma.calendar.create({ data: { label: workspace.label, color: DEFAULT_COLOR } })).id;
}

/**
 * Creates a calendar, last of the workspace; its label is unique in the workspace.
 * @param {CalendarFormValues} input Name and color.
 * @returns {Promise<Calendar>} Calendar.
 */
export async function createCalendar(input: CalendarFormValues): Promise<Calendar> {
  const data = parseInput(calendarFormSchema, input);
  await assertLabelFree('calendar', data.label, { message: CALENDAR_TAKEN });
  const position = await nextPositionIn('calendar');
  // Checked first above; the database holds it too (a calendar named at the same time).
  return prisma.calendar.create({ data: { ...data, position } }).catch((error: unknown) => rethrowUnique(error, CALENDAR_TAKEN));
}

/**
 * Renames a calendar (its label unique in the workspace) or changes its color: the fields given over those it has.
 * @param {string} id Calendar.
 * @param {Partial<CalendarFormValues>} input Fields given.
 * @returns {Promise<Calendar>} Calendar.
 */
export async function updateCalendar(id: string, input: Partial<CalendarFormValues>): Promise<Calendar> {
  const current = await findCalendar(id);
  refuseArchived(current);
  // The fields given over those it has, checked as the whole calendar.
  const data = parseInput(calendarFormSchema, { label: input.label ?? current.label, color: input.color ?? current.color });
  await assertLabelFree('calendar', data.label, { message: CALENDAR_TAKEN, exceptId: id });
  return prisma.calendar.update({ where: { id }, data }).catch((error: unknown) => rethrowUnique(error, CALENDAR_TAKEN));
}

/**
 * Deletes a calendar with its events (and the subscriptions of other workspaces to it), and the times they leave with
 * nothing attached. The last one of a workspace stays.
 * @param {string} id Calendar.
 * @returns {Promise<void>}
 */
export async function deleteCalendar(id: string): Promise<void> {
  await findCalendar(id);
  if ((await prisma.calendar.count()) <= 1) throw clientError('BAD_USER_INPUT', 'Le dernier calendrier ne peut pas être supprimé.');
  // The times its events leave with nothing attached go with them (billed ones kept).
  await releaseSubjectTime({ events: await calendarEventsGone(id) });
  await deletingFilterValues([id], () => prisma.calendar.delete({ where: { id } }));
}

/**
 * Events deleted with a calendar (all of them, whole series), as the time entries count them.
 * @param {string} id Calendar.
 * @returns {Promise<{ eventId: string }[]>} Events.
 */
export async function calendarEventsGone(id: string): Promise<{ eventId: string }[]> {
  const events = await prisma.calendarEvent.findMany({ where: { calendarId: id }, select: { id: true } });
  return events.map((event) => ({ eventId: event.id }));
}

/**
 * Removal, for good, of the subscriptions of every other workspace to the calendars and the kinds of schedules being
 * archived (an archived one is never shown elsewhere), saved with the archiving: none when restoring, nor without
 * calendar or kind.
 * @param {ArchiveTargets} changing Elements whose state changes, by kind (`CALENDAR`, `SCHEDULE_TYPE` read).
 * @param {boolean} archived Archived (else restored).
 * @returns {Prisma.PrismaPromise<unknown>[]} The writes (raw SQL: the subscriptions belong to other workspaces).
 */
export function archivedUnsubscribed(changing: ArchiveTargets, archived: boolean): Prisma.PrismaPromise<unknown>[] {
  if (!archived) return [];
  const calendarIds = [...(changing.CALENDAR ?? [])];
  const typeIds = [...(changing.SCHEDULE_TYPE ?? [])];
  return [
    ...(calendarIds.length ? [prisma.$executeRaw`DELETE FROM "CalendarSubscription" WHERE "calendarId" = ANY(${calendarIds})`] : []),
    ...(typeIds.length ? [prisma.$executeRaw`DELETE FROM "WorkScheduleSubscription" WHERE "typeId" = ANY(${typeIds})`] : []),
  ];
}

/** What a subscription shows of its calendar. */
const SUBSCRIPTION_VIEW = { calendar: { include: { workspace: { select: { id: true, label: true, kind: true } } } } } as const;

/**
 * A subscription as the agenda shows it.
 * @param {{ id: string, calendar: { id: string, label: string, color: string, workspace: { id: string, label: string, kind: WorkspaceKind } } }} subscription Subscription, read with `SUBSCRIPTION_VIEW`.
 * @returns {CalendarSubscriptionView} View.
 */
const subscriptionView = ({ id, calendar }: { id: string; calendar: { id: string; label: string; color: string; workspace: CalendarSubscriptionView['workspace'] } }): CalendarSubscriptionView => ({
  id,
  calendarId: calendar.id,
  label: calendar.label,
  color: calendar.color,
  workspace: calendar.workspace,
});

/**
 * Calendars of other workspaces shown in this one, in their order; archived ones never (archiving one removes its
 * subscriptions).
 * @returns {Promise<CalendarSubscriptionView[]>} Subscriptions.
 */
export async function listSubscriptions(): Promise<CalendarSubscriptionView[]> {
  const subscriptions = await prisma.calendarSubscription.findMany({ where: { calendar: { archivedAt: null } }, orderBy: BY_POSITION_ONLY, include: SUBSCRIPTION_VIEW });
  return subscriptions.map(subscriptionView);
}

/**
 * Calendars of the other workspaces, by workspace, with whether this one shows them; archived ones left out.
 * @returns {Promise<SubscribableCalendar[]>} Calendars.
 */
export async function subscribableCalendars(): Promise<SubscribableCalendar[]> {
  const subscribed = new Set((await prisma.calendarSubscription.findMany({ select: { calendarId: true } })).map((item) => item.calendarId));
  const calendars = await unscopedPrisma.calendar.findMany({
    where: { workspaceId: { not: currentWorkspaceId() }, archivedAt: null },
    include: { workspace: { select: { id: true, label: true, kind: true, position: true, createdAt: true } } },
  });
  return calendars
    .sort(
      (a, b) =>
        a.workspace.position - b.workspace.position || a.workspace.createdAt.getTime() - b.workspace.createdAt.getTime() || a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime(),
    )
    .map(({ id, label, color, workspace }) => ({ id, label, color, workspace: { id: workspace.id, label: workspace.label, kind: workspace.kind }, subscribed: subscribed.has(id) }));
}

/**
 * Shows a calendar of another workspace in this one (read only); an archived one is refused (« Ce calendrier est
 * archivé. »: it is not restored from here). Already shown: nothing changes.
 * @param {string} calendarId Calendar.
 * @returns {Promise<CalendarSubscriptionView>} Its subscription, as saved.
 */
export async function subscribe(calendarId: string): Promise<CalendarSubscriptionView> {
  const calendar = await orNotFound(unscopedPrisma.calendar.findUnique({ where: { id: calendarId }, select: { workspaceId: true, archivedAt: true } }), 'Calendrier');
  if (calendar.workspaceId === currentWorkspaceId()) throw clientError('BAD_USER_INPUT', 'Ce calendrier appartient déjà à cet espace.');
  refuseForeignArchived(calendar, 'calendar');
  const existing = await prisma.calendarSubscription.findFirst({ where: { calendarId }, include: SUBSCRIPTION_VIEW });
  if (existing) return subscriptionView(existing);
  const position = await nextPositionIn('calendarSubscription');
  return subscriptionView(await prisma.calendarSubscription.create({ data: { calendarId, position }, include: SUBSCRIPTION_VIEW }));
}

/**
 * Stops showing a calendar of another workspace.
 * @param {string} calendarId Calendar.
 * @returns {Promise<void>}
 */
export async function unsubscribe(calendarId: string): Promise<void> {
  await prisma.calendarSubscription.deleteMany({ where: { calendarId } });
}

/** Writes of the archive of the elements of the calendar (events, schedules and their settings) archived through the generic mutation (`setArchived`). */
export const CALENDAR_ARCHIVE_WRITES = {
  CALENDAR_EVENT: (ids, archivedAt) => prisma.calendarEvent.updateMany(archivedRows(ids, archivedAt)),
  WORK_SCHEDULE: (ids, archivedAt) => prisma.workSchedule.updateMany(archivedRows(ids, archivedAt)),
  CALENDAR: (ids, archivedAt) => prisma.calendar.updateMany(archivedRows(ids, archivedAt)),
  SCHEDULE_TYPE: (ids, archivedAt) => prisma.scheduleType.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/** Writes of the calendars as a settings list (their look and order). */
export const CALENDAR_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.calendar.update({ where: { id }, data }),
};
