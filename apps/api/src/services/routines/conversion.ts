import { usableAmong } from '../categories/usable';
import { forgetFilterValues } from '../workspaces/saved-filters';
import { type EffectiveTask, conversionLoss, momentsOfTaskDuration, taskDurationOfMoments, DAILY_RECURRENCE, daysBetween, formatOptionalDay, normalizedReminders, parseDay, parseOptionalDay, readDeadTimes, readReminders, readSlotCondition, readTaskHours, sumOf, type ConversionLoss, type RoutineOpens, alarmTarget, routinesRingPage } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { Prisma } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { findActive } from '../core/archive';
import { moveComments } from '../core/comments';
import { toJson } from '../core/json';
import { readLinks } from '../core/links';
import { categoryIdsOf, contributorIdsOf, linkedIds, linkRows, relationIdsOf } from '../core/relations';
import { LINKED_DOCUMENTS_SELECT } from '../projects/linked-documents';
import { nextPositionIn } from '../core/ordering';
import { linkEventsOnTheirDay } from '../calendar/occurrence-rows';
import { moveConvertedLists } from '../shopping/lists';
import { forgetGithubItems, refuseGithubDrafts } from '../github/links';
import { TASK_PEOPLE_LINKS } from '../tasks/tasks';
import { createTaskFromRoutine, deleteTaskMadeRoutine } from '../tasks/converted-tasks';
import { giveSubjectTime } from '../tasks/time-entries';
import { linkEventsToTask } from '../calendar/calendar-events';
import { effectiveTasks } from '../tasks/task-inheritance';
import { effectiveRoutineOf, loadRoutineInheritance } from './routine-inheritance';
import { parisToday } from '../../today';
import { linkedSavedCountdowns } from '../tasks/saved-countdowns';
import { moveCountdowns } from '../tasks/countdowns';
import { automated } from '../tasks/task-automation-engine';
import { firstOccurrence, occurrenceOn, occurrencesOf, placeLegacyRoutineComments, ROUTINE_LINKS, slotsOf } from './routines';
import { assertTimingReadable, LATEST_CHECKS, loadScheduleContext, storedCases, storedCondition, storedMoments, type RoutineTiming } from './routine-occurrences';

/** Largest « Ouverture » of a routine before its due day, in days (`routineOpensSchema`, mode BEFORE). */
const MAX_OPENS_BEFORE = 366;

/**
 * Refuses a conversion until its losses are confirmed: CONFIRMATION_REQUIRED, extension `lost` (what is
 * lost, by kind), even when nothing is (the item itself is replaced by another one: texts linking to it lose it).
 * @param {ConversionLoss} lost What the conversion loses.
 * @param {boolean} confirm Confirmed.
 * @param {string} message Message of the question.
 * @returns {void}
 */
function assertConversionConfirmed(lost: ConversionLoss, confirm: boolean, message: string): void {
  if (!confirm) throw clientError('CONFIRMATION_REQUIRED', message, { lost });
}

/**
 * Columns of a task its inheritance gives, as it goes (its dates aside).
 * @param {EffectiveTask} task Effective task.
 * @returns {object} Columns.
 */
const pickInherited = (task: EffectiveTask) => ({
  projectId: task.projectId,
  priorityId: task.priorityId,
  milestoneId: task.milestoneId,
  slotCondition: task.slotCondition as Prisma.JsonValue,
  hours: task.hours as Prisma.JsonValue,
  location: task.location,
  locationLat: task.locationLat,
  locationLon: task.locationLon,
});

/**
 * Turns a task into a routine, in one transaction: a new routine, the task deleted. It keeps the label,
 * description, project, priority (as it goes), type, assignees, beneficiaries, categories usable for the routines, links, documents, place, slot condition, « Durée » (that of its
 * one moment) and reminders « À HH:MM »; its times, lists and checklist move to the routine; its comments go to the first occurrence; its one-off events become events
 * of that day of the routine. Its « Échéance » (as it goes: its own, its parent's, its milestone's or its first sprint's) is the due day of the first
 * occurrence (none: its « Ouverture », else today), its « Ouverture » the routine's « Ouverture » when it differs. It
 * repeats every day (chosen afterwards in its panel). A closed task (« Fermée », cancelled included) ticks that first
 * occurrence, each of its times of the day, when it closed (not when it is still to come: not late either). Refused for an archived task or one with sub-tasks. What it loses
 * (number, status, categories not usable for the routines, milestone, sprints, GitHub item, effort, dates, links with tasks, shopping
 * lists, alarms' link, recurring events, parent) is asked first (`confirm`).
 * @param {string} id Task id.
 * @param {boolean} confirm Losses confirmed (false: CONFIRMATION_REQUIRED with them, nothing changed).
 * @returns {Promise<string>} Id of the routine.
 */
