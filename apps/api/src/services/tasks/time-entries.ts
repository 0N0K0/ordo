import { dayIn, DRAFT_TIME_MESSAGE, DURATION_MAX_SECONDS, durationSchema, formatDay, formatOptionalDay, parseDay, parseOptionalDay, subtreeOf, TIME_SPENT_DRAFT_MESSAGE, TIME_START_IN_FUTURE, TIME_SUBJECT_REQUIRED, timeDescriptionSchema, timeEntryFutureError } from '@ordo/shared';
import { z } from 'zod';
import { prisma } from '../../db';
import type { Prisma, TimeEntry } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { assertNoneArchived, refuseArchived } from '../core/archive';
import { refuseDrafts } from '../core/drafts';
import { linkedIds, linkRows, relinkRows } from '../core/relations';
import { patchGives } from '../core/patch';
import { modelDelegate } from '../core/delegate';
import { occurrenceRowMove, occurrenceRowsWhere, type OccurrenceRowStore } from '../core/occurrence-rows';
import { automated } from './task-automation-engine';
import { PARIS } from '../../today';
import { schedulePerWorkspace } from '../workspaces/jobs';

/** Calendar event (and occurrence of a recurring one) a time is spent on. */
export interface TimeEventLink {
  eventId: string;
  /** Occurrence of a recurring event. */
  occurrenceDate: string | null;
}

/** What a time is spent on besides its project: tasks, routines, events (several of each). */
export interface TimeSubjects {
  taskIds: readonly string[];
  routineIds: readonly string[];
  events: readonly TimeEventLink[];
}

/** Event link as stored (`TimeEntryEvent`). */
type StoredEventLink = { eventId: string; occurrenceDate: Date | null };

/**
 * Event links of a time, each once, after checking them: every event exists, a recurring one needs its occurrence (a
 * one-off event ignores it).
 * @param {readonly TimeEventLink[]} links Events.
 * @returns {Promise<StoredEventLink[]>} Links as stored.
 */
async function eventLinksData(links: readonly TimeEventLink[]): Promise<StoredEventLink[]> {
  if (!links.length) return [];
  const ids = [...new Set(links.map((link) => link.eventId))];
  const events = await prisma.calendarEvent.findMany({ where: { id: { in: ids } }, select: { id: true, recurrence: true } });
  if (events.length !== ids.length) throw notFound('Évènement', 'events');
  const recurring = new Set(events.filter((event) => event.recurrence !== null).map((event) => event.id));
  const byKey = new Map<string, StoredEventLink>();
  for (const link of links) {
    if (recurring.has(link.eventId) && !link.occurrenceDate) throw fieldError('events', 'Choisissez l’occurrence de l’évènement.');
    const occurrenceDate = recurring.has(link.eventId) ? parseOptionalDay(link.occurrenceDate || null) : null;
    byKey.set(`${link.eventId}:${formatOptionalDay(occurrenceDate) ?? ''}`, { eventId: link.eventId, occurrenceDate });
  }
  return [...byKey.values()];
}

/**
 * Project of a time entry: the one given, else that of its first routine with a project. A time has at least a
 * project, a task, a routine or an event.
 * @param {string | null | undefined} projectId Project given.
 * @param {TimeSubjects} subjects Tasks, routines and events of the time (after the change).
 * @param {boolean} [fromRoutines=true] Without project, take that of a routine (false: the project stays as given). Optional.
 * @returns {Promise<string | null>} Project.
 */
async function placeOf(projectId: string | null | undefined, subjects: TimeSubjects, fromRoutines = true): Promise<string | null> {
  if (!projectId && !subjects.taskIds.length && !subjects.routineIds.length && !subjects.events.length) throw fieldError('projectId', TIME_SUBJECT_REQUIRED);
  if (projectId || !subjects.routineIds.length || !fromRoutines) return projectId ?? null;
  const routines = await prisma.routine.findMany({ where: { id: { in: [...subjects.routineIds] } }, select: { id: true, projectId: true } });
  if (routines.length !== new Set(subjects.routineIds).size) throw notFound('Routine', 'routineIds');
  const byId = new Map(routines.map((routine) => [routine.id, routine.projectId]));
  return subjects.routineIds.map((id) => byId.get(id)).find((id) => id) ?? null;
}

/** Field and messages of the project tree check: the field, its name, none without project, outside the tree. */
export interface TreeMessages {
  field: string;
  label: string;
  noProject: string;
  outside: string;
}

/** Messages of the project tree check, for tasks and routines. */
const TREE_MESSAGES: Record<'task' | 'routine', TreeMessages> = {
  task: { field: 'taskIds', label: 'Tâche', noProject: 'Choisissez d’abord le projet des tâches.', outside: 'Les tâches doivent appartenir au projet ou à ses sous-projets.' },
  routine: { field: 'routineIds', label: 'Routine', noProject: 'Choisissez d’abord le projet des routines.', outside: 'Les routines doivent appartenir au projet ou à ses sous-projets.' },
};

