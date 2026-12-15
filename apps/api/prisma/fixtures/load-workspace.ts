import { addDays, monthOfDay, occurrenceDates, occurrenceKey, parisInstant, timeToMinutes, type RoutineInput } from '@ordo/shared';
import { prisma } from '../../src/db';
import type { Place } from '../../src/generated/prisma/client';
import { postponeCalendarEvent, setEventCalledOff, updateCalendarEvent } from '../../src/services/calendar/calendar-events';
import { addComment } from '../../src/services/core/comments';
import { savePlace } from '../../src/services/core/geo';
import { setClientArchived } from '../../src/services/projects/clients';
import { createContributor, ensureMeContributor, freeHandle, meContributorId, setProjectContributors, updateContributor } from '../../src/services/people/contributors';
import { projectStatuses } from '../../src/services/projects/project-statuses';
import { setProjectArchived, setProjectFavorite } from '../../src/services/projects/projects';
import { bulkSetRoutinesArchived, occurrencesBetween, setRoutineDone, slotsOf } from '../../src/services/routines/routines';
import { LATEST_CHECKS, loadScheduleContext } from '../../src/services/routines/routine-occurrences';
import { createMilestone } from '../../src/services/tasks/milestones';
import { createSprint } from '../../src/services/tasks/sprints';
import { taskPriorities, taskStatuses, taskTypes } from '../../src/services/tasks/task-labels';
import { addTaskBlock, setTaskArchived, setTasksClosed } from '../../src/services/tasks/tasks';
import { createAccount, realizeForecast } from '../../src/services/treasury/treasury';
import { createCounterparty, createPaymentMethod } from '../../src/services/treasury/treasury-settings';
import { createBudget } from '../../src/services/treasury/treasury-budgets';
import { addMember, saveContext, saveRelation } from '../../src/services/treasury/treasury-team';
import { alarmFactory, calendarEventFactory, contextPeriod, createEntry, EMPTY_ENTRY, projectFactory, routineFactory, rule, taskFactory, timeEntryFactory, treasuryCategoryMaker, workScheduleFactory, demoCategory } from './factories';
import { rebuildHistory } from './history';
import { initialsFile } from './images';
import { ME, parisAt, type DemoEvent, type DemoMoment, type DemoPro, type DemoWorkspace } from './scenario';

// Loads a workspace of the demo story (`scenario.ts`) through the services of the API, key by key: what both workspaces
// hold (people, projects, tasks, time, calendar, routines, alarms, treasury). Each workspace's loader adds its own.

/** Ids of what a workspace of the story holds, by the keys of the story. */
export interface Refs {
  /** Contributor of the app user (« Moi »); none without an account. */
  me: string | null;
  people: Map<string, string>;
  relations: Map<string, string>;
  places: Map<string, Place>;
  clients: Map<string, string>;
  projects: Map<string, string>;
  milestones: Map<string, string>;
  sprints: Map<string, string>;
  tasks: Map<string, string>;
  /** Comments of each task, in the order of the story. */
  comments: Map<string, string[]>;
  events: Map<string, string>;
  routines: Map<string, string>;
  schedules: Map<string, string>;
  contexts: Map<string, string>;
  /** Made by the loader of the workspace: calendars, categories of the agenda and of the routines, kinds of schedules. */
  calendars: Map<string, string>;
  calendarCategories: Map<string, string>;
  routineCategories: Map<string, string>;
  scheduleKinds: Map<string, string>;
  /** Labels by their label: statuses, priorities, types and categories of the tasks, statuses and categories of the projects. */
  labels: Record<'statuses' | 'priorities' | 'types' | 'taskCategories' | 'projectStatuses' | 'projectCategories', Map<string, string>>;
}

/**
 * Empty references, filled by the loaders.
 * @returns {Refs} References.
 */
export function emptyRefs(): Refs {
  const map = () => new Map<string, string>();
  return {
    me: null,
    people: map(),
    relations: map(),
    places: new Map(),
    clients: map(),
    projects: map(),
    milestones: map(),
    sprints: map(),
    tasks: map(),
    comments: new Map(),
    events: map(),
    routines: map(),
    schedules: map(),
    contexts: map(),
    calendars: map(),
    calendarCategories: map(),
    routineCategories: map(),
    scheduleKinds: map(),
    labels: { statuses: map(), priorities: map(), types: map(), taskCategories: map(), projectStatuses: map(), projectCategories: map() },
  };
}