export const convertTaskToRoutine = automated(async function convertTaskToRoutine(id: string, confirm: boolean): Promise<string> {
  await findActive(prisma.task, id, 'Tâche');
  if (await prisma.task.count({ where: { parentId: id } })) {
    throw clientError('BAD_USER_INPUT', 'Une tâche qui a des sous-tâches ne devient pas une routine : déplacez ou supprimez d’abord ses sous-tâches.');
  }
  const stored = await prisma.task.findUniqueOrThrow({
    where: { id },
    include: {
      ...TASK_PEOPLE_LINKS,
      blocking: { select: { blockedId: true } },
      blockedBy: { select: { blockerId: true } },
      relationsA: { select: { taskBId: true } },
      relationsB: { select: { taskAId: true } },
      checklists: { select: { id: true, items: { where: { checkedAt: { not: null } }, select: { id: true }, take: 1 } }, orderBy: { createdAt: 'asc' } },
      calendarEvents: { select: { event: { select: { id: true, startDate: true, recurrence: true } } } },
      alarms: { select: { id: true } },
      shoppingLists: { select: { shoppingListId: true } },
      ...LINKED_DOCUMENTS_SELECT,
    },
  });
  // What it goes by, its inherited fields from its parent: the routine, without parent, keeps them.
  const goesBy = (await effectiveTasks([id])).get(id)!;
  const task = {
    ...stored,
    ...pickInherited(goesBy),
    assignees: goesBy.assigneeIds.map((contributorId) => ({ contributorId })),
    beneficiaries: goesBy.beneficiaryIds.map((contributorId) => ({ contributorId })),
    beneficiaryRelations: goesBy.beneficiaryRelationIds.map((relationId) => ({ relationId })),
  };
  const oneOff = task.calendarEvents.map((link) => link.event).filter((event) => event.recurrence === null);
  const keptCategories = await usableAmong('ROUTINES', categoryIdsOf(task.categories));
  const flag = (value: unknown) => (value === null || value === undefined ? 0 : 1);
  const lost = conversionLoss({
    number: flag(task.number),
    status: flag(task.statusId),
    // Its categories not usable for the routines (the others stay).
    categories: task.categories.length - keptCategories.length,
    milestone: flag(task.milestoneId),
    sprints: task.sprints.length,
    // An issue is closed, a draft deleted.
    github: task.githubItemId && task.githubContentType !== 'DRAFT_ISSUE' ? 1 : 0,
    githubDraft: task.githubItemId && task.githubContentType === 'DRAFT_ISSUE' ? 1 : 0,
    effort: flag(task.effort),
    dates: task.startDate || task.endDate ? 1 : 0,
    taskLinks: sumOf([task.blocking, task.blockedBy, task.relationsA, task.relationsB], (links) => links.length),
    shoppingLists: task.shoppingLists.length,
    alarms: task.alarms.length,
    events: task.calendarEvents.length - oneOff.length,
    // A task has a single checklist: any other one goes (counted when started: one item ticked).
    checklists: task.checklists.slice(1).filter((item) => item.items.length > 0).length,
    // A routine has no « Horaires » of its own: its moments and its slot condition say when it is done.
    hours: readTaskHours(task.hours).cases.length ? 1 : 0,
    parent: flag(task.parentId),
  });
  assertConversionConfirmed(lost, confirm, 'Transformer la tâche en routine lui fait perdre ce qu’une routine n’a pas : confirmez pour continuer.');

  // « Échéance » = due day of the first occurrence; « Ouverture » = its days before, when it differs.
  const { minDate, deadline } = goesBy;
  const due = deadline ?? minDate ?? parisToday();
  const opens: RoutineOpens | null = minDate && deadline && minDate < deadline ? { mode: 'BEFORE', unit: 'DAYS', days: Math.min(MAX_OPENS_BEFORE, daysBetween(minDate, deadline)) } : null;
  // Opened N days before: every N + 1 days, the next one opening after its due day (the limits of its « Ouverture »).
  const recurrence = opens ? { ...DAILY_RECURRENCE, interval: opens.days + 1 } : DAILY_RECURRENCE;
  const timing: RoutineTiming = {
    startDate: parseDay(due),
    recurrence: recurrence as unknown as Prisma.JsonValue,
    cases: [],
    exceptions: [],
    fromTime: null,
    dueTime: null,
    scheduleIds: [],
    excludedScheduleIds: [],
    moments: [],
    slotCondition: task.slotCondition,
    opensOn: opens,
  };
  // Its condition may leave the first days without any moment: the first occurrence scheduled.
  const schedules = await loadScheduleContext();
  const first = firstOccurrence(timing, schedules) ?? due;
  const firstDate = parseDay(first);
  // Closed: its first occurrence done (each of its times of the day), not to show late; one to come is not ticked.
  const ticked = task.closedAt && first <= parisToday() ? Math.max(1, slotsOf(timing, first, schedules).length) : 0;
  const position = await nextPositionIn('routine');

  // One transaction: its GitHub item leaves the board (as for a deleted task) once it is committed, never if it fails.
  return inTransaction(async () => {
    await forgetGithubItems([id]);
    const routine = await prisma.routine.create({
      data: {
        label: task.label,
        description: task.description,
        startDate: timing.startDate,
        recurrence: toJson(recurrence),
        slotCondition: readSlotCondition(task.slotCondition) ? toJson(task.slotCondition) : Prisma.DbNull,
        // « N jours avant » the « Échéance » of the task stay so: counted from the due day of the routine.
        reminders: toJson(normalizedReminders(readReminders(task.reminders).map((reminder) => (reminder.days ? { ...reminder, anchor: 'end' as const } : reminder)))),
        deadTimes: toJson(readDeadTimes(task.deadTimes)),
        savedCountdowns: await linkedSavedCountdowns('TASK', id),
        opensOn: opens ? toJson(opens) : Prisma.DbNull,
        // Its « Durée »: that of the one moment of the routine (any time).
        moments: toJson(momentsOfTaskDuration(task.duration)),
        location: task.location,
        locationLat: task.locationLat,
        locationLon: task.locationLon,
        links: toJson(readLinks(task.links)),
        projectId: task.projectId,
        // A draft stays one, on its own (it has no parent).
        draft: task.draft,
        // Kept as values already there (even archived).
        priorityId: task.priorityId,
        typeId: task.typeId,
        position,
        // Already on the task: kept, as a value already there (even archived, or no longer of the project).
        assignees: linkRows('contributorId', contributorIdsOf(task.assignees)),
        beneficiaries: linkRows('contributorId', contributorIdsOf(task.beneficiaries)),
        beneficiaryRelations: linkRows('relationId', relationIdsOf(task.beneficiaryRelations)),
        // Its categories usable for the routines (even archived: values already there).
        categories: linkRows('categoryId', keptCategories),
        // Its documents stay linked (its project, hence its tree, is the same).
        libraryDocuments: { connect: task.libraryDocuments },
        projectResources: linkRows('resourceId', linkedIds(task.projectResources, 'resourceId')),
      },
    });
    if (ticked) await prisma.routineCheck.createMany({ data: Array.from({ length: ticked }, (_, slot) => ({ routineId: routine.id, date: firstDate, slot, doneAt: task.closedAt ?? undefined })) });
    // Its times go to the routine (`giveSubjectTime`, of the times).
    await giveSubjectTime({ taskId: id }, { routineId: routine.id });
    await moveComments({ taskId: id }, 'ROUTINE', routine.id, firstDate);
    const [checklist] = task.checklists;
    await moveConvertedLists({ taskId: id }, { routineId: routine.id }, checklist && { id: checklist.id, occurrenceDate: firstDate });
    // A one-off event: the routine of that day done during it.
    await linkEventsOnTheirDay(routine.id, oneOff);
    // Its timers follow it, on its first occurrence.
    const ring = routinesRingPage();
    await moveCountdowns({ taskId: id }, { routineId: routine.id, occurrenceDate: firstDate, path: ring.path, linkLabel: ring.label });
    // Alarms stay, without their task (as they stay without their project).
    await deleteTaskMadeRoutine(id);
    return routine.id;
  });
});