/**
 * Checks that tasks or routines of a time (or of an alarm) belong to its project or one of its sub-projects (those of
 * no project go with any project); without project, only those of no project.
 * @param {'task' | 'routine'} model Tasks or routines.
 * @param {readonly string[]} ids Their ids.
 * @param {Set<string> | null} subtree Project of the time and its sub-projects (null: no project).
 * @param {Partial<TreeMessages>} [own] Field and messages of the errors, for another item (an alarm). Optional. Default = those of a time.
 * @returns {Promise<void>}
 */
export async function assertInProjectTree(model: 'task' | 'routine', ids: readonly string[], subtree: Set<string> | null, own: Partial<TreeMessages> = {}): Promise<void> {
  if (!ids.length) return;
  const messages = { ...TREE_MESSAGES[model], ...own };
  const items = await modelDelegate<{ findMany(args: object): Promise<{ projectId: string | null }[]> }>(model).findMany({ where: { id: { in: [...ids] } }, select: { projectId: true } });
  if (items.length !== new Set(ids).size) throw notFound(messages.label, messages.field);
  if (!subtree) {
    if (items.some((item) => item.projectId !== null)) throw fieldError(messages.field, messages.noProject);
    return;
  }
  if (items.some((item) => item.projectId !== null && !subtree.has(item.projectId))) throw fieldError(messages.field, messages.outside);
}

/**
 * Checks the project of a time entry and that its tasks and routines belong to the project or its sub-projects. While
 * its project stays, the tasks and routines it already had stay valid (one moved to another project since is kept),
 * only those added are checked.
 * @param {string | null} projectId Project (none: only tasks and routines of no project).
 * @param {TimeSubjects} subjects Tasks and routines of the time.
 * @param {{ projectId: string | null, subjects: TimeSubjects }} [kept] Project (accepted even if archived) and items the time already had. Optional.
 * @returns {Promise<void>}
 */
async function assertProjectTree(projectId: string | null, subjects: TimeSubjects, kept?: { projectId: string | null; subjects: TimeSubjects }): Promise<void> {
  const keptProjectId = kept?.projectId;
  let subtree: Set<string> | null = null;
  if (projectId) {
    const projects = await prisma.project.findMany({ select: { id: true, parentId: true, archivedAt: true } });
    const project = projects.find((item) => item.id === projectId);
    if (!project) throw notFound('Projet', 'projectId');
    if (projectId !== keptProjectId) refuseArchived(project, 'projectId');
    subtree = subtreeOf(projects, projectId);
  }
  const same = kept !== undefined && kept.projectId === projectId;
  const added = (ids: readonly string[], had: readonly string[]) => (same ? ids.filter((id) => !had.includes(id)) : ids);
  await assertInProjectTree('task', added(subjects.taskIds, kept?.subjects.taskIds ?? []), subtree);
  await assertInProjectTree('routine', added(subjects.routineIds, kept?.subjects.routineIds ?? []), subtree);
}

/**
 * Checks that the routines, the tasks and the events chosen for a time are not archived, and the routines and tasks
 * not drafts (`DRAFT_TIME_MESSAGE`); the ones it already had stay valid (the error shows under the field).
 * @param {TimeSubjects} chosen Values chosen.
 * @param {TimeSubjects} [kept] Values the time already had. Optional.
 * @returns {Promise<void>}
 */
async function assertActiveLinks(chosen: TimeSubjects, kept?: TimeSubjects): Promise<void> {
  await assertNoneArchived('routine', chosen.routineIds, { keep: kept?.routineIds, field: 'routineIds' });
  await assertNoneArchived('task', chosen.taskIds, { keep: kept?.taskIds, field: 'taskIds' });
  const added = (ids: readonly string[], had: readonly string[] = []) => ids.filter((id) => !had.includes(id));
  await refuseDrafts('ROUTINE', added(chosen.routineIds, kept?.routineIds), { message: DRAFT_TIME_MESSAGE, field: 'routineIds' });
  await refuseDrafts('TASK', added(chosen.taskIds, kept?.taskIds), { message: DRAFT_TIME_MESSAGE, field: 'taskIds' });
  const eventIds = (links: readonly TimeEventLink[] | undefined) => links?.map((link) => link.eventId);
  await assertNoneArchived('calendarEvent', eventIds(chosen.events), { keep: eventIds(kept?.events), field: 'events' });
}

/**
 * Checks what a time is spent on (project tree, archived items, events) and gives its project and stored event links.
 * @param {string | null | undefined} projectId Project given.
 * @param {TimeSubjects} subjects Tasks, routines and events (after the change).
 * @param {{ projectId: string | null, subjects: TimeSubjects, keepProject?: boolean }} [kept] What the time already had; `keepProject`: neither its project nor its routines change, its project stays (none: none, not that of a routine). Optional.
 * @returns {Promise<{ projectId: string | null, events: StoredEventLink[] }>} Project and event links.
 */