/**
 * Id of a key of the story, the key named when it is missing (a bug of the story, stopped at once).
 * @param {Map<string, T>} map Ids by key.
 * @param {string} key Key.
 * @param {string} what What it is.
 * @returns {T} Id.
 */
export function idOf<T>(map: Map<string, T>, key: string, what: string): T {
  const id = map.get(key);
  if (id === undefined) throw new Error(`Données de démo : ${what} « ${key} » inconnu.`);
  return id;
}

/**
 * Ids of people of the workspace (« Moi » left out without an account).
 * @param {Refs} refs References.
 * @param {readonly string[] | undefined} keys People.
 * @returns {string[]} Contributor ids.
 */
export const peopleIds = (refs: Refs, keys: readonly string[] | undefined): string[] =>
  (keys ?? []).flatMap((key) => (key === ME ? (refs.me ? [refs.me] : []) : [idOf(refs.people, key, 'personne')]));

/**
 * Labels of the tasks and the projects, by their services (their categories: `demoCategory`).
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
async function loadLabels(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const status of space.labels.statuses) refs.labels.statuses.set(status.label, (await taskStatuses.create(status)).id);
  for (const [list, service] of [
    ['priorities', taskPriorities],
    ['types', taskTypes],
    ['projectStatuses', projectStatuses],
  ] as const) {
    for (const item of space.labels[list]) refs.labels[list].set(item.label, (await service.create(item)).id);
  }
  // Categories of the tasks and of the projects: shared with the other features where the labels meet.
  for (const item of space.labels.taskCategories) refs.labels.taskCategories.set(item.label, await demoCategory('TASKS', item.label, item.color));
  for (const item of space.labels.projectCategories) refs.labels.projectCategories.set(item.label, await demoCategory('PROJECTS', item.label, item.color));
}

/**
 * « Moi », the members (team or household) and the other contributors, with an avatar of their initials; the relations
 * and the places.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @param {{ id: string, username: string } | null} user App user.
 * @returns {Promise<void>}
 */
async function loadPeople(space: DemoWorkspace, refs: Refs, user: { id: string; username: string } | null): Promise<void> {
  if (user) await ensureMeContributor(user);
  refs.me = user ? await meContributorId(user.id) : null;
  for (const person of space.people) {
    const contributor = person.member ? await addMember({ name: person.name }) : await createContributor({ name: person.name, handle: await freeHandle(person.name) });
    await updateContributor(contributor.id, { avatar: initialsFile(person.name, person.color) });
    refs.people.set(person.key, contributor.id);
  }
  for (const relation of space.relations) refs.relations.set(relation.key, (await saveRelation(null, { name: relation.name, note: relation.note })).id);
  for (const place of space.places) refs.places.set(place.key, await savePlace(null, { label: place.label, address: place.address, lat: place.lat, lon: place.lon }));
}

/**
 * Projects (parents first), their contributors, milestones and sprints.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled; the clients made).
 * @returns {Promise<void>}
 */
async function loadProjects(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const project of space.projects) {
    const created = await projectFactory.create({
      label: project.label,
      clientId: project.client ? idOf(refs.clients, project.client, 'client') : null,
      parentId: project.parent ? idOf(refs.projects, project.parent, 'projet') : null,
      statusId: project.status ? idOf(refs.labels.projectStatuses, project.status, 'statut de projet') : null,
      categoryIds: (project.categories ?? []).map((category) => idOf(refs.labels.projectCategories, category, 'catégorie de projet')),
      color: project.color ?? null,
      startDate: project.start ?? null,
      endDate: project.end ?? null,
      description: project.description ?? null,
      // A logo for the projects followed most.
      icon: project.favorite ? initialsFile(project.label, project.color ?? '#228be6') : null,
    });
    refs.projects.set(project.key, created.id);
    if (project.contributors?.length) await setProjectContributors(created.id, peopleIds(refs, project.contributors));
    if (project.favorite) await setProjectFavorite(created.id, true);
  }
  for (const milestone of space.milestones) {
    refs.milestones.set(milestone.key, (await createMilestone({ projectId: idOf(refs.projects, milestone.project, 'projet'), label: milestone.label, description: milestone.description ?? null, dueDate: milestone.due })).id);
  }
  for (const sprint of space.sprints) {
    refs.sprints.set(sprint.key, (await createSprint(idOf(refs.projects, sprint.project, 'projet'), { label: sprint.label, goal: sprint.goal ?? null, startDate: sprint.start, endDate: sprint.end })).id);
  }
}