/**
 * Turns a routine into a task, in one transaction: a new task, the routine deleted. It keeps the label,
 * description, project, priority (as it goes), type, assignees, beneficiaries, categories usable for the tasks, links, documents, place, slot condition, « Durée » (of its
 * moment when it has only one) and reminders « À HH:MM »; its times and lists move to the task; the comments, checklist and events of its current occurrence (else the next, else the
 * first) go to the task, its « Échéance » that occurrence's due day and its « Ouverture » its first day when it
 * differs; it gets the first status « À faire » (not archived; none without any). Refused for an archived routine or
 * one with sub-routines. What it loses (repetition, ticks, reminders « avant », links with routines, categories not usable for
 * the tasks, time to spend, travel, the comments, checklists and events of the other occurrences, its links with
 * shopping lists (the lists stay), parent) is asked first (`confirm`).
 * @param {string} id Routine id.
 * @param {boolean} confirm Losses confirmed (false: CONFIRMATION_REQUIRED with them, nothing changed).
 * @returns {Promise<string>} Id of the task.
 */
export const convertRoutineToTask = automated(async function convertRoutineToTask(id: string, confirm: boolean): Promise<string> {
  await findActive(prisma.routine, id, 'Routine');
  if (await prisma.routine.count({ where: { parentId: id } })) {
    throw clientError('BAD_USER_INPUT', 'Une routine qui a des sous-routines ne devient pas une tâche : déplacez ou supprimez d’abord ses sous-routines.');
  }
  // One transaction from here: a conversion refused (CONFIRMATION_REQUIRED) or failing writes nothing, the comments
  // placed below included.
  return inTransaction(async () => {
    // Comments written before they were on occurrences: placed first, to follow theirs.
    await placeLegacyRoutineComments([id]);
    const stored = await prisma.routine.findUniqueOrThrow({
      where: { id },
      include: {
        ...ROUTINE_LINKS,
        requiredBy: { select: { routineId: true } },
        comments: { select: { id: true, occurrenceDate: true } },
        checklists: { select: { id: true, occurrenceDate: true, items: { where: { checkedAt: { not: null } }, select: { id: true }, take: 1 } } },
        eventLinks: { select: { eventId: true, date: true } },
        // Its links with shopping lists go with it (the lists stay).
        _count: { select: { checks: true, shoppingListLinks: true } },
        // Its latest ticks, as its panel reads them: of two occurrences due the same day, the same one is current.
        checks: LATEST_CHECKS,
      },
    });
    // What it goes by, its inherited fields from its parent: the task, without parent, keeps them.
    const goesBy = effectiveRoutineOf(await loadRoutineInheritance(), id)!.routine;
    const { assigneeIds: _a, beneficiaryIds: _b, beneficiaryRelationIds: _r, categoryIds: _c, ...columns } = goesBy;
    const routine = {
      ...stored,
      ...columns,
      assignees: goesBy.assigneeIds.map((contributorId) => ({ contributorId })),
      beneficiaries: goesBy.beneficiaryIds.map((contributorId) => ({ contributorId })),
      beneficiaryRelations: goesBy.beneficiaryRelationIds.map((relationId) => ({ relationId })),
      categories: goesBy.categoryIds.map((categoryId) => ({ categoryId })),
    };
    // What it goes by becomes the task: a part of its « quand » unreadable would be left out.
    assertTimingReadable(routine);
    // Its occurrence of now, as its panel shows it.
    const schedules = await loadScheduleContext();
    const { current, next } = occurrencesOf(routine, undefined, schedules);
    const occurrence = current ?? next ?? firstOccurrence(routine, schedules);
    const span = occurrence ? occurrenceOn(routine, occurrence, schedules) : undefined;
    const opening = span && span.start < span.end ? span.start : null;
    const onOccurrence = (date: Date | null) => occurrence !== null && formatOptionalDay(date) === occurrence;
    const comments = routine.comments.filter((comment) => onOccurrence(comment.occurrenceDate));
    const checklist = routine.checklists.find((item) => onOccurrence(item.occurrenceDate));
    const eventIds = [...new Set(routine.eventLinks.filter((link) => onOccurrence(link.date)).map((link) => link.eventId))];
    const reminders = readReminders(routine.reminders);
    const keptCategories = await usableAmong('TASKS', goesBy.categoryIds);
    const lost = conversionLoss({
      repetition: 1,
      checks: routine._count.checks,
      beforeReminders: reminders.filter((reminder) => reminder.at === null).length,
      routineLinks: sumOf([routine.requires, routine.requiredBy, routine.relationsA, routine.relationsB], (links) => links.length),
      // Its categories not usable for the tasks (the others stay).
      categories: routine.categories.length - keptCategories.length,
      travel: routine.travelBefore || routine.travelAfter ? 1 : 0,
      comments: routine.comments.length - comments.length,
      // Those of the other occurrences go (counted when started: one item ticked).
      checklists: routine.checklists.filter((item) => item !== checklist && item.items.length > 0).length,
      events: routine.eventLinks.filter((link) => !onOccurrence(link.date)).length,
      shoppingLists: routine._count.shoppingListLinks,
      parent: routine.parentId === null ? 0 : 1,
    });
    assertConversionConfirmed(lost, confirm, 'Transformer la routine en tâche lui fait perdre ce qu’une tâche n’a pas : confirmez pour continuer.');

    const condition = storedCondition(routine);
    const cases = storedCases(routine);
    // A draft stays one, on its own (it has no parent): never in a project tree linked to GitHub.
    if (routine.draft) await refuseGithubDrafts([routine.projectId]);
    const task = await createTaskFromRoutine({
      label: routine.label,
      description: routine.description,
      projectId: routine.projectId,
      draft: routine.draft,
      // Kept as values already there (even archived).
      priorityId: routine.priorityId,
      typeId: routine.typeId,
      slotCondition: condition ? toJson(condition) : Prisma.DbNull,
      // The « Durée » of its moment when it has only one (of its rule, or of all its cases).
      duration: taskDurationOfMoments(cases.length ? cases.flatMap((item) => item.slots) : storedMoments(routine)),
      // A task counts them from its due day: those of the routine lose their anchor (from its opening day or its due day).
      reminders: toJson(reminders.flatMap(({ anchor: _anchor, ...reminder }) => (reminder.at !== null ? [reminder] : []))),
      deadTimes: toJson(readDeadTimes(routine.deadTimes)),
      savedCountdowns: await linkedSavedCountdowns('ROUTINE', id),
      minDate: parseOptionalDay(opening),
      deadline: parseOptionalDay(span?.end ?? occurrence),
      location: routine.location,
      locationLat: routine.locationLat,
      locationLon: routine.locationLon,
      links: toJson(readLinks(routine.links)),
      // Already on the routine: kept, as a value already there (even archived, or no longer of the project).
      assignees: linkRows('contributorId', contributorIdsOf(routine.assignees)),
      beneficiaries: linkRows('contributorId', contributorIdsOf(routine.beneficiaries)),
      beneficiaryRelations: linkRows('relationId', relationIdsOf(routine.beneficiaryRelations)),
      // Its categories usable for the tasks (even archived: values already there).
      categories: linkRows('categoryId', keptCategories),
      // Its documents stay linked (its project, hence its tree, is the same).
      libraryDocuments: { connect: routine.libraryDocuments },
      projectResources: linkRows('resourceId', linkedIds(routine.projectResources, 'resourceId')),
    });
    // Its times and the events of its occurrence go to the task, by the services of their domain.
    await giveSubjectTime({ routineId: id }, { taskId: task.id });
    await linkEventsToTask(task.id, eventIds);
    if (comments.length) await moveComments({ id: { in: comments.map((comment) => comment.id) } }, 'TASK', task.id, null);
    await moveConvertedLists({ routineId: id }, { taskId: task.id }, checklist && { id: checklist.id, occurrenceDate: null });
    // Its timers follow it, their ring linking to the task as an alarm of the task does (« Site #12 Maquette »).
    const project = task.projectId ? await prisma.project.findUnique({ where: { id: task.projectId }, select: { id: true, label: true } }) : null;
    // The task is given: its link is always found.
    const ring = alarmTarget({ taskId: task.id, projectId: null }, () => task, () => project ?? undefined)!;
    await moveCountdowns({ routineId: id }, { taskId: task.id, occurrenceDate: null, path: ring.to, linkLabel: ring.label });
    await prisma.routine.delete({ where: { id } });
    await forgetFilterValues([id]);
    return task.id;
  });
});