async function checkedSubjects(
  projectId: string | null | undefined,
  subjects: TimeSubjects,
  kept?: { projectId: string | null; subjects: TimeSubjects; keepProject?: boolean },
): Promise<{ projectId: string | null; events: StoredEventLink[] }> {
  const place = await placeOf(projectId, subjects, !kept?.keepProject);
  await assertProjectTree(place, subjects, kept);
  await assertActiveLinks(subjects, kept?.subjects);
  return { projectId: place, events: await eventLinksData(subjects.events) };
}

/**
 * Subjects of a stored time entry.
 * @param {{ tasks: { taskId: string }[], routines: { routineId: string }[], events: StoredEventLink[] }} entry Entry with its links.
 * @returns {TimeSubjects} Its subjects.
 */
const subjectsOf = (entry: { tasks: { taskId: string }[]; routines: { routineId: string }[]; events: StoredEventLink[] }): TimeSubjects => ({
  taskIds: linkedIds(entry.tasks, 'taskId'),
  routineIds: linkedIds(entry.routines, 'routineId'),
  events: entry.events.map((link) => ({ eventId: link.eventId, occurrenceDate: formatOptionalDay(link.occurrenceDate) })),
});

/** Prisma `select` of the links of a time entry. */
const LINKS = { tasks: { select: { taskId: true } }, routines: { select: { routineId: true } }, events: { select: { eventId: true, occurrenceDate: true } } } as const;

/**
 * Loads a time entry or throws NOT_FOUND.
 * @param {string} id Time entry id.
 * @returns {Promise<TimeEntry & TimeSubjects>} Time entry with its links and invoice.
 */
function findEntry(id: string) {
  return orNotFound(prisma.timeEntry.findUnique({ where: { id }, include: { ...LINKS, document: { select: { number: true, status: true } } } }), 'Temps');
}

/**
 * Checks that a time entry is not billed on a final invoice (it is part of what the invoice states).
 * @param {{ document: { number: string | null, status: string } | null }} entry Entry with its invoice.
 * @returns {void}
 */
function assertNotInvoiced(entry: { document: { number: string | null; status: string } | null }): void {
  if (entry.document?.status === 'FINAL') {
    throw clientError('BAD_USER_INPUT', `Ce temps est facturé sur ${entry.document.number} : il ne peut plus être modifié ni supprimé.`);
  }
}

/**
 * A running timer (several may run at once), or null when it is not running (stopped, or unknown).
 * @param {string} id Time entry id.
 * @returns {Promise<TimeEntry | null>} Running entry.
 */
function runningEntry(id: string): Promise<TimeEntry | null> {
  return prisma.timeEntry.findFirst({ where: { id, endedAt: null } });
}

/**
 * End and duration of a running entry stopped at a moment: a paused timer ends when its pause started; one that has
 * run 24 hours or more (pauses left out, the longest time) ends once its 24 hours were reached, its duration 24 hours.
 * @param {TimeEntry} entry Running entry, as read.
 * @param {number} now Moment of the stop (ms).
 * @returns {{ endedAt: Date, duration: number }} End and duration.
 */
function stoppedAt(entry: TimeEntry, now: number): { endedAt: Date; duration: number } {
  const end = entry.pausedAt?.getTime() ?? now;
  const duration = Math.max(0, Math.floor((end - entry.startedAt.getTime()) / 1000) - entry.pausedSeconds);
  if (duration < DURATION_MAX_SECONDS) return { endedAt: new Date(end), duration };
  return { endedAt: new Date(entry.startedAt.getTime() + (entry.pausedSeconds + DURATION_MAX_SECONDS) * 1000), duration: DURATION_MAX_SECONDS };
}

/**
 * Condition of a write on a running entry: only while it still runs as read (stopped, paused, resumed, its start
 * changed or discarded meanwhile, elsewhere or after 24 hours: nothing is written on stale values).
 * @param {TimeEntry} entry Running entry, as read.
 * @returns {Prisma.TimeEntryWhereInput} Prisma `where`.
 */
const stillAsRead = (entry: TimeEntry): Prisma.TimeEntryWhereInput => ({
  id: entry.id,
  endedAt: null,
  startedAt: entry.startedAt,
  pausedAt: entry.pausedAt,
  pausedSeconds: entry.pausedSeconds,
});

/** Refusal of a stop that lost twice to a change of the timer made meanwhile (it still runs). */
const TIMER_CHANGED = 'Ce chrono vient d’être modifié : réessayez.';

/**
 * Stops a running entry (`stoppedAt`: at most 24 hours), unless it was stopped, paused, resumed, its start changed or
 * discarded meanwhile (elsewhere, or after 24 hours).
 * @param {TimeEntry} entry Running entry, as read.
 * @returns {Promise<TimeEntry | null>} Stopped entry, null when it no longer ran as read.
 */