/**
 * Tasks (parents first): created with their labels, assignees, dates, milestone and sprints, closed when done or
 * cancelled, with their comments and dependencies.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
async function loadTasks(space: DemoWorkspace, refs: Refs): Promise<void> {
  const cancelled = new Set(space.labels.statuses.filter((status) => status.category === 'CANCELLED').map((status) => status.label));
  for (const task of space.tasks) {
    const created = await taskFactory.create({
      label: task.label,
      description: task.description ?? null,
      projectId: idOf(refs.projects, task.project, 'projet'),
      // A sub-task of the story gives all its fields: it inherits none.
      ...(task.parent && { parentId: idOf(refs.tasks, task.parent, 'tâche'), inheritedFields: [] }),
      statusId: idOf(refs.labels.statuses, task.status, 'statut'),
      priorityId: task.priority ? idOf(refs.labels.priorities, task.priority, 'priorité') : null,
      typeId: task.type ? idOf(refs.labels.types, task.type, 'type') : null,
      categoryIds: (task.categories ?? []).map((category) => idOf(refs.labels.taskCategories, category, 'catégorie de tâche')),
      assigneeIds: peopleIds(refs, task.assignees),
      effort: task.effort ?? null,
      startDate: task.start ?? null,
      endDate: task.end ?? null,
      deadline: task.deadline ?? null,
      milestoneId: task.milestone ? idOf(refs.milestones, task.milestone, 'jalon') : null,
      sprintIds: (task.sprints ?? []).map((sprint) => idOf(refs.sprints, sprint, 'sprint')),
    });
    refs.tasks.set(task.key, created.id);
    const comments: string[] = [];
    for (const comment of task.comments ?? []) comments.push((await addComment('TASK', created.id, comment.body)).id);
    refs.comments.set(task.key, comments);
    for (const blocker of task.blockedBy ?? []) await addTaskBlock(idOf(refs.tasks, blocker, 'tâche'), created.id);
    if (task.closedOn) await setTasksClosed([created.id], true, false, cancelled.has(task.status) ? 'NOT_PLANNED' : 'COMPLETED');
  }
}

/**
 * Schedules of the calendar: their weekly cases, their days off and their days with other hours.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled; the kinds made).
 * @returns {Promise<void>}
 */
async function loadSchedules(space: DemoWorkspace, refs: Refs): Promise<void> {
  /**
   * Hours of a day as stored: some ranges.
   * @param {[string, string][]} ranges Ranges.
   * @returns {{ allDay: boolean, ranges: { start: string, end: string }[] }} Times.
   */
  const times = (ranges: [string, string][]) => ({ allDay: false, ranges: ranges.map(([start, end]) => ({ start, end })) });
  for (const schedule of space.schedules) {
    const created = await workScheduleFactory.create({
      label: schedule.label,
      startDate: schedule.start,
      endDate: null,
      typeId: schedule.kind ? idOf(refs.scheduleKinds, schedule.kind, 'type de créneau') : null,
      cases: schedule.cases.map((item) => ({ start: null, rule: rule({ weekdays: item.weekdays, interval: item.every ?? 1 }), times: times(item.ranges) })),
      exceptions: [
        ...(schedule.off ?? []).map((period) => ({ date: period.from, to: period.to, kind: 'NONE' as const, reason: period.reason, cases: [] })),
        ...(schedule.changed ?? []).map((day) => ({ date: day.day, kind: 'MOVED' as const, reason: day.reason, cases: [{ start: null, rule: rule({ frequency: 'DAILY' }), times: times(day.ranges) }] })),
      ],
    });
    refs.schedules.set(schedule.key, created.id);
  }
}