async function stopEntry(entry: TimeEntry): Promise<TimeEntry | null> {
  const { endedAt, duration } = stoppedAt(entry, Date.now());
  const { count } = await prisma.timeEntry.updateMany({ where: stillAsRead(entry), data: { endedAt, pausedAt: null, duration } });
  return count ? { ...entry, endedAt, pausedAt: null, duration } : null;
}

/**
 * Stops a running entry asked by hand (« Arrêter », « Arrêter tout »): changed meanwhile (paused, resumed, its start
 * changed elsewhere) but still running, it is read again and stopped once more from its fresh values.
 * @param {TimeEntry} entry Running entry, as read.
 * @returns {Promise<TimeEntry | null>} Stopped entry, null when it does not run any more or was changed again meanwhile.
 */
async function stopByHand(entry: TimeEntry): Promise<TimeEntry | null> {
  const stopped = await stopEntry(entry);
  if (stopped) return stopped;
  const fresh = await runningEntry(entry.id);
  return fresh ? stopEntry(fresh) : null;
}

/**
 * Stops the timers of the workspace that have run 24 hours (pauses left out, the longest time): each ends once its 24
 * hours are reached, its duration 24 hours, even when the app is closed (`scheduleTimerCap`). Each is written only
 * while it still runs as read: one stopped, paused, resumed, its start changed or discarded meanwhile is left as it is
 * (the next pass sees it again).
 * @returns {Promise<number>} Timers stopped.
 */
export async function capRunningTimers(): Promise<number> {
  const now = Date.now();
  const running = await prisma.timeEntry.findMany({ where: { endedAt: null } });
  const over = running.filter((entry) => stoppedAt(entry, now).duration >= DURATION_MAX_SECONDS);
  return (await Promise.all(over.map(stopEntry))).filter((entry) => entry !== null).length;
}

/**
 * Stops, in every workspace, the timers that have run 24 hours (`capRunningTimers`), every 5 minutes.
 * @returns {void}
 */
export function scheduleTimerCap(): void {
  schedulePerWorkspace('Chronos de plus de 24 heures', capRunningTimers, { delay: 25_000, interval: 5 * 60_000 });
}

/**
 * Stops a running timer (a paused timer ends when its pause started); the others keep running. Changed meanwhile, it
 * is read again (`stopByHand`); changed again and still running: « Ce chrono vient d’être modifié : réessayez. ».
 * @param {string} id Time entry id.
 * @returns {Promise<TimeEntry | null>} Stopped entry, or null when it does not run (any more).
 */
export async function stopTimer(id: string): Promise<TimeEntry | null> {
  const entry = await runningEntry(id);
  if (!entry) return null;
  const stopped = await stopByHand(entry);
  if (stopped || !(await runningEntry(id))) return stopped;
  throw clientError('BAD_USER_INPUT', TIMER_CHANGED);
}

/**
 * « Arrêter tout »: stops every running timer of the workspace (each changed meanwhile read again, `stopByHand`).
 * @returns {Promise<TimeEntry[]>} Entries this call stopped (not those stopped elsewhere meanwhile).
 */
export async function stopAllTimers(): Promise<TimeEntry[]> {
  const running = await prisma.timeEntry.findMany({ where: { endedAt: null } });
  return (await Promise.all(running.map(stopByHand))).filter((entry): entry is TimeEntry => entry !== null);
}

/**
 * What a new time is spent on, from an input (lists omitted: none).
 * @param {TimeEntryInput} input Input.
 * @returns {TimeSubjects} Subjects.
 */
const newSubjects = (input: TimeEntryInput): TimeSubjects => ({ taskIds: input.taskIds ?? [], routineIds: input.routineIds ?? [], events: input.events ?? [] });

/**
 * Prisma data of the links of a new time entry.
 * @param {TimeSubjects} subjects Subjects.
 * @param {StoredEventLink[]} events Event links checked.
 * @returns {object} Nested writes.
 */
const createLinks = (subjects: TimeSubjects, events: StoredEventLink[]) => ({
  tasks: linkRows('taskId', subjects.taskIds),
  routines: linkRows('routineId', subjects.routineIds),
  events: { create: events },
});

/**
 * Starts a timer; the ones running keep running (several at once, each counted in full).
 * @param {TimeEntryInput} input What the time is spent on (at least a project, a task, a routine or an event) and description.
 * @returns {Promise<TimeEntry>} Running entry.
 */
export const startTimer = automated(async function startTimer(input: Omit<TimeEntryInput, 'startedAt' | 'duration'>): Promise<TimeEntry> {
  const description = parseInput(timeDescriptionSchema, input.description ?? null);
  const subjects = newSubjects(input);
  const { projectId, events } = await checkedSubjects(input.projectId, subjects);
  return prisma.timeEntry.create({
    data: { projectId, description, startedAt: new Date(), ...createLinks(subjects, events) },
  });
}, { timerTasks: (input) => input.taskIds ?? [] });