/**
 * Fields of an event of the story, as the service takes them.
 * @param {DemoEvent} event Event.
 * @param {Refs} refs References.
 * @returns {CalendarEventInput} Input.
 */
function eventInput(event: DemoEvent, refs: Refs) {
  const place = event.place ? idOf(refs.places, event.place, 'lieu') : null;
  return calendarEventFactory.build({
    label: event.label,
    description: event.description ?? null,
    location: place?.address ?? event.location ?? null,
    locationLat: place?.lat ?? null,
    locationLon: place?.lon ?? null,
    travelBefore: event.travelBefore,
    travelAfter: event.travelAfter,
    links: event.links ?? [],
    allDay: !event.from,
    startDate: event.start,
    startTime: event.from ?? null,
    endDate: event.end ?? event.start,
    endTime: event.to ?? null,
    recurrence: event.rule ?? null,
    reminders: event.reminders ?? [],
    projectId: event.project ? idOf(refs.projects, event.project, 'projet') : null,
    calendarId: idOf(refs.calendars, event.calendar, 'calendrier'),
    categoryIds: event.categories.map((category) => idOf(refs.calendarCategories, category, 'catégorie d’agenda')),
    contributorIds: peopleIds(refs, event.contributors),
    relationIds: (event.relations ?? []).map((relation) => idOf(refs.relations, relation, 'relation')),
    taskIds: (event.tasks ?? []).map((task) => idOf(refs.tasks, task, 'tâche')),
  });
}

/**
 * Events of the calendar: their occurrences deleted written from their list, an occurrence moved, one called off,
 * one postponed.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
async function loadEvents(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const event of space.events) {
    const input = eventInput(event, refs);
    const { id } = await calendarEventFactory.create(input, { transient: { written: (event.skipped ?? []).map((date) => ({ date, kind: 'NONE' as const })) } });
    refs.events.set(event.key, id);
    if (event.moved) {
      const { day, from, to, label, occurrence } = event.moved;
      await updateCalendarEvent(id, { ...input, label, startDate: day, startTime: from, endDate: day, endTime: to }, 'THIS', occurrence);
    }
    if (event.calledOff) await setEventCalledOff(id, 'ALL', null, true);
    if (event.postponedTo) await postponeCalendarEvent(id, null, { ...input, startDate: event.postponedTo, endDate: event.postponedTo });
  }
}

/**
 * Time spent, added by hand once over: on a project, its tasks, an occurrence of an event, a routine.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References.
 * @returns {Promise<void>}
 */
async function loadTimes(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const time of space.times) {
    await timeEntryFactory.create({
      projectId: time.project ? idOf(refs.projects, time.project, 'projet') : null,
      taskIds: (time.tasks ?? []).map((task) => idOf(refs.tasks, task, 'tâche')),
      routineIds: time.routine ? [idOf(refs.routines, time.routine, 'routine')] : [],
      events: time.event ? [{ eventId: idOf(refs.events, time.event.key, 'évènement'), occurrenceDate: time.event.occurrence }] : [],
      description: time.description,
      startedAt: parisInstant(time.day, time.at),
      duration: time.minutes * 60,
    });
  }
}

/**
 * Moments of the story as a routine holds them.
 * @param {readonly DemoMoment[]} moments Moments.
 * @returns {{ fromTime: string, dueTime: string, optional: boolean }[]} Moments.
 */
const slots = (moments: readonly DemoMoment[]) => moments.map((moment) => ({ fromTime: moment.from, dueTime: moment.to, optional: moment.optional ?? false }));

/** Fields of the « quand » a sub-routine takes from its parent. */
const TIMING: NonNullable<RoutineInput['inheritedFields']> = ['START_DATE', 'RECURRENCE', 'CASES', 'MOMENTS', 'EXCEPTIONS'];

/**
 * Routines (parents first): their rule or cases and moments, their days off (occurrences « supprimées »), place,
 * project, people, dependencies.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled; the categories made).
 * @returns {Promise<void>}
 */
async function loadRoutines(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const routine of space.routines) {
    const place = routine.place ? idOf(refs.places, routine.place, 'lieu') : null;
    const created = await routineFactory.create({
      label: routine.label,
      description: routine.description ?? null,
      categoryIds: (routine.categories ?? []).map((category) => idOf(refs.routineCategories, category, 'catégorie de routine')),
      parentId: routine.parent ? idOf(refs.routines, routine.parent, 'routine') : null,
      startDate: routine.start,
      recurrence: routine.rule,
      ...(routine.inheritsTiming
        ? { inheritedFields: TIMING }
        : {
            moments: slots(routine.moments ?? []),
            cases: (routine.cases ?? []).map((item) => ({ recurrence: item.rule, slots: slots(item.moments) })),
            exceptions: (routine.skipped ?? []).map((date) => ({ date, kind: 'NONE' as const, times: null })),
          }),
      location: place?.address ?? null,
      locationLat: place?.lat ?? null,
      locationLon: place?.lon ?? null,
      travelBefore: routine.travelBefore,
      travelAfter: routine.travelAfter,
      reminders: routine.reminders ?? [],
      projectId: routine.project ? idOf(refs.projects, routine.project, 'projet') : null,
      assigneeIds: peopleIds(refs, routine.assignees),
      requiredIds: (routine.requires ?? []).map((key) => idOf(refs.routines, key, 'routine')),
    });
    refs.routines.set(routine.key, created.id);
  }
}

/**
 * Ticks of the routines over the last three weeks, by their service: each moment of each occurrence at an hour of its
 * window (a few forgotten, the optional ones one day out of two; one with time spent on it, ticked when that time ends), never for a parent (its sub-routines are ticked),
 * never after now; today, only the moments already begun.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References.
 * @param {string} today Today.
 * @param {Date} now Now.
 * @returns {Promise<void>}
 */
async function tickRoutines(space: DemoWorkspace, refs: Refs, today: string, now: Date): Promise<void> {
  const parents = new Set(space.routines.flatMap((routine) => (routine.parent ? [routine.parent] : [])));
  const schedules = await loadScheduleContext();
  // Ends of the times spent on the routines (minutes of the day), by routine and day.
  const timedEnds = new Map<string, number[]>();
  for (const time of space.times.filter((item) => item.routine)) {
    const key = occurrenceKey(time.routine!, time.day);
    timedEnds.set(key, [...(timedEnds.get(key) ?? []), timeToMinutes(time.at) + time.minutes]);
  }
  for (const [index, routine] of space.routines.entries()) {
    if (parents.has(routine.key)) continue;
    const id = idOf(refs.routines, routine.key, 'routine');
    const stored = await prisma.routine.findUniqueOrThrow({ where: { id }, include: { checks: LATEST_CHECKS } });
    const from = routine.start > addDays(today, -21) ? routine.start : addDays(today, -21);
    // Archived: ticked until the day before.
    const to = routine.archivedOn ? addDays(routine.archivedOn, -1) : today;
    for (const [day, date] of occurrencesBetween(stored, from, to, schedules).entries()) {
      for (const [slot, moment] of slotsOf(stored, date, schedules).entries()) {
        const start = moment.fromTime ? timeToMinutes(moment.fromTime) : 10 * 60;
        const length = moment.fromTime && moment.dueTime ? timeToMinutes(moment.dueTime) - start : 60;
        // Time spent on it in this moment: ticked when that time ends.
        const timed = timedEnds.get(occurrenceKey(routine.key, date))?.find((end) => start < end && end <= start + length);
        // Else one moment out of seven forgotten, an optional one done one day out of two, the others within their window
        // (without one, in the morning).
        if (timed === undefined && ((day * 3 + slot + index) % 7 === 0 || (moment.optional && day % 2 === 1))) continue;
        const minutes = timed ?? start + ((day * 13 + slot * 7) % Math.max(length, 1));
        const doneAt = parisAt(date, Math.floor(minutes / 60), minutes % 60);
        if (doneAt.getTime() > now.getTime()) continue;
        await setRoutineDone(id, true, date, slot, doneAt);
      }
    }
  }
}

/**
 * Alarms, of a task of the story or alone.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References.
 * @returns {Promise<void>}
 */