/**
 * Pauses or resumes a running timer, only while it still runs as read (changed meanwhile: read again; stopped
 * meanwhile: « Ce chrono ne tourne plus. », a finished time never keeps a pause). The timers past their 24 hours are
 * stopped first (`capRunningTimers`): one of them is no longer running.
 * @param {string} id Time entry id.
 * @param {boolean} paused Target state.
 * @returns {Promise<TimeEntry>} Running entry.
 */
export async function setTimerPaused(id: string, paused: boolean): Promise<TimeEntry> {
  await capRunningTimers();
  const entry = await runningEntry(id);
  if (!entry) throw clientError('BAD_USER_INPUT', 'Ce chrono ne tourne plus.');
  if (paused === (entry.pausedAt !== null)) return entry;
  const data = paused ? { pausedAt: new Date() } : { pausedAt: null, pausedSeconds: entry.pausedSeconds + Math.floor((Date.now() - entry.pausedAt!.getTime()) / 1000) };
  // Only while it still runs as read: a timer stopped meanwhile keeps no pause.
  const { count } = await prisma.timeEntry.updateMany({ where: stillAsRead(entry), data });
  if (!count) return setTimerPaused(id, paused);
  return { ...entry, ...data };
}

export interface TimeEntryInput {
  projectId?: string | null;
  /** Tasks (null: none at creation, unchanged at update). */
  taskIds?: readonly string[] | null;
  /** Routines (null: none at creation, unchanged at update). */
  routineIds?: readonly string[] | null;
  /** Events (null: none at creation, unchanged at update). */
  events?: readonly TimeEventLink[] | null;
  description?: string | null;
  startedAt?: Date | null;
  /** Seconds; finished entries only. */
  duration?: number | null;
}

/**
 * Refuses a time added or changed by hand that is not over by now (`timeEntryFutureError`): its start after now
 * (under `startedAt`), or its end (under `duration`, under `startedAt` when only the start changes).
 * @param {Date} startedAt Start.
 * @param {number} seconds Duration (seconds).
 * @param {boolean} [durationGiven] The duration is given (not kept). Optional. Default = true.
 * @returns {void}
 */
function assertOverByNow(startedAt: Date, seconds: number, durationGiven = true): void {
  const error = timeEntryFutureError(startedAt, seconds);
  if (error) throw fieldError(error.field === 'start' || !durationGiven ? 'startedAt' : 'duration', error.message);
}

/**
 * Adds a time entry by hand.
 * @param {TimeEntryInput & { startedAt: Date, duration: number }} input Entry (at least a project, a task, a routine or an event).
 * @returns {Promise<TimeEntry>} Created entry.
 */
export async function createTimeEntry(input: TimeEntryInput & { startedAt: Date; duration: number }): Promise<TimeEntry> {
  const { description, duration } = parseInput(z.object({ description: timeDescriptionSchema, duration: durationSchema }), {
    description: input.description ?? null,
    duration: input.duration,
  });
  assertOverByNow(input.startedAt, duration);
  const subjects = newSubjects(input);
  const { projectId, events } = await checkedSubjects(input.projectId, subjects);
  return prisma.timeEntry.create({
    data: {
      projectId,
      description,
      startedAt: input.startedAt,
      endedAt: new Date(input.startedAt.getTime() + duration * 1000),
      duration,
      ...createLinks(subjects, events),
    },
  });
}

/**
 * Updates a time entry. A running one keeps running (its duration is not editable), written only while it still runs
 * as read (`stillAsRead`): paused, resumed or its start changed meanwhile, it is read again; stopped meanwhile, « Ce
 * chrono ne tourne plus. ».
 * @param {string} id Entry id.
 * @param {TimeEntryInput} input Changes; undefined (or null for a list) leaves a field unchanged.
 * @param {boolean} [wasRunning=false] Read again after a change of a running timer: stopped by now, refused. Optional. Default = false.
 * @returns {Promise<TimeEntry>} Updated entry.
 */