async function loadAlarms(space: DemoWorkspace, refs: Refs): Promise<void> {
  for (const alarm of space.alarms) {
    await alarmFactory.create({
      label: alarm.label,
      note: alarm.note ?? null,
      type: alarm.type,
      // Its repetition in the common form (none: it rings once).
      recurrence: alarm.rule ?? null,
      startDate: alarm.start,
      time: alarm.time,
      minutes: alarm.minutes ?? null,
      taskId: alarm.task ? idOf(refs.tasks, alarm.task, 'tâche') : null,
      projectId: alarm.project ? idOf(refs.projects, alarm.project, 'projet') : null,
      enabled: alarm.enabled ?? true,
    });
  }
}

/**
 * Settings of the treasury of a workspace of the story, by their services: accounts, categories (parents first),
 * payment methods, counterparties.
 * @param {DemoWorkspace} space Workspace.
 * @returns {Promise<TreasurySettings>} Settings.
 */
export async function loadTreasurySettings(space: DemoWorkspace): Promise<TreasurySettings> {
  const accounts = new Map<string, string>();
  for (const account of space.treasury.accounts) accounts.set(account.key, (await createAccount({ label: account.label, openingBalance: account.opening, openingDate: account.openedOn })).id);
  const { ids, category } = treasuryCategoryMaker();
  for (const item of space.treasury.categories) await category(item.label, item.parent);
  const methods = new Map<string, string>();
  for (const method of space.treasury.methods) methods.set(method.label, (await createPaymentMethod(method)).id);
  const counterparties = new Map<string, string>();
  for (const name of space.treasury.counterparties) counterparties.set(name, (await createCounterparty({ name, note: null })).id);
  return { accounts, categoryIds: (label) => (ids.has(label) ? [ids.get(label)!] : []), methods, counterparties };
}

/** Settings of the treasury a workspace's loader made: accounts, categories, payment methods, counterparties. */
export interface TreasurySettings {
  accounts: Map<string, string>;
  /** Category of a label, as a set (empty when unknown). */
  categoryIds: (label: string) => string[];
  methods: Map<string, string>;
  counterparties: Map<string, string>;
}

/**
 * Contexts of spending with their periods, movements (monthly forecasts realized on their past days, split ones,
 * linked ones) and budgets.
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @param {TreasurySettings} settings Settings of the treasury.
 * @param {string} today Today.
 * @param {Map<string, string>} [documents] Documents of the library supporting lines, by key. Optional. Default = none.
 * @returns {Promise<Map<string, string>>} Movements of the story by key.
 */
export async function loadTreasury(space: DemoWorkspace, refs: Refs, settings: TreasurySettings, today: string, documents: Map<string, string> = new Map()): Promise<Map<string, string>> {
  for (const context of space.contexts) {
    const { id } = await saveContext(null, { label: context.label, color: context.color });
    refs.contexts.set(context.key, id);
    for (const period of context.periods) await contextPeriod(id, period.from, period.to, period.label);
  }
  const entries = new Map<string, string>();
  for (const entry of space.entries) {
    const categoryIds = settings.categoryIds(entry.category);
    const recurrence = entry.monthly ? rule({ frequency: 'MONTHLY', interval: entry.monthly, monthlyMode: 'DAY' }) : null;
    const created = await createEntry({
      ...EMPTY_ENTRY,
      accountId: idOf(settings.accounts, entry.account, 'compte'),
      status: entry.status,
      date: entry.date,
      label: entry.label,
      amount: entry.amount,
      categoryIds,
      methodId: entry.method ? idOf(settings.methods, entry.method, 'moyen de paiement') : null,
      counterpartyId: entry.counterparty ? idOf(settings.counterparties, entry.counterparty, 'tiers') : null,
      clientId: entry.client ? idOf(refs.clients, entry.client, 'client') : null,
      projectId: entry.project ? idOf(refs.projects, entry.project, 'projet') : null,
      recurrence,
      linkedEntryIds: entry.linkedTo ? [idOf(entries, entry.linkedTo, 'mouvement')] : [],
      lines: (entry.lines ?? []).map((line) => ({
        label: line.label ?? null,
        mode: line.percent ? ('PERCENT' as const) : ('AMOUNT' as const),
        value: line.value,
        memberId: line.member ? (peopleIds(refs, [line.member])[0] ?? null) : null,
        relationId: line.relation ? idOf(refs.relations, line.relation, 'relation') : null,
        loan: line.loan ?? false,
        contextId: line.context ? idOf(refs.contexts, line.context, 'contexte') : null,
        categoryIds,
        libraryDocumentIds: (line.documents ?? []).map((key) => idOf(documents, key, 'document')),
      })),
    });
    if (entry.key) entries.set(entry.key, created.id);
    // A monthly forecast is realized on each of its days gone by.
    if (recurrence) for (const day of occurrenceDates(recurrence, entry.date, entry.date, addDays(today, -1))) await realizeForecast(created.id, day, { date: day, amount: entry.amount });
  }
  for (const budget of space.budgets) {
    const categoryIds = settings.categoryIds(budget.category);
    if (!categoryIds.length) throw new Error(`Données de démo : catégorie « ${budget.category} » inconnue.`);
    await createBudget({
      month: monthOfDay(budget.from),
      categoryIds,
      // Money in expected: positive; money out allowed: negative.
      amount: budget.direction === 'IN' ? budget.amount : -budget.amount,
      memberId: budget.member ? (peopleIds(refs, [budget.member])[0] ?? null) : null,
      relationId: budget.relation ? idOf(refs.relations, budget.relation, 'relation') : null,
      contextId: budget.context ? idOf(refs.contexts, budget.context, 'contexte') : null,
      repeatEvery: budget.repeatEvery,
      repeatUntil: null,
    });
  }
  return entries;
}

/**
 * What both workspaces hold, in the order their checks need: labels, people, projects, tasks, schedules, events,
 * time, routines and their ticks, alarms. The clients, calendars, kinds of schedules and categories of routines and of
 * the agenda are made before by the workspace's loader (`refs`).
 * @param {DemoWorkspace} space Workspace.
 * @param {Refs} refs References (filled).
 * @param {object} context Context.
 * @param {{ id: string, username: string } | null} context.user App user.
 * @param {string} context.today Today.
 * @param {Date} context.now Now.
 * @param {(refs: Refs) => Promise<void>} context.beforeProjects Made once the people are: clients, calendars, kinds, categories.
 * @returns {Promise<void>}
 */
export async function loadWorkspace(
  space: DemoWorkspace,
  refs: Refs,
  { user, today, now, beforeProjects }: { user: { id: string; username: string } | null; today: string; now: Date; beforeProjects: (refs: Refs) => Promise<void> },
): Promise<void> {
  await loadLabels(space, refs);
  await loadPeople(space, refs, user);
  await beforeProjects(refs);
  await loadProjects(space, refs);
  await loadTasks(space, refs);
  await loadSchedules(space, refs);
  await loadEvents(space, refs);
  await loadRoutines(space, refs);
  await loadTimes(space, refs);
  await tickRoutines(space, refs, today, now);
  await loadAlarms(space, refs);
}

/**
 * Ends the story of a workspace once everything is made: closed tasks archived, archived projects, clients and
 * routines, then the dates of what happened before today (`rebuildHistory`).
 * @param {DemoWorkspace & Partial<DemoPro>} space Workspace.
 * @param {Refs} refs References.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
export async function settleWorkspace(space: DemoWorkspace & Partial<DemoPro>, refs: Refs, today: string): Promise<void> {
  for (const task of space.tasks.filter((item) => item.archived)) await setTaskArchived(idOf(refs.tasks, task.key, 'tâche'), true);
  for (const project of space.projects.filter((item) => item.archivedOn)) await setProjectArchived(idOf(refs.projects, project.key, 'projet'), true);
  for (const client of (space.clients ?? []).filter((item) => item.archivedOn)) await setClientArchived(idOf(refs.clients, client.key, 'client'), true);
  const archivedRoutines = space.routines.filter((routine) => routine.archivedOn).map((routine) => idOf(refs.routines, routine.key, 'routine'));
  if (archivedRoutines.length) await bulkSetRoutinesArchived(archivedRoutines, true);
  await rebuildHistory(space, refs, today);
}