export async function updateTimeEntry(id: string, input: TimeEntryInput, wasRunning = false): Promise<TimeEntry> {
  const entry = await findEntry(id);
  if (wasRunning && entry.endedAt !== null) throw clientError('BAD_USER_INPUT', 'Ce chrono ne tourne plus.');
  assertNotInvoiced(entry);
  const running = entry.endedAt === null;
  const { description, duration } = parseInput(z.object({ description: timeDescriptionSchema.optional(), duration: durationSchema.optional() }), {
    description: input.description === undefined ? undefined : input.description,
    duration: input.duration ?? undefined,
  });
  if (running && duration !== undefined) throw fieldError('duration', 'La durée d’un chrono en cours ne se modifie pas.');
  if (running && input.startedAt && input.startedAt.getTime() > Date.now()) throw fieldError('startedAt', TIME_START_IN_FUTURE);
  // A finished time whose start or duration changes stays over by now.
  if (!running && (input.startedAt || duration !== undefined)) assertOverByNow(input.startedAt ?? entry.startedAt, duration ?? entry.duration ?? 0, duration !== undefined);
  // Paused: the time run before the pause (its former pauses left out) may not become negative.
  if (running && input.startedAt && entry.pausedAt && input.startedAt.getTime() + entry.pausedSeconds * 1000 > entry.pausedAt.getTime()) {
    throw fieldError('startedAt', 'Le début doit précéder la pause.');
  }
  const kept = subjectsOf(entry);
  // Moved to another day (its events not given): it leaves the events that are not on that day.
  const otherDay = input.startedAt && input.events === undefined && dayIn(input.startedAt, PARIS) !== dayIn(entry.startedAt, PARIS);
  const events = otherDay ? await eventsOnDay(kept.events, dayIn(input.startedAt!, PARIS)) : (input.events ?? kept.events);
  // Removing the last item of a time without project is refused (TIME_SUBJECT_REQUIRED): the time is not deleted.
  const subjects: TimeSubjects = { taskIds: input.taskIds ?? kept.taskIds, routineIds: input.routineIds ?? kept.routineIds, events };
  // Project and routines unchanged: a time without project stays without (it does not take the project of a routine).
  const keepProject = input.projectId === undefined && input.routineIds == null;
  // Its project and what it is spent on checked and written again only when the change touches them.
  const relinked = otherDay || patchGives(input, ['projectId', 'taskIds', 'routineIds', 'events']);
  const checked = relinked ? await checkedSubjects(input.projectId === undefined ? entry.projectId : input.projectId, subjects, { projectId: entry.projectId, subjects: kept, keepProject }) : { projectId: entry.projectId, events: [] };

  const startedAt = input.startedAt ?? entry.startedAt;
  const seconds = duration ?? entry.duration;
  const updated = await prisma.$transaction(async (tx) => {
    // Running: written only while it still runs as read (stopped meanwhile, its end and duration were counted from the
    // former start; paused, resumed or its start changed, its rules are checked again).
    if (running && !(await tx.timeEntry.updateMany({ where: stillAsRead(entry), data: { startedAt } })).count) return null;
    return tx.timeEntry.update({
      where: { id },
      data: {
        ...(relinked && { projectId: checked.projectId }),
        description,
        ...(input.startedAt && { startedAt }),
        ...((input.startedAt || duration !== undefined) && !running && seconds !== null && { duration: seconds, endedAt: new Date(startedAt.getTime() + seconds * 1000) }),
        ...(relinked && { tasks: relinkRows('taskId', subjects.taskIds), routines: relinkRows('routineId', subjects.routineIds) }),
        ...((input.events || otherDay) && { events: { deleteMany: {}, create: checked.events } }),
      },
    });
  });
  if (updated) return updated;
  // Changed meanwhile: read again; stopped (or discarded) meanwhile, nothing is written.
  return updateTimeEntry(id, input, true);
}

/**
 * Event links of a time that are on a day: an occurrence of that day, or a one-off event that day is within.
 * @param {readonly TimeEventLink[]} links Links.
 * @param {string} day Day (YYYY-MM-DD, Paris).
 * @returns {Promise<TimeEventLink[]>} Links kept.
 */
async function eventsOnDay(links: readonly TimeEventLink[], day: string): Promise<TimeEventLink[]> {
  const oneOff = links.filter((link) => link.occurrenceDate === null).map((link) => link.eventId);
  const events = new Map((await prisma.calendarEvent.findMany({ where: { id: { in: oneOff } }, select: { id: true, startDate: true, endDate: true } })).map((event) => [event.id, event]));
  return links.filter((link) => {
    if (link.occurrenceDate !== null) return link.occurrenceDate === day;
    const event = events.get(link.eventId);
    return Boolean(event && formatDay(event.startDate) <= day && formatDay(event.endDate) >= day);
  });
}

/**
 * Deletes a time entry (a running timer is discarded).
 * @param {string} id Entry id.
 * @returns {Promise<void>}
 */
export async function deleteTimeEntry(id: string): Promise<void> {
  assertNotInvoiced(await findEntry(id));
  await prisma.timeEntry.delete({ where: { id } });
}

/**
 * Condition of the times deleted with projects (`releaseProjectTime`): theirs, not billed, with no routine, task nor
 * event; the other times of the projects stay, without project.
 * @param {string[]} projectIds Projects deleted.
 * @returns {Prisma.TimeEntryWhereInput} Prisma `where`.
 */
export const projectTimeGoneWhere = (projectIds: string[]): Prisma.TimeEntryWhereInput => ({
  projectId: { in: projectIds },
  documentId: null,
  routines: { none: {} },
  events: { none: {} },
  tasks: { none: {} },
});

/**
 * Keeps the time spent in projects about to be deleted: it leaves them, without project, with its
 * routines, tasks and events. Only the time left with nothing at all (no routine, no task, no event) is deleted: a
 * time has at least a project, a task, a routine or an event. A billed time is never deleted (it is part of its
 * invoice): it stays, with nothing attached.
 * @param {string[]} projectIds Projects deleted (a project and its sub-projects).
 * @returns {Promise<void>}
 */
export async function releaseProjectTime(projectIds: string[]): Promise<void> {
  await prisma.timeEntry.deleteMany({ where: projectTimeGoneWhere(projectIds) });
  await prisma.timeEntry.updateMany({ where: { projectId: { in: projectIds } }, data: { projectId: null } });
}

/**
 * Sets the times an invoice bills, checked by the invoicing: its other times are no longer billed, those given are
 * billed by it.
 * @param {string} documentId Invoice.
 * @param {readonly string[]} timeEntryIds Times it bills.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<void>}
 */
export async function setBilledTime(documentId: string, timeEntryIds: readonly string[], client: Prisma.TransactionClient = prisma): Promise<void> {
  await client.timeEntry.updateMany({ where: { documentId, id: { notIn: [...timeEntryIds] } }, data: { documentId: null } });
  await client.timeEntry.updateMany({ where: { id: { in: [...timeEntryIds] } }, data: { documentId } });
}

/** Occurrences of an event about to be deleted: all of them, one (`on`), or it and the following ones (`from`). */
export interface GoneOccurrences {
  eventId: string;
  /** This occurrence only. Optional. */
  on?: string;
  /** This occurrence and the following ones. Optional. */
  from?: string;
}

/** Items about to be deleted, whose time may be left with nothing attached. */
export interface GoneSubjects {
  taskIds?: readonly string[];
  routineIds?: readonly string[];
  events?: readonly GoneOccurrences[];
}

/**
 * The links of the times with occurrences of events as rows kept per occurrence: they follow their occurrence
 * (`remapRows`), one per time and occurrence (a link whose new day is taken is deleted: the same link twice).
 */
export const TIME_LINK_OCCURRENCE_ROWS: OccurrenceRowStore = {
  unique: true,
  dropClash: true,
  find: async (owner, query, client) =>
    (await client.timeEntryEvent.findMany({ where: occurrenceRowsWhere(owner, query) as Prisma.TimeEntryEventWhereInput, select: { id: true, eventId: true, timeEntryId: true, occurrenceDate: true } })).map((row) => ({
      id: row.id,
      item: row.eventId,
      day: formatOptionalDay(row.occurrenceDate),
      key: row.timeEntryId,
    })),
  move: (owner, ids, to, day, client) => client.timeEntryEvent.updateMany({ where: { id: { in: [...ids] } }, data: occurrenceRowMove(owner, to, day) as Prisma.TimeEntryEventUncheckedUpdateManyInput }),
  remove: (ids, client) => client.timeEntryEvent.deleteMany({ where: { id: { in: [...ids] } } }),
};

/**
 * Condition of the event links of occurrences about to be deleted.
 * @param {GoneOccurrences} gone Occurrences.
 * @returns {Prisma.TimeEntryEventWhereInput} Prisma `where`.
 */
const goneLinkWhere = (gone: GoneOccurrences): Prisma.TimeEntryEventWhereInput => ({
  eventId: gone.eventId,
  ...(gone.on ? { occurrenceDate: parseDay(gone.on) } : gone.from ? { occurrenceDate: { gte: parseDay(gone.from) } } : {}),
});

/**
 * Times left with nothing attached once items go: without project, not billed (a billed
 * time is never deleted), whose every task, routine and event is among those deleted.
 * @param {GoneSubjects} gone Items about to be deleted.
 * @returns {Promise<string[]>} Ids of these times.
 */
export async function timeLeftEmpty(gone: GoneSubjects): Promise<string[]> {
  const taskIds = new Set(gone.taskIds ?? []);
  const routineIds = new Set(gone.routineIds ?? []);
  const events = gone.events ?? [];
  const any: Prisma.TimeEntryWhereInput[] = [
    ...(taskIds.size ? [{ tasks: { some: { taskId: { in: [...taskIds] } } } }] : []),
    ...(routineIds.size ? [{ routines: { some: { routineId: { in: [...routineIds] } } } }] : []),
    ...(events.length ? [{ events: { some: { OR: events.map(goneLinkWhere) } } }] : []),
  ];
  if (!any.length) return [];
  const entries = await prisma.timeEntry.findMany({ where: { projectId: null, documentId: null, OR: any }, select: { id: true, ...LINKS } });
  /**
   * Whether an event link is among the occurrences deleted.
   * @param {StoredEventLink} link Link.
   * @returns {boolean} Gone.
   */
  const linkGone = (link: StoredEventLink) =>
    events.some((item) => {
      if (item.eventId !== link.eventId) return false;
      const date = formatOptionalDay(link.occurrenceDate);
      return item.on ? date === item.on : item.from ? date !== null && date >= item.from : true;
    });
  return entries
    .filter((entry) => entry.tasks.every((link) => taskIds.has(link.taskId)) && entry.routines.every((link) => routineIds.has(link.routineId)) && entry.events.every(linkGone))
    .map((entry) => entry.id);
}

/**
 * Before items are deleted: deletes the times they leave with nothing attached (`timeLeftEmpty`), and the links of
 * the event occurrences deleted (the rows of a whole event go with it).
 * @param {GoneSubjects} gone Items about to be deleted.
 * @param {Prisma.TransactionClient} [client] Client or transaction writing. Optional. Default = the client of the workspace.
 * @returns {Promise<void>}
 */
export async function releaseSubjectTime(gone: GoneSubjects, client: Prisma.TransactionClient = prisma): Promise<void> {
  const ids = await timeLeftEmpty(gone);
  if (ids.length) await client.timeEntry.deleteMany({ where: { id: { in: ids } } });
  const occurrences = (gone.events ?? []).filter((item) => item.on || item.from);
  if (occurrences.length) await client.timeEntryEvent.deleteMany({ where: { OR: occurrences.map(goneLinkWhere) } });
}

/**
 * Refuses to make drafts of tasks or routines with time spent on them, or on one of their sub-items made drafts along
 * with them (those neither archived nor already drafts), BAD_USER_INPUT `TIME_SPENT_DRAFT_MESSAGE`: a time counts, a
 * draft counts nowhere. Made active, nothing to check.
 * @param {'task' | 'routine'} model Tree of the items.
 * @param {readonly string[]} ids Items whose state changes (none under another).
 * @param {boolean} draft Made drafts (else active).
 * @returns {Promise<void>}
 */
export async function assertNoTimeSpent(model: 'task' | 'routine', ids: readonly string[], draft: boolean): Promise<void> {
  if (!draft || !ids.length) return;
  const all = await modelDelegate<{ findMany(args: object): Promise<{ id: string; parentId: string | null; archivedAt: Date | null; draft: boolean }[]> }>(model).findMany({
    select: { id: true, parentId: true, archivedAt: true, draft: true },
  });
  const along = new Set(all.filter((item) => !item.archivedAt && !item.draft).map((item) => item.id));
  await refuseTimeSpent(model, [...new Set(ids.flatMap((id) => [id, ...[...subtreeOf(all, id, false)].filter((sub) => along.has(sub))]))]);
}

/**
 * Refuses tasks or routines made drafts (by `setDraft`, or restored under a draft) when one has time spent on it
 * (BAD_USER_INPUT `TIME_SPENT_DRAFT_MESSAGE`).
 * @param {'task' | 'routine'} model Tree of the items.
 * @param {readonly string[]} ids Items made drafts.
 * @returns {Promise<void>}
 */
export async function refuseTimeSpent(model: 'task' | 'routine', ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const spent = model === 'task' ? await prisma.taskTimeEntry.count({ where: { taskId: { in: [...ids] } } }) : await prisma.routineTimeEntry.count({ where: { routineId: { in: [...ids] } } });
  if (spent) throw clientError('BAD_USER_INPUT', TIME_SPENT_DRAFT_MESSAGE);
}

/** A task or a routine, as the times spent on it are linked. */
export type TimeSubject = { taskId: string } | { routineId: string };

/**
 * Gives the times spent on a task or a routine to another (the item it becomes: a task made a routine, or the other way
 * round): each time linked to the one it was linked to is linked to the other too (the first goes with its links once
 * deleted). Run inside the transaction of the conversion (`inTransaction`).
 * @param {TimeSubject} from Task or routine whose times are given.
 * @param {TimeSubject} to Task or routine they are given to.
 * @returns {Promise<void>}
 */
export async function giveSubjectTime(from: TimeSubject, to: TimeSubject): Promise<void> {
  const given = 'taskId' in from ? await prisma.taskTimeEntry.findMany({ where: { taskId: from.taskId }, select: { timeEntryId: true } }) : await prisma.routineTimeEntry.findMany({ where: { routineId: from.routineId }, select: { timeEntryId: true } });
  if (!given.length) return;
  if ('taskId' in to) await prisma.taskTimeEntry.createMany({ data: given.map(({ timeEntryId }) => ({ taskId: to.taskId, timeEntryId })), skipDuplicates: true });
  else await prisma.routineTimeEntry.createMany({ data: given.map(({ timeEntryId }) => ({ routineId: to.routineId, timeEntryId })), skipDuplicates: true });
}
