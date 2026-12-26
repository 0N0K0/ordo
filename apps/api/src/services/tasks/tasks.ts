import { changedList, sameInheritedValue, readTaskHours, marksInherited, dateSchema, TASK_INHERITABLE_FIELDS, type EffectiveTask, type TaskInheritableField, deadTimesSchema, storedDeadTimes, effortSchema, roundNumber, taskDurationSchema, groupBy, itemLinksSchema, normalizedReminders, taskRemindersSchema, locationPointFields, markdownSchema, optionalText, parseOptionalDay, reaches, readSlotCondition, slotConditionSchema, taskHoursSchema, type TaskCloseReason, type TaskInput as SharedTaskInput, taskFieldsGiven, taskLabelSchema, taskLinksLostSchema, type TaskLinksLost, NO_TASK_LINKS_LOST, subtaskProjects, mergeTaskLinksLost, TREE_LOOP_MESSAGE, LINK_LOOP_MESSAGE, subtreeOf, mapById, lineageOf, GITHUB_ISSUE_DRAFT_MESSAGE } from '@ordo/shared';
import { forgetFilterValues } from '../workspaces/saved-filters';
import { z } from 'zod';
import { inTransaction, prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import { assertBeneficiaries } from '../core/beneficiaries';
import { atPosition, BY_POSITION, moveBefore, nextPositionIn } from '../core/ordering';
import { Prisma, type Task } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput, rethrowTimeout } from '../../graphql/errors';
import { assertProjectContributors, attachAssignees } from '../people/contributors';
import { forgetGithubItems, githubItemsLeaving, isGithubIssue } from '../github/links';
import { assertParentAllows, draftsAlongAgain, draftsOffTheirParent, draftTree, NOT_DRAFT, refuseDraftsArchived, type DraftWrites } from '../core/drafts';
import { refuseTimeSpent, releaseSubjectTime } from './time-entries';
import { assertAllExist, assertExists, findOrNotFound } from '../core/lookup';
import { assertNoneArchived, type ArchivableModel, assertActive, refuseArchivedTreeItem, archiveTree, BULK_ARCHIVE_TIMEOUT_ERROR, type CascadeRows, findActive, archivedRows, type ArchiveWrites } from '../core/archive';
import { deleteTreeItems, subtreeIds, topmostIds, type TreeItemRows } from '../core/trees';
import { assertDateRange } from '../core/date-range';
import { CATEGORY_ID, categoryIdsOf, changedLinkRows, connectIds, CONTRIBUTOR_ID, contributorIdsOf, linkedIds, linkRows, orderedPair, RELATION_ID, relationIdsOf, relinkRows, replaceLinkedRow } from '../core/relations';
import { patchGives } from '../core/patch';
import { inProjectTree, loadProjectRootOf as loadRootOf, outsideMovedTree } from '../projects/project-tree';
import { checkLinkedDocuments, LINKED_RESOURCES_WITH_PROJECT, outOfTree, resourcesWithProject } from '../projects/linked-documents';
import { toJson } from '../core/json';
import { copiedTaskValues } from './task-copy';
import { storedLocation } from '../core/geo';
import { assertConditionSchedules, conditionReplaced, type ConditionReference } from '../calendar/slot-conditions';
import { assertHoursApart, taskHoursData } from './task-hours';
import { adoptedTaskFields, assertHoursNotBoundByParent, changedTaskInheritance, clearedTaskData, effectiveTasks, freezeTaskInheritance, frozenTaskWrites, inheritEqualTaskValues, tasksOffParentProject } from './task-inheritance';
import { undoOnFailure } from '../core/undo';
import { automated, registerTaskAutomationWrites } from './task-automation-engine';
import { PERSON_WORDS } from '../people/members';

/** Writes of the tasks archived or restored, made drafts or active in cascade (`archiveTree`, `draftTree`). */
export const TASK_CASCADE_ROWS: CascadeRows<Task> = {
  writeMany: (where, data) => prisma.task.updateMany({ where, data }),
  writeOne: (id, data) => prisma.task.update({ where: { id }, data }),
};

/**
 * Checks that a project exists and is active.
 * @param {string} projectId Project id.
 * @returns {Promise<void>}
 */
async function assertProject(projectId: string): Promise<void> {
  await assertActive(prisma.project, projectId, 'Projet', { field: 'projectId', missingField: 'projectId' });
}

/**
 * Checks that a task can become the parent of another one (same tree, no cycle).
 * @param {string} parentId Parent candidate.
 * @param {string | null} projectId Project of the child (none: the parent has none either).
 * @param {string | null} childId Child task, or null for a new task.
 * @param {'user' | 'undo' | 'sync'} [by='user'] Who gives it: a user; an undo giving back the parent the task had (an
 * archived one accepted, an active task under a draft refused); the GitHub sync writing the parent of the issue (an
 * archived one or a draft accepted). Optional.
 * @param {boolean} [draft=false] The child is a draft (an active one is refused under a draft). Optional.
 * @returns {Promise<void>}
 */
export async function assertParent(parentId: string, projectId: string | null, childId: string | null, by: 'user' | 'undo' | 'sync' = 'user', draft = false): Promise<void> {
  const parent = await orNotFound(prisma.task.findUnique({ where: { id: parentId }, select: { projectId: true, archivedAt: true, draft: true, parentId: true } }), 'Tâche parente', 'parentId');
  if (by === 'user') await refuseArchivedTreeItem(prisma.task, parent, 'parentId');
  if (by !== 'sync') await assertParentAllows('task', parentId, draft, { field: 'parentId' });
  const rootOf = await loadRootOf();
  if (rootOf(parent.projectId) !== rootOf(projectId)) {
    throw fieldError('parentId', projectId ? 'La tâche parente doit appartenir au même projet ou à l’un de ses sous-projets.' : 'La tâche parente doit aussi être sans projet.');
  }
  if (childId && (parentId === childId || (await subtreeIds('task', childId, false)).includes(parentId))) {
    throw fieldError('parentId', TREE_LOOP_MESSAGE);
  }
}

/**
 * Checks that two tasks can be linked: both active, in the same project tree.
 * @param {string} taskId First task.
 * @param {string} otherId Second task.
 * @param {boolean} [restoring=false] Undo giving back a link the tasks had: archived ones accepted. Optional.
 * @returns {Promise<void>}
 */
async function assertSameTree(taskId: string, otherId: string, restoring = false): Promise<void> {
  if (taskId === otherId) throw clientError('BAD_USER_INPUT', 'Une tâche ne peut pas être liée à elle-même.');
  const tasks = await prisma.task.findMany({ where: { id: { in: [taskId, otherId] } }, select: { projectId: true } });
  if (tasks.length !== 2) throw notFound('Tâche');
  if (!restoring) await assertNoneArchived('task', [taskId, otherId]);
  const rootOf = await loadRootOf();
  if (rootOf(tasks[0].projectId) !== rootOf(tasks[1].projectId)) {
    throw clientError('BAD_USER_INPUT', 'Les deux tâches doivent appartenir au même projet ou à ses sous-projets (ou être toutes deux sans projet).');
  }
}

/**
 * Checks that a milestone can be used by a task of a project: it belongs to the same project tree.
 * @param {string} milestoneId Milestone.
 * @param {string} projectId Project of the task.
 * @returns {Promise<void>}
 */
async function assertMilestone(milestoneId: string, projectId: string | null): Promise<void> {
  if (!projectId) throw fieldError('milestoneId', 'Une tâche sans projet n’a pas de jalon.');
  const milestone = await orNotFound(prisma.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true } }), 'Jalon', 'milestoneId');
  const rootOf = await loadRootOf();
  if (rootOf(milestone.projectId) !== rootOf(projectId)) {
    throw fieldError('milestoneId', 'Le jalon doit appartenir au projet de la tâche ou à son arborescence.');
  }
}

/**
 * Checks that sprints can be used by a task of a project: they belong to the same project tree.
 * @param {string[]} sprintIds Sprints.
 * @param {string} projectId Project of the task.
 * @returns {Promise<void>}
 */
async function assertSprints(sprintIds: string[], projectId: string | null): Promise<void> {
  if (sprintIds.length === 0) return;
  if (!projectId) throw fieldError('sprintIds', 'Une tâche sans projet n’est dans aucun sprint.');
  const sprints = await prisma.sprint.findMany({ where: { id: { in: sprintIds } }, select: { projectId: true } });
  if (sprints.length !== new Set(sprintIds).size) throw notFound('Sprint', 'sprintIds');
  const rootOf = await loadRootOf();
  if (sprints.some((sprint) => rootOf(sprint.projectId) !== rootOf(projectId))) {
    throw fieldError('sprintIds', 'Les sprints doivent appartenir au projet de la tâche ou à son arborescence.');
  }
}

/**
 * Checks that every referenced label and contributor exists.
 * @param {object} refs References.
 * @returns {Promise<void>}
 */
async function assertReferences(refs: {
  statusId?: string | null;
  priorityId?: string | null;
  typeId?: string | null;
  assigneeIds?: string[] | null;
  categoryIds?: string[] | null;
  beneficiaryIds?: string[] | null;
  beneficiaryRelationIds?: string[] | null;
}): Promise<void> {
  // Archived beneficiaries are refused with the other values (ACTIVE_REFS).
  await assertBeneficiaries({ contributorIds: refs.beneficiaryIds, relationIds: refs.beneficiaryRelationIds }, { keep: 'all' });
  await assertExists(prisma.taskStatus, refs.statusId, 'Statut');
  await assertExists(prisma.taskPriority, refs.priorityId, 'Priorité');
  await assertExists(prisma.taskType, refs.typeId, 'Type');
  await assertAllExist(prisma.contributor, refs.assigneeIds, PERSON_WORDS.assignee, { field: 'assigneeIds' });
  await assertAllExist(prisma.category, refs.categoryIds, 'Catégorie');
}

/** Values of a task that can be archived (an archived one stays on the tasks having it, but is not given anew). */
interface ActiveRefs {
  statusId?: string | null;
  priorityId?: string | null;
  typeId?: string | null;
  milestoneId?: string | null;
  sprintIds?: readonly string[] | null;
  assigneeIds?: readonly string[] | null;
  beneficiaryIds?: readonly string[] | null;
  beneficiaryRelationIds?: readonly string[] | null;
  categoryIds?: readonly string[] | null;
}

/** Values that tasks already have (of several tasks: all of theirs). */
type CurrentRefs = { [K in keyof ActiveRefs]?: string | readonly string[] | null };

/** Model and field of the error of each value of `ActiveRefs` (the categories apart: `usableCategoryIds`). */
const ACTIVE_REFS: { [K in Exclude<keyof ActiveRefs, 'categoryIds'>]-?: [ArchivableModel, string] } = {
  statusId: ['taskStatus', 'statusId'],
  priorityId: ['taskPriority', 'priorityId'],
  typeId: ['taskType', 'typeId'],
  milestoneId: ['milestone', 'milestoneId'],
  sprintIds: ['sprint', 'sprintIds'],
  assigneeIds: ['contributor', 'assigneeIds'],
  beneficiaryIds: ['contributor', 'beneficiaryIds'],
  beneficiaryRelationIds: ['treasuryRelation', 'beneficiaryIds'],
};

/**
 * Refuses archived values newly given to tasks (field error « Élément archivé… »), and categories not usable for the
 * tasks; those they already have stay valid.
 * @param {ActiveRefs} refs Values given.
 * @param {CurrentRefs} [current] Values the tasks already have (several tasks: all of theirs). Optional. Default = none (a new task).
 * @param {boolean} [restoring] Undo giving back values the tasks had: archived ones accepted. Optional. Default = false.
 * @returns {Promise<void>}
 */
async function assertActiveRefs(refs: ActiveRefs, current: CurrentRefs = {}, restoring = false): Promise<void> {
  if (restoring) return;
  const ids = (value: string | readonly string[] | null | undefined): string[] => (typeof value === 'string' ? [value] : [...(value ?? [])]);
  for (const key of Object.keys(ACTIVE_REFS) as (keyof typeof ACTIVE_REFS)[]) {
    const [model, field] = ACTIVE_REFS[key];
    await assertNoneArchived(model, ids(refs[key]), { keep: ids(current[key]), field });
  }
  // Categories: neither archived nor unusable for the tasks.
  await usableCategoryIds('TASKS', ids(refs.categoryIds), { keep: ids(current.categoryIds), field: 'categoryIds' });
}

/**
 * Fields of a task sent to create or change it, its slot condition as GraphQL gives it (JSON, checked by the schema),
 * and its inheritance (shared `TaskInput`): `inheritedFields` (creation: the fields it inherits; omitted,
 * with a parent: every field the input leaves out), `inherit` / `clear` (update: fields made inherited, fields emptied
 * on purpose; a field given a value becomes its own).
 */
export type TaskInput = Omit<SharedTaskInput, 'slotCondition' | 'hours'> & {
  slotCondition?: unknown;
  hours?: unknown;
};

const detailsSchema = z.object({
  label: taskLabelSchema.optional(),
  description: markdownSchema.optional(),
  // Stored with 5 decimals at most, as every number that is not whole.
  effort: effortSchema.transform((effort) => (effort === null ? null : roundNumber(effort))).optional(),
  duration: taskDurationSchema.optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  deadline: dateSchema.optional(),
  minDate: dateSchema.optional(),
  slotCondition: slotConditionSchema.nullable().optional(),
  hours: taskHoursSchema.nullable().optional(),
  location: optionalText().optional(),
  ...locationPointFields,
  links: itemLinksSchema.nullable().optional(),
  reminders: taskRemindersSchema.nullable().optional(),
  deadTimes: deadTimesSchema.nullable().optional(),
});

/** Days of a task checked against the days sent. */
interface TaskDays {
  startDate: Date | null;
  endDate: Date | null;
  minDate: Date | null;
  deadline: Date | null;
  /** « Horaires » as saved (their rules saved out of the limits of their durations stay). Optional. */
  hours?: unknown;
}

/**
 * Checks the order of the « Ouverture » and the « Échéance » of a task on its own days once changed (the days sent
 * merged with those it has): the « Échéance » does not come before the « Ouverture » (« deadline » error). A day it
 * inherits or emptied on purpose is not compared (the days it goes by may come from its parent, milestone, project or
 * sprint).
 * @param {{ minDate?: string | null, deadline?: string | null }} changes Days sent (YYYY-MM-DD; null clears, undefined keeps).
 * @param {TaskDays} [current] Days it has. Optional. Default = a new task.
 * @param {readonly string[]} [notOwn] Fields it inherits or that are emptied (« MIN_DATE », « DEADLINE »). Optional. Default = none.
 * @returns {void}
 */
function assertOwnDays(changes: { minDate?: string | null; deadline?: string | null }, current?: TaskDays, notOwn: readonly string[] = []): void {
  const off = new Set(notOwn);
  assertDateRange(
    { startDate: off.has('MIN_DATE') ? null : changes.minDate, endDate: off.has('DEADLINE') ? null : changes.deadline },
    current && { startDate: current.minDate, endDate: current.deadline },
    'deadline',
  );
}

/**
 * Validates the scalar fields of a task (undefined: unchanged, null: cleared).
 * @param {TaskInput} input Raw input.
 * @param {{ startDate: Date | null, endDate: Date | null }} [current] Current dates on update. Optional.
 * @returns {object} Prisma data.
 */
function parseDetails(input: TaskInput, current?: TaskDays, notOwn: readonly string[] = []) {
  assertHoursApart(input.hours);
  const details = parseInput(detailsSchema, {
    label: input.label ?? undefined,
    description: input.description,
    effort: input.effort,
    duration: input.duration,
    startDate: input.startDate,
    endDate: input.endDate,
    deadline: input.deadline,
    minDate: input.minDate,
    slotCondition: input.slotCondition as z.input<typeof slotConditionSchema> | null | undefined,
    hours: input.hours as z.input<typeof taskHoursSchema> | null | undefined,
    location: input.location,
    locationLat: input.locationLat ?? null,
    locationLon: input.locationLon ?? null,
    links: input.links,
    reminders: input.reminders,
    deadTimes: input.deadTimes,
  });
  assertDateRange(details, current);
  assertOwnDays(details, current, [...notOwn, ...(input.clear ?? [])]);
  return {
    label: details.label,
    description: details.description,
    effort: details.effort,
    duration: details.duration,
    startDate: parseOptionalDay(details.startDate),
    endDate: parseOptionalDay(details.endDate),
    deadline: parseOptionalDay(details.deadline),
    minDate: parseOptionalDay(details.minDate),
    // An empty group is no condition (any time).
    slotCondition: details.slotCondition === undefined ? undefined : details.slotCondition?.children.length ? toJson(details.slotCondition) : Prisma.DbNull,
    // Inherited: its own exceptions only (`taskHoursData`).
    hours: taskHoursData(details.hours, current?.hours, notOwn.includes('HOURS')),
    // A location changed replaces its point too (none: unknown).
    ...(details.location !== undefined && storedLocation({ location: details.location, locationLat: details.locationLat, locationLon: details.locationLon })),
    links: details.links === undefined ? undefined : toJson(details.links ?? []),
    reminders: details.reminders === undefined ? undefined : toJson(normalizedReminders(details.reminders ?? [])),
    deadTimes: details.deadTimes === undefined ? undefined : toJson(storedDeadTimes(details.deadTimes ?? [])),
  };
}

/**
 * Input of a task without the values of the fields it inherits (they are its parent's; its project is set apart).
 * @param {readonly TaskInheritableField[]} fields Fields inherited.
 * @returns {Partial<TaskInput>} Values left out.
 */
function inheritedInput(fields: readonly TaskInheritableField[]): Partial<TaskInput> {
  const has = (field: TaskInheritableField) => fields.includes(field);
  return {
    ...(has('ASSIGNEES') && { assigneeIds: undefined }),
    ...(has('BENEFICIARIES') && { beneficiaryIds: undefined, beneficiaryRelationIds: undefined }),
    ...(has('SLOT_CONDITION') && { slotCondition: undefined }),
    ...(has('HOURS') && { hours: undefined }),
    ...(has('MIN_DATE') && { minDate: undefined }),
    ...(has('DEADLINE') && { deadline: undefined }),
    ...(has('LOCATION') && { location: undefined, locationLat: undefined, locationLon: undefined }),
    ...(has('PRIORITY') && { priorityId: undefined }),
    ...(has('MILESTONE') && { milestoneId: undefined }),
  };
}

/**
 * Moves the tasks given that inherit their project into their parent's (a project inherited is stored too), each with
 * its sub-tasks.
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<void>}
 */
export async function followParentProjects(ids: readonly string[]): Promise<void> {
  for (const task of await tasksOffParentProject(ids)) await moveTaskTrees([task.id], task.projectId);
}

/**
 * Creates a task at the end of the list, active or a draft (checked the same; an active one is refused under a draft).
 * @param {TaskInput & { label: string }} given Task input (no project: a task of none, without number; under a parent, `inheritedFields` omitted: it inherits every field left out).
 * @param {boolean} [draft=false] Created as a draft. Optional.
 * @returns {Promise<Task>} Created task.
 */
export const createTask = automated(async function createTask(given: TaskInput & { label: string }, draft: boolean = false): Promise<Task> {
  if (!given.label?.trim()) throw fieldError('label', 'Le libellé est requis.');
  // Under a parent: the fields it inherits, their values not taken; its project, that of its parent.
  const own = taskFieldsGiven(given);
  const listed = given.inheritedFields ? new Set<string>(given.inheritedFields) : null;
  const inheritedFields = given.parentId ? TASK_INHERITABLE_FIELDS.filter((field) => (listed ? listed.has(field) : !own.includes(field))) : [];
  const inherits = (field: TaskInheritableField) => inheritedFields.includes(field);
  const input = { ...given, ...inheritedInput(inheritedFields) };
  const details = parseDetails(input, undefined, inheritedFields);
  await assertConditionSchedules([readSlotCondition(input.slotCondition)], []);
  const parentProject = input.parentId && inherits('PROJECT') ? (await orNotFound(prisma.task.findUnique({ where: { id: input.parentId }, select: { projectId: true } }), 'Tâche parente', 'parentId')).projectId : null;
  const projectId = inherits('PROJECT') ? parentProject : (input.projectId ?? null);
  if (projectId && !inherits('PROJECT')) await assertProject(projectId);
  await assertReferences(input);
  await assertActiveRefs(input);
  if (input.parentId) await assertParent(input.parentId, projectId, null, 'user', draft);
  if (input.milestoneId) await assertMilestone(input.milestoneId, projectId);
  if (input.sprintIds) await assertSprints(input.sprintIds, projectId);
  await assertProjectContributors(projectId, input.assigneeIds ?? [], [], 'assigneeIds');
  const projectResourceIds = await checkLinkedDocuments(input, { projectId });

  const task = await prisma.task.create({
    data: {
      ...details,
      label: details.label!,
      projectId,
      inheritedFields,
      statusId: input.statusId ?? null,
      priorityId: input.priorityId ?? null,
      typeId: input.typeId ?? null,
      parentId: input.parentId ?? null,
      milestoneId: input.milestoneId ?? null,
      draft,
      position: await nextPositionIn('task'),
      sprints: linkRows('sprintId', input.sprintIds ?? []),
      assignees: linkRows('contributorId', input.assigneeIds ?? []),
      beneficiaries: linkRows('contributorId', input.beneficiaryIds ?? []),
      beneficiaryRelations: linkRows('relationId', input.beneficiaryRelationIds ?? []),
      categories: linkRows('categoryId', input.categoryIds ?? []),
      libraryDocuments: { connect: connectIds(input.libraryDocumentIds ?? []) },
      projectResources: linkRows('resourceId', projectResourceIds ?? []),
    },
  });
  // A sub-task given its parent's values: those fields inherited.
  if (task.parentId && (await inheritEqualTaskValues([task.id])).has(task.id)) return prisma.task.findUniqueOrThrow({ where: { id: task.id } });
  return task;
});

/**
 * Fields of a task that no rule of the tasks watches nor follows (`TASK_AUTOMATION_FIELDS`, the values inherited
 * included), none of them inherited (`TASK_INHERITABLE_FIELDS`: a change of those may change what the task and its
 * sub-tasks inherit, it waits for the other writes): a change of these alone triggers none, and writes neither its
 * inherited fields nor those of other tasks.
 */
const RULE_BLIND_TASK_INPUTS = new Set<keyof TaskInput>(['label', 'description', 'links', 'duration', 'libraryDocumentIds', 'projectResourceIds', 'reminders', 'deadTimes']);

/**
 * Whether a change of a task may change what the rules of the tasks watch: one field given out of `RULE_BLIND_TASK_INPUTS`.
 * @param {string} _id Task.
 * @param {TaskInput} input Changes.
 * @param {boolean} [_restoring] Undo (whatever it is). Optional.
 * @param {boolean} [_draftByCascade] Draft along with its parent given back (whatever it is). Optional.
 * @returns {boolean} It may.
 */
const watchedByRules = (_id: string, input: TaskInput, _restoring?: boolean, _draftByCascade?: boolean): boolean => (Object.keys(input) as (keyof TaskInput)[]).some((field) => input[field] !== undefined && !RULE_BLIND_TASK_INPUTS.has(field));

/**
 * Whether a change of a task may change its list of inherited fields (`touchesInheritance`): read then written again,
 * such a save waits for the other writes of the workspace.
 * @param {string} _id Task.
 * @param {TaskInput} input Changes.
 * @param {boolean} [_restoring] Undo (whatever it is). Optional.
 * @param {boolean} [_draftByCascade] Draft along with its parent given back (whatever it is). Optional.
 * @returns {boolean} It may.
 */
const changesInheritance = (_id: string, input: TaskInput, _restoring?: boolean, _draftByCascade?: boolean): boolean => touchesInheritance(input);

/**
 * Updates a task (not an archived one: restore it first). The project is changed with `bulkTransferTasks`.
 * @param {string} id Task id.
 * @param {TaskInput} input Changes; undefined leaves a field unchanged, null clears it.
 * @param {boolean} [restoring] Undo giving back values the task had: archived values, an archived parent and the task archived since accepted (only those checks are skipped; an active task given back under a draft is refused). Optional. Default = false.
 * @param {boolean} [draftByCascade] Undo only: it was a draft along with the parent it is given back under, and is so again when both still are drafts (`draftsAlongAgain`). Optional. Default = false.
 * @returns {Promise<Task>} Updated task.
 */
export const updateTask = automated(async function updateTask(id: string, input: TaskInput, restoring: boolean = false, draftByCascade: boolean = false): Promise<Task> {
  const found = restoring ? await findOrNotFound(prisma.task, id, 'Tâche') : await findActive(prisma.task, id, 'Tâche');
  // Made top-level: what it inherited becomes its own (checked as such), put back if the change is refused.
  const saved =
    input.parentId === null && found.parentId
      ? await undoOnFailure(async () => savedTask(await prisma.task.findUniqueOrThrow({ where: { id } }), input, restoring), await freezeTaskInheritance([id]))
      : await savedTask(found, input, restoring);
  if (!restoring || !draftByCascade) return saved;
  // Given back under the parent it was a draft along with: so again.
  await draftsAlongAgain(TASK_CASCADE_ROWS, [id]);
  return prisma.task.findUniqueOrThrow({ where: { id } });
}, { watched: watchedByRules, inTurn: changesInheritance });

/** Ids of the people, categories and sprints of a task, as its writes check and copy them. */
export const TASK_PEOPLE_LINKS = {
  assignees: CONTRIBUTOR_ID,
  beneficiaries: CONTRIBUTOR_ID,
  beneficiaryRelations: RELATION_ID,
  categories: CATEGORY_ID,
  sprints: { select: { sprintId: true } },
} as const;

/**
 * Checks and saves the changes of a task (`updateTask`).
 * @param {Task} task Task as it is (made top-level: its inheritance already made its own).
 * @param {TaskInput} input Changes; undefined leaves a field unchanged, null clears it.
 * @param {boolean} restoring Undo: archived values given back accepted.
 * @returns {Promise<Task>} Updated task.
 */
async function savedTask(task: Task, input: TaskInput, restoring: boolean): Promise<Task> {
  const { id } = task;
  const parentId = input.parentId === undefined ? task.parentId : input.parentId;
  // Placed under a parent after the fact: its empty fields inherit, as at its creation.
  const adopted = parentId && !task.parentId ? await adoptedTaskFields(id, input) : [];
  const inheritedFields = changedTaskInheritance(task.inheritedFields, { inherit: [...(input.inherit ?? []), ...adopted.filter((field) => !input.clear?.includes(field))], clear: input.clear, input, hasParent: parentId !== null });
  const details = parseDetails(input, task, inheritedFields);
  // Inheriting its « Horaires »: its own exceptions given never on a day one of its parent covers.
  if (details.hours !== undefined && inheritedFields.includes('HOURS') && input.hours && !restoring) await assertHoursNotBoundByParent({ parentId }, task.hours, readTaskHours(input.hours));
  // Archived schedules: no longer chosen, those already in its condition stay.
  if (input.slotCondition !== undefined) await assertConditionSchedules([readSlotCondition(input.slotCondition)], [readSlotCondition(task.slotCondition)]);
  await assertReferences(input);
  // Its people, categories, sprints and documents read only when the change gives one of those lists (those it keeps).
  const relinked = patchGives(input, ['sprintIds', 'assigneeIds', 'beneficiaryIds', 'beneficiaryRelationIds', 'categoryIds', 'projectResourceIds']);
  const links = relinked
    ? await prisma.task.findUnique({
        where: { id },
        select: { ...TASK_PEOPLE_LINKS, projectResources: { select: { resourceId: true } } },
      })
    : null;
  await assertActiveRefs(input, {
    ...task,
    sprintIds: linkedIds(links?.sprints, 'sprintId'),
    assigneeIds: contributorIdsOf(links?.assignees ?? []),
    beneficiaryIds: contributorIdsOf(links?.beneficiaries ?? []),
    beneficiaryRelationIds: relationIdsOf(links?.beneficiaryRelations ?? []),
    categoryIds: categoryIdsOf(links?.categories ?? []),
  }, restoring);
  if (input.parentId) await assertParent(input.parentId, task.projectId, id, restoring ? 'undo' : 'user', task.draft);
  if (input.milestoneId) await assertMilestone(input.milestoneId, task.projectId);
  if (input.sprintIds) await assertSprints(input.sprintIds, task.projectId);
  const previous = input.assigneeIds ? contributorIdsOf(await prisma.taskAssignee.findMany({ where: { taskId: id }, select: { contributorId: true } })) : [];
  if (input.assigneeIds) await assertProjectContributors(task.projectId, input.assigneeIds, previous, 'assigneeIds', restoring);
  // Its project changes only by a transfer (`moveTaskTrees`): those it has out of its tree stay until then.
  const projectResourceIds = await checkLinkedDocuments(input, { projectId: task.projectId, previous: linkedIds(links?.projectResources, 'resourceId') });

  const updated = await prisma.task.update({
    where: { id },
    data: {
      ...details,
      statusId: input.statusId,
      priorityId: input.priorityId,
      typeId: input.typeId,
      parentId: input.parentId,
      milestoneId: input.milestoneId,
      ...(input.sprintIds && { sprints: relinkRows('sprintId', input.sprintIds) }),
      ...(input.assigneeIds && { assignees: relinkRows('contributorId', input.assigneeIds) }),
      ...(input.beneficiaryIds && { beneficiaries: relinkRows('contributorId', input.beneficiaryIds) }),
      ...(input.beneficiaryRelationIds && { beneficiaryRelations: relinkRows('relationId', input.beneficiaryRelationIds) }),
      ...(input.categoryIds && { categories: relinkRows('categoryId', input.categoryIds) }),
      ...(input.libraryDocumentIds && { libraryDocuments: { set: connectIds(input.libraryDocumentIds) } }),
      ...(projectResourceIds && { projectResources: relinkRows('resourceId', projectResourceIds) }),
      // Emptied on purpose (« Vider »), whatever else is given.
      ...clearedTaskData(input.clear),
      // Written only when it changes: a save of another field never puts back the list it read (a save of an inherited
      // field made meanwhile keeps its own).
      ...(!sameInheritedValue(inheritedFields, task.inheritedFields) && { inheritedFields }),
    },
  });
  // Its project inherited again, or a new parent in another project of the tree: it moves to its parent's.
  const moved = inheritedFields.includes('PROJECT') && (await tasksOffParentProject([id])).length > 0;
  if (moved) await followParentProjects([id]);
  // A value now its parent's (or, for its sub-tasks, theirs): that field inherited.
  // Not for an undo: the values given back are written as they were.
  const equal = touchesInheritance(input) && !restoring ? await inheritEqualTaskValues([id]) : new Set<string>();
  // A draft along with a parent it leaves: a draft on its own.
  const ownDraft = task.draftByCascade && input.parentId !== undefined && input.parentId !== task.parentId;
  if (ownDraft) await draftsOffTheirParent(TASK_CASCADE_ROWS, [id]);
  return moved || ownDraft || equal.has(id) ? prisma.task.findUniqueOrThrow({ where: { id } }) : updated;
}

/**
 * Whether a change of a task may make a value equal to the one it (or a sub-task) would inherit: a field inheritable
 * given, inherited again or emptied, or its parent changed.
 * @param {{ parentId?: string | null, inherit?: readonly string[] | null, clear?: readonly string[] | null }} input Change.
 * @returns {boolean} It may.
 */
function touchesInheritance(input: TaskInput): boolean {
  return input.parentId !== undefined || taskFieldsGiven(input).length > 0 || Boolean(input.clear?.length) || Boolean(input.inherit?.length);
}

/**
 * Archives a task with its active sub-tasks, or restores it with the sub-tasks archived along (and its archived
 * ancestors, alone: their other sub-tasks archived along with them then stay archived on their own); restored under a
 * draft, as drafts along with it, never an issue on GitHub nor a task with time spent (`refuseRestoredAsDrafts`).
 * @param {string} id Task id.
 * @param {boolean} archived Target state.
 * @returns {Promise<Task>} Updated task.
 */
export const setTaskArchived = automated(async function setTaskArchived(id: string, archived: boolean): Promise<Task> {
  return archiveTree<Task>('task', TASK_CASCADE_ROWS, id, archived, 'Tâche', refuseRestoredAsDrafts);
});

/**
 * Refuses tasks restored as drafts under a draft (`archiveTree`) when one of them is never a draft: an issue on GitHub
 * (`GITHUB_ISSUE_DRAFT_MESSAGE`), or one with time spent (`TIME_SPENT_DRAFT_MESSAGE`). Its draft parent is made active
 * first.
 * @param {string[]} ids Tasks restored as drafts.
 * @returns {Promise<void>}
 */
async function refuseRestoredAsDrafts(ids: string[]): Promise<void> {
  const tasks = await prisma.task.findMany({ where: { id: { in: ids } }, select: { githubContentType: true, githubContentId: true } });
  if (tasks.some(isGithubIssue)) throw clientError('BAD_USER_INPUT', GITHUB_ISSUE_DRAFT_MESSAGE);
  await refuseTimeSpent('task', ids);
}

/**
 * Moves tasks with their sub-tasks to a project, where they take the next numbers (given by the database), or out of
 * any project (they lose their numbers, milestones and sprints). Leaving their GitHub board (out of any project, or to
 * a tree with another board or none), they lose their items. Links leaving the new tree are removed:
 * blocks and relations with the tasks left behind, the parent left behind (and, without the sub-tasks, the sub-tasks
 * left behind lose their moved parent), milestones and sprints of another tree. The assignees follow into the target
 * project. No archive check: the callers make theirs.
 * @param {string[]} rootIds Tasks moved (with the sub-tasks: none under another one).
 * @param {string | null} projectId Target project; null: none.
 * @param {boolean} [withSubtasks=true] Each task moves with its whole sub-tree; false: only the tasks given. Optional. Default = true.
 * @returns {Promise<TaskLinksLost>} Removed links (`undoTaskTransfer` puts them back).
 */
async function moveTaskTrees(rootIds: string[], projectId: string | null, withSubtasks = true): Promise<TaskLinksLost> {
  if (rootIds.length === 0) return NO_TASK_LINKS_LOST;
  const subtrees = withSubtasks ? (await Promise.all(rootIds.map((id) => subtreeIds('task', id, false)))).flat() : [];
  const moved = [...new Set([...rootIds, ...subtrees])];
  // Sub-tasks in another project than their parent: the undo puts each back in its own, level by level.
  const projects = withSubtasks ? subtaskProjects(await prisma.task.findMany({ where: { id: { in: moved } }, select: { id: true, parentId: true, projectId: true } }), rootIds) : [];
  const rootOf = await loadRootOf();
  const targetRoot = rootOf(projectId);

  // Tasks outside the moved set that end up in another tree lose their links with it.
  const others = await prisma.task.findMany({
    where: { id: { notIn: moved } },
    select: { id: true, projectId: true },
  });
  const outside = outsideMovedTree(rootOf, others, moved, projectId);
  // A parent and its sub-task on both sides of two trees: the sub-task loses its parent (moved task whose parent stays,
  // or, without the sub-tasks, sub-task left behind by its moved parent).
  const parented = await prisma.task.findMany({ where: { OR: [{ id: { in: moved } }, { parentId: { in: moved } }], parentId: { not: null } }, select: { id: true, parentId: true } });
  const movedSet = new Set(moved);
  const parentOutside = parented
    .filter(({ id, parentId }) => parentId !== null && (movedSet.has(id) ? outside.has(parentId) : outside.has(id) && movedSet.has(parentId)))
    .map((task) => task.id);
  const outsideIds = [...outside];
  // Those losing their parent keep, as their own, what they inherited (what they inherited is told back, for the undo).
  const parents = await prisma.task.findMany({ where: { id: { in: parentOutside } }, select: { id: true, parentId: true, inheritedFields: true, draftByCascade: true } });
  await freezeTaskInheritance(parentOutside);
  // Milestones of another tree cannot follow the moved tasks.
  const movedTasks = await prisma.task.findMany({
    where: { id: { in: moved }, milestoneId: { not: null } },
    select: { id: true, milestoneId: true, milestone: { select: { projectId: true } } },
  });
  const milestonesLost = movedTasks.filter((item) => item.milestone && rootOf(item.milestone.projectId) !== targetRoot);
  const losingMilestone = milestonesLost.map((item) => item.id);
  // Same for sprints: each task leaves those of another tree.
  const sprintTasks = await prisma.task.findMany({
    where: { id: { in: moved }, sprints: { some: {} } },
    select: { id: true, sprints: { select: { sprintId: true, sprint: { select: { projectId: true } } } } },
  });
  const losingSprints = sprintTasks
    .map((item) => ({ id: item.id, sprintIds: item.sprints.filter((link) => rootOf(link.sprint.projectId) !== targetRoot).map((link) => link.sprintId) }))
    .filter((item) => item.sprintIds.length > 0);
  // Same for the documents of projects: each task leaves those of another tree.
  const resourceTasks = await prisma.task.findMany({
    where: { id: { in: moved }, projectResources: { some: {} } },
    select: { id: true, projectResources: LINKED_RESOURCES_WITH_PROJECT },
  });
  const losingResources = resourceTasks
    .map((item) => ({ id: item.id, resourceIds: outOfTree(rootOf, projectId, resourcesWithProject(item.projectResources)) }))
    .filter((item) => item.resourceIds.length > 0);

  // Out of their board (out of any project, or into a tree with another board or none): their GitHub items go (the
  // link is through the project), once the move is written; a later sync of a board they come back to adds them again.
  const leavingBoard = await githubItemsLeaving(moved, projectId);
  const blocksWhere = {
    OR: [
      { blockerId: { in: moved }, blockedId: { in: outsideIds } },
      { blockedId: { in: moved }, blockerId: { in: outsideIds } },
    ],
  };
  const relationsWhere = {
    OR: [
      { taskAId: { in: moved }, taskBId: { in: outsideIds } },
      { taskBId: { in: moved }, taskAId: { in: outsideIds } },
    ],
  };
  const [blocks, relations] = await Promise.all([
    prisma.taskBlock.findMany({ where: blocksWhere, select: { blockerId: true, blockedId: true } }),
    prisma.taskRelation.findMany({ where: relationsWhere, select: { taskAId: true, taskBId: true } }),
  ]);
  await prisma.$transaction([
    prisma.taskBlock.deleteMany({ where: blocksWhere }),
    prisma.taskRelation.deleteMany({ where: relationsWhere }),
    // With the sub-tasks, a sub-task of a moved task is moved too; without them, those of another tree lose their parent.
    prisma.task.updateMany({ where: { id: { in: moved } }, data: { projectId } }),
    prisma.task.updateMany({ where: { id: { in: leavingBoard.ids } }, data: { githubItemId: null } }),
    prisma.task.updateMany({ where: { id: { in: parentOutside } }, data: { parentId: null } }),
    // A draft along with the parent it lost is a draft on its own.
    draftsOffTheirParent(TASK_CASCADE_ROWS, parentOutside),
    prisma.task.updateMany({ where: { id: { in: losingMilestone } }, data: { milestoneId: null } }),
    ...losingSprints.map((item) => prisma.task.update({ where: { id: item.id }, data: { sprints: changedLinkRows('sprintId', [], item.sprintIds) } })),
    ...losingResources.map((item) => prisma.task.update({ where: { id: item.id }, data: { projectResources: changedLinkRows('resourceId', [], item.resourceIds) } })),
  ]);
  leavingBoard.remove();
  // The assignees follow their tasks into the target project.
  const assignees = await prisma.taskAssignee.findMany({ where: { taskId: { in: moved } }, select: { contributorId: true } });
  if (projectId) await attachAssignees([{ projectId, contributorIds: [...new Set(contributorIdsOf(assignees))] }]);
  // A moved task whose parent stays, now in another project than it: that project is its own (the undo makes it
  // inherited again).
  const inheritedProjects: string[] = [];
  for (const task of await tasksOffParentProject(moved)) {
    const { inheritedFields } = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { inheritedFields: true } });
    await prisma.task.update({ where: { id: task.id }, data: { inheritedFields: inheritedFields.filter((field) => field !== 'PROJECT') } });
    inheritedProjects.push(task.id);
  }
  return {
    blocks,
    relations,
    parents: parents.flatMap(({ id, parentId, inheritedFields, draftByCascade }) => (parentId ? [{ id, parentId, inheritedFields: inheritedFields as TaskInheritableField[], draftByCascade }] : [])),
    milestones: milestonesLost.flatMap(({ id, milestoneId }) => (milestoneId ? [{ id, milestoneId }] : [])),
    sprints: losingSprints,
    resources: losingResources,
    projects,
    inheritedProjects,
  };
}

/**
 * Takes the tasks of projects about to be deleted out of any project, as a transfer out of any project does
 * (`moveTaskTrees`), archived ones included. Only their tasks leave: a sub-task stored in a project that stays keeps
 * it (number, milestone, sprints) and only loses its parent, now out of its tree.
 * @param {string[]} projectIds Projects deleted (a project and its sub-projects).
 * @returns {Promise<void>}
 */
export async function releaseProjectTasks(projectIds: string[]): Promise<void> {
  const tasks = await prisma.task.findMany({ where: { projectId: { in: projectIds } }, select: { id: true } });
  await moveTaskTrees(tasks.map((task) => task.id), null, false);
}

/** People, categories and sprints a cloned task (and each cloned sub-task) keeps. */
const CLONED_LINKS = {
  ...TASK_PEOPLE_LINKS,
  savedCountdowns: { select: { savedCountdownId: true } },
  libraryDocuments: { select: { id: true } },
  projectResources: LINKED_RESOURCES_WITH_PROJECT,
} as const;

/**
 * Duplicates a task not archived (every field, slot condition, assignees and links, but not comments), with the same label, optionally
 * with its sub-tasks not archived (their labels kept). A former link out of its project tree (kept until it moves) is not copied.
 * The copies inherit what their sources inherit, and a value equal to the one they would inherit (`inheritEqualTaskValues`).
 * @param {string} id Task id.
 * @param {boolean} includeSubtasks Whether to copy the sub-tree too.
 * @returns {Promise<Task>} Copy of the task, as created (its inherited list before the values equal to its parent's).
 */
export const duplicateTask = automated(async function duplicateTask(id: string, includeSubtasks: boolean): Promise<Task> {
  const include = {
    ...CLONED_LINKS,
    blocking: true,
    blockedBy: true,
    relationsA: true,
    relationsB: true,
  };
  const source = await orNotFound(prisma.task.findUnique({ where: { id }, include }), 'Tâche');
  // An archived task (or a draft under an archived one) is read only: restored first, then copied.
  await refuseArchivedTreeItem(prisma.task, source);
  const linked = [...source.blocking.map((link) => link.blockedId), ...source.blockedBy.map((link) => link.blockerId), ...source.relationsA.map((link) => link.taskBId), ...source.relationsB.map((link) => link.taskAId)];
  const projectOf = new Map((await prisma.task.findMany({ where: { id: { in: linked } }, select: { id: true, projectId: true } })).map((task) => [task.id, task.projectId]));
  const rootOf = await loadRootOf();
  const inTree = inProjectTree(rootOf, source.projectId, projectOf);

  const copies: string[] = [];
  const clone = await prisma.$transaction(async (tx) => {
    let position = await nextPositionIn('task', {}, tx);

    /**
     * Copies one task under a parent.
     * @param {string} label Label of the copy.
     * @param {object} task Source task with assignees.
     * @param {string | null} parentId Parent of the copy.
     * @returns {Promise<Task>} Copy.
     */
    const copy = (
      label: string,
      task: Prisma.TaskGetPayload<{ include: typeof CLONED_LINKS }>,
      parentId: string | null,
    ) =>
      tx.task.create({
        data: {
          label,
          ...copiedTaskValues(task),
          parentId,
          // The copy inherits what its source inherits (from the same parent, or from the copy of its parent); a value
          // equal to the one it would inherit is inherited once all are copied.
          inheritedFields: task.inheritedFields,
          milestoneId: task.milestoneId,
          // A copy of a draft is a draft (under the same parent, or under the copy of its parent).
          draft: task.draft,
          draftByCascade: task.draftByCascade,
          sprints: linkRows('sprintId', linkedIds(task.sprints, 'sprintId')),
          position: position++,
          assignees: linkRows('contributorId', contributorIdsOf(task.assignees)),
          beneficiaries: linkRows('contributorId', contributorIdsOf(task.beneficiaries)),
          beneficiaryRelations: linkRows('relationId', relationIdsOf(task.beneficiaryRelations)),
          categories: linkRows('categoryId', categoryIdsOf(task.categories)),
          savedCountdowns: linkRows('savedCountdownId', linkedIds(task.savedCountdowns, 'savedCountdownId')),
          libraryDocuments: { connect: task.libraryDocuments },
          // Those out of its project tree (kept until it moves) are not copied.
          projectResources: linkRows('resourceId', resourcesWithProject(task.projectResources).filter((resource) => !outOfTree(rootOf, task.projectId, [resource]).length).map(({ id }) => id)),
        },
      });

    const clone = await copy(source.label, source, source.parentId);
    copies.push(clone.id);
    // Former links out of its project tree (kept until it moves) are not copied: the copy obeys the rule.
    const blocking = source.blocking.map((link) => link.blockedId).filter(inTree);
    const blockedBy = source.blockedBy.map((link) => link.blockerId).filter(inTree);
    await tx.taskBlock.createMany({
      data: [...blocking.map((blockedId) => ({ blockerId: clone.id, blockedId })), ...blockedBy.map((blockerId) => ({ blockerId, blockedId: clone.id }))],
    });
    const related = [...source.relationsA.map((link) => link.taskBId), ...source.relationsB.map((link) => link.taskAId)].filter(inTree);
    await tx.taskRelation.createMany({
      data: related.map((other) => relationPair(clone.id, other)),
    });

    if (includeSubtasks) {
      const queue: { sourceId: string; cloneId: string }[] = [{ sourceId: source.id, cloneId: clone.id }];
      while (queue.length > 0) {
        const { sourceId, cloneId } = queue.shift()!;
        // Archived sub-tasks (and theirs) are not copied.
        const children = await tx.task.findMany({
          where: { parentId: sourceId, archivedAt: null },
          orderBy: BY_POSITION,
          include: CLONED_LINKS,
        });
        for (const child of children) {
          const childClone = await copy(child.label, child, cloneId);
          copies.push(childClone.id);
          queue.push({ sourceId: child.id, cloneId: childClone.id });
        }
      }
    }
    return clone;
  });
  // A value of a copy equal to its parent's (the parent of its source, or the copy of it): that field inherited (its
  // inherited list read again by the caller).
  await inheritEqualTaskValues(copies);
  return clone;
});

/**
 * Whether `from` reaches `to` by following "blocks" links.
 * @param {string} from Start task.
 * @param {string} to Target task.
 * @returns {Promise<boolean>} True when a path exists.
 */
async function blocksPath(from: string, to: string): Promise<boolean> {
  const blocked = groupBy(await prisma.taskBlock.findMany(), (link) => link.blockerId);
  return reaches((id) => (blocked.get(id) ?? []).map((link) => link.blockedId), [from], to);
}

/**
 * Records that a task blocks another one (cycles refused).
 * @param {string} blockerId Blocking task.
 * @param {string} blockedId Blocked task.
 * @param {boolean} [restoring=false] Undo giving back the link, or the GitHub sync writing the link of the issue: archived tasks accepted. Optional.
 * @returns {Promise<void>}
 */
export async function addTaskBlock(blockerId: string, blockedId: string, restoring = false): Promise<void> {
  await assertSameTree(blockerId, blockedId, restoring);
  if (await blocksPath(blockedId, blockerId)) {
    throw clientError('BAD_USER_INPUT', LINK_LOOP_MESSAGE);
  }
  await prisma.taskBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    create: { blockerId, blockedId },
    update: {},
  });
}

/**
 * Removes a "blocks" link (neither task archived, except for the GitHub sync).
 * @param {string} blockerId Blocking task.
 * @param {string} blockedId Blocked task.
 * @param {boolean} [restoring=false] The GitHub sync writing the links of the issue: archived tasks accepted. Optional.
 * @returns {Promise<void>}
 */
export async function removeTaskBlock(blockerId: string, blockedId: string, restoring = false): Promise<void> {
  if (!restoring) await assertNoneArchived('task', [blockerId, blockedId]);
  await prisma.taskBlock.deleteMany({ where: { blockerId, blockedId } });
}

/**
 * Orders a symmetric pair the way it is stored.
 * @param {string} a First task.
 * @param {string} b Second task.
 * @returns {{ taskAId: string, taskBId: string }} Stored pair.
 */
function relationPair(a: string, b: string) {
  const [taskAId, taskBId] = orderedPair(a, b);
  return { taskAId, taskBId };
}

/**
 * Records that two tasks are related.
 * @param {string} taskId First task.
 * @param {string} otherId Second task.
 * @param {boolean} [restoring=false] Undo giving back the link, or the GitHub sync writing the link of the issue: archived tasks accepted. Optional.
 * @returns {Promise<void>}
 */
export async function addTaskRelation(taskId: string, otherId: string, restoring = false): Promise<void> {
  await assertSameTree(taskId, otherId, restoring);
  const pair = relationPair(taskId, otherId);
  await prisma.taskRelation.upsert({ where: { taskAId_taskBId: pair }, create: pair, update: {} });
}

/**
 * Removes a "related to" link (neither task archived, except for the GitHub sync).
 * @param {string} taskId First task.
 * @param {string} otherId Second task.
 * @param {boolean} [restoring=false] The GitHub sync writing the links of the issue: archived tasks accepted. Optional.
 * @returns {Promise<void>}
 */
export async function removeTaskRelation(taskId: string, otherId: string, restoring = false): Promise<void> {
  if (!restoring) await assertNoneArchived('task', [taskId, otherId]);
  await prisma.taskRelation.deleteMany({ where: relationPair(taskId, otherId) });
}

/**
 * Moves a task (not an archived one) in the global manual order, just before another task (or at the end), and
 * optionally under another parent. Placing relative to a neighbour works the same in a filtered view.
 * @param {string} id Task id.
 * @param {string | null} beforeId Task to place it before, or null for the end.
 * @param {string | null} [parentId] New parent, null for a top-level task; undefined keeps the parent. Optional.
 * @returns {Promise<void>}
 */
export const moveTask = automated(async function moveTask(id: string, beforeId: string | null, parentId?: string | null): Promise<void> {
  const task = await findActive(prisma.task, id, 'Tâche');
  if (parentId) await assertParent(parentId, task.projectId, id, 'user', task.draft);
  // Made top-level: what it inherited becomes its own, in the same transaction as the move.
  const frozen = parentId === null && task.parentId ? await frozenTaskWrites([id]) : [];
  // Placed under a parent after the fact: its empty fields inherit, as at its creation.
  const adopted = parentId && !task.parentId ? { inheritedFields: await adoptedTaskFields(id) } : {};
  // A draft along with a parent it leaves: a draft on its own.
  const reparent = parentId !== undefined && parentId !== task.parentId ? [...frozen, prisma.task.update({ where: { id }, data: { parentId, ...adopted } }), draftsOffTheirParent(TASK_CASCADE_ROWS, [id])] : [];
  await moveBefore('task', (item, position) => prisma.task.update(atPosition(item, position)), id, beforeId, 'Tâche', reparent);
  // Under a parent of another project of the tree: one inheriting its project follows it.
  if (reparent.length) await followParentProjects([id]);
  // Under a parent: a value equal to its parent's inherited.
  if (reparent.length && parentId) await inheritEqualTaskValues([id]);
});

/**
 * Closes tasks as done or as cancelled, or reopens them (none archived, except for an undo). A closed task no longer
 * blocks the tasks it blocks. Their status is left as it is (the rules of the workspace may change it).
 * @param {string[]} ids Task ids.
 * @param {boolean} closed Target state.
 * @param {boolean} [restoring] Undo of a former change, or a rule of the archiving of the tasks: tasks archived accepted. Optional. Default = false.
 * @param {TaskCloseReason} [reason] How they are closed (done or cancelled); ignored when reopening. Optional. Default = 'COMPLETED'.
 * @returns {Promise<void>}
 */
export const setTasksClosed = automated(async function setTasksClosed(ids: string[], closed: boolean, restoring: boolean = false, reason: TaskCloseReason = 'COMPLETED'): Promise<void> {
  await assertTasks(ids);
  if (!restoring) await assertNoneArchived('task', ids);
  if (!closed) {
    await prisma.task.updateMany({ where: { id: { in: ids }, closedAt: { not: null } }, data: { closedAt: null, closeReason: null } });
    return;
  }
  // Already closed tasks keep their closing date; closed again another way, they take the new reason.
  await prisma.$transaction([
    prisma.task.updateMany({ where: { id: { in: ids }, closedAt: null }, data: { closedAt: new Date(), closeReason: reason } }),
    prisma.task.updateMany({ where: { id: { in: ids }, closedAt: { not: null }, OR: [{ closeReason: null }, { closeReason: { not: reason } }] }, data: { closeReason: reason } }),
  ]);
});

interface BulkTaskChanges {
  statusId?: string | null;
  priorityId?: string | null;
  typeId?: string | null;
  milestoneId?: string | null;
  addSprintIds?: string[] | null;
  removeSprintIds?: string[] | null;
  effort?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  deadline?: string | null;
  /** « Ouverture »: not to be done before. */
  minDate?: string | null;
  addAssigneeIds?: string[] | null;
  removeAssigneeIds?: string[] | null;
  addCategoryIds?: string[] | null;
  removeCategoryIds?: string[] | null;
  /** Fields made inherited again (« Rétablir l'héritage »); a sub-task only. */
  inheritFields?: TaskInheritableField[] | null;
  /** Fields emptied on purpose (« Vider »): no value, not inherited. */
  clearFields?: TaskInheritableField[] | null;
}

/**
 * Checks that every task exists.
 * @param {string[]} ids Task ids.
 * @returns {Promise<void>}
 */
async function assertTasks(ids: string[]): Promise<void> {
  if (ids.length === 0) throw clientError('BAD_USER_INPUT', 'Aucune tâche sélectionnée.');
  await assertAllExist(prisma.task, ids, 'Tâche');
}

/**
 * Applies the same changes to several tasks (none archived, except for an undo). Undefined fields are left unchanged,
 * null clears them. Their inherited fields are written again from those read: it runs in turn with the other writes of
 * the workspace, even without any rule.
 * @param {string[]} ids Task ids.
 * @param {BulkTaskChanges} changes Changes.
 * @param {boolean} [restoring] Undo of a former change: archived values given back, and tasks archived since, are accepted (only those checks are skipped). Optional. Default = false.
 * @returns {Promise<void>}
 */
export const bulkUpdateTasks = automated(async function bulkUpdateTasks(ids: string[], changes: BulkTaskChanges, restoring: boolean = false): Promise<void> {
  await assertTasks(ids);
  if (!restoring) await assertNoneArchived('task', ids);
  await assertReferences({
    ...changes,
    assigneeIds: [...(changes.addAssigneeIds ?? []), ...(changes.removeAssigneeIds ?? [])],
    categoryIds: [...(changes.addCategoryIds ?? []), ...(changes.removeCategoryIds ?? [])],
  });
  const add = changes.addAssigneeIds ?? [];
  const remove = changes.removeAssigneeIds ?? [];
  const addCategories = changes.addCategoryIds ?? [];
  const removeCategories = changes.removeCategoryIds ?? [];
  const addSprints = changes.addSprintIds ?? [];
  const removeSprints = changes.removeSprintIds ?? [];
  const details = parseInput(detailsSchema.pick({ effort: true, startDate: true, endDate: true, deadline: true, minDate: true }), {
    effort: changes.effort,
    startDate: changes.startDate,
    endDate: changes.endDate,
    deadline: changes.deadline,
    minDate: changes.minDate,
  });

  const tasks = await prisma.task.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      projectId: true,
      startDate: true,
      endDate: true,
      minDate: true,
      deadline: true,
      statusId: true,
      priorityId: true,
      typeId: true,
      milestoneId: true,
      parentId: true,
      inheritedFields: true,
      assignees: CONTRIBUTOR_ID,
      categories: CATEGORY_ID,
      sprints: { select: { sprintId: true } },
    },
  });
  // Assignees added to or removed from inherited ones: from those it goes by, now its own.
  const inheritingAssignees = tasks.filter((task) => marksInherited(task, 'ASSIGNEES') && (add.length || remove.length));
  const effective = inheritingAssignees.length ? await effectiveTasks(inheritingAssignees.map((task) => task.id)) : new Map<string, EffectiveTask>();
  // Archived values are not given anew (those of one of the tasks stay valid: the same change on the others).
  const all = (pick: (task: (typeof tasks)[number]) => (string | null)[]): string[] => tasks.flatMap(pick).filter((id): id is string => id !== null);
  await assertActiveRefs(
    {
      statusId: changes.statusId,
      priorityId: changes.priorityId,
      typeId: changes.typeId,
      milestoneId: changes.milestoneId,
      sprintIds: changes.addSprintIds,
      assigneeIds: changes.addAssigneeIds,
      categoryIds: changes.addCategoryIds,
    },
    {
      statusId: all((task) => [task.statusId]),
      priorityId: all((task) => [task.priorityId]),
      typeId: all((task) => [task.typeId]),
      milestoneId: all((task) => [task.milestoneId]),
      sprintIds: all((task) => linkedIds(task.sprints, 'sprintId')),
      assigneeIds: all((task) => contributorIdsOf(task.assignees)),
      categoryIds: all((task) => categoryIdsOf(task.categories)),
    },
    restoring,
  );
  for (const task of tasks) {
    // Of a project: its contributors only (those already assigned stay).
    if (changes.addAssigneeIds?.length)
      await assertProjectContributors(
        task.projectId,
        changes.addAssigneeIds,
        contributorIdsOf(task.assignees),
        'assigneeIds',
        restoring,
      );
    if (changes.milestoneId) await assertMilestone(changes.milestoneId, task.projectId);
    if (changes.addSprintIds?.length) await assertSprints(changes.addSprintIds, task.projectId);
    // The date ranges must stay valid for every task (« Ouverture » / « Échéance »: on its own days).
    assertDateRange(details, task);
    const inherited = changedTaskInheritance(task.inheritedFields, { inherit: changes.inheritFields, clear: changes.clearFields, input: changes, hasParent: task.parentId !== null });
    assertOwnDays(details, task, [...inherited, ...(task.parentId !== null ? (changes.clearFields ?? []) : [])]);
  }

  const cleared = clearedTaskData(changes.clearFields);
  await prisma.$transaction([
    prisma.task.updateMany({
      where: { id: { in: ids } },
      data: {
        statusId: changes.statusId,
        priorityId: changes.priorityId,
        typeId: changes.typeId,
        milestoneId: changes.milestoneId,
        effort: details.effort,
        startDate: parseOptionalDay(details.startDate),
        endDate: parseOptionalDay(details.endDate),
        deadline: parseOptionalDay(details.deadline),
        minDate: parseOptionalDay(details.minDate),
      },
    }),
    ...(add.length || remove.length || addCategories.length || removeCategories.length || addSprints.length || removeSprints.length
      ? ids.map((taskId) =>
          prisma.task.update({
            where: { id: taskId },
            data: {
              ...((add.length || remove.length) &&
                (effective.has(taskId)
                  ? { assignees: relinkRows('contributorId', changedList(effective.get(taskId)!.assigneeIds, changes.addAssigneeIds ?? undefined, changes.removeAssigneeIds ?? undefined)) }
                  : { assignees: changedLinkRows('contributorId', add, remove) })),
              ...((addCategories.length || removeCategories.length) && { categories: changedLinkRows('categoryId', addCategories, removeCategories) }),
              ...((addSprints.length || removeSprints.length) && { sprints: changedLinkRows('sprintId', addSprints, removeSprints) }),
            },
          }),
        )
      : []),
    // Their inheritance: fields inherited again, emptied, or given a value; emptied last. Tasks without parent stay
    // as they are (nothing to inherit, nothing emptied on purpose).
    ...tasks.map((task) =>
      prisma.task.update({
        where: { id: task.id },
        data: {
          ...(task.parentId !== null && cleared),
          inheritedFields: changedTaskInheritance(task.inheritedFields, { inherit: changes.inheritFields, clear: changes.clearFields, input: changes, hasParent: task.parentId !== null }),
        },
      }),
    ),
  ]);
  // Their project inherited again: each moves to its parent's.
  if (changes.inheritFields?.includes('PROJECT')) await followParentProjects(ids);
  // A value now their parent's (or, for their sub-tasks, theirs): that field inherited.
  if (!restoring && (taskFieldsGiven(changes).length || changes.clearFields?.length)) await inheritEqualTaskValues(ids);
}, { inTurn: () => true });

/**
 * Transfers several tasks (with their sub-tasks; none archived) to another project, or out of any.
 * @param {string[]} ids Task ids.
 * @param {string | null} projectId Target project; null: none.
 * @returns {Promise<TaskLinksLost>} Links removed because they left the project tree (`undoTaskTransfer` puts them back).
 */
export const bulkTransferTasks = automated(async function bulkTransferTasks(ids: string[], projectId: string | null): Promise<TaskLinksLost> {
  await assertTasks(ids);
  // Refused before any is moved.
  await assertNoneArchived('task', ids);
  if (projectId) await assertProject(projectId);
  // All at once: links between the moved tasks stay.
  return moveTaskTrees(await topmostIds('task', ids), projectId);
});

/**
 * Puts back the links a transfer removed (« Annuler » of a transfer or of a rule that changed the project), once the
 * tasks are back in their project, through the usual writes (same checks; archived values and tasks accepted, as an
 * undo, an active task under a parent made a draft since refused): the parent (with the fields it inherited again,
 * those it had emptied empty again, a draft along with it again when it was and both still are drafts), the project inherited
 * again, the blocks and relations, the milestones (not on a task inheriting its milestone again: it goes by its
 * parent's), sprints and project documents. The tasks deleted since are passed over.
 * @param {unknown} given Links removed, as the transfer told them.
 * @returns {Promise<void>}
 */
async function restoreTaskLinks(given: unknown): Promise<void> {
  const lost = parseInput(taskLinksLostSchema, given);
  const named = [
    ...lost.blocks.flatMap((link) => [link.blockerId, link.blockedId]),
    ...lost.relations.flatMap((link) => [link.taskAId, link.taskBId]),
    ...lost.parents.flatMap((link) => [link.id, link.parentId]),
    ...[...lost.milestones, ...lost.sprints, ...lost.resources].map((link) => link.id),
    ...lost.inheritedProjects,
  ];
  const existing = new Set((await prisma.task.findMany({ where: { id: { in: [...new Set(named)] } }, select: { id: true } })).map((task) => task.id));
  const exist = (...ids: string[]) => ids.every((id) => existing.has(id));
  for (const { id, parentId, inheritedFields, draftByCascade } of lost.parents.filter((link) => exist(link.id, link.parentId))) {
    // Placed under its parent again: what it had emptied stays empty, not inherited.
    const emptied = (await adoptedTaskFields(id)).filter((field) => field !== 'PROJECT' && !inheritedFields.includes(field));
    // A draft along with its parent again, when both still are drafts.
    await updateTask(id, { parentId, inherit: inheritedFields, clear: emptied }, true, draftByCascade ?? false);
  }
  // Back in its parent's project: inherited again.
  for (const id of lost.inheritedProjects.filter((taskId) => exist(taskId))) await updateTask(id, { inherit: ['PROJECT'] }, true);
  for (const { blockerId, blockedId } of lost.blocks.filter((link) => exist(link.blockerId, link.blockedId))) await addTaskBlock(blockerId, blockedId, true);
  for (const { taskAId, taskBId } of lost.relations.filter((link) => exist(link.taskAId, link.taskBId))) await addTaskRelation(taskAId, taskBId, true);
  const inheriting = new Set(
    (await prisma.task.findMany({ where: { id: { in: lost.milestones.map((link) => link.id) }, parentId: { not: null }, inheritedFields: { has: 'MILESTONE' } }, select: { id: true } })).map((task) => task.id),
  );
  for (const [milestoneId, links] of groupBy(lost.milestones.filter((link) => exist(link.id) && !inheriting.has(link.id)), (link) => link.milestoneId)) {
    await bulkUpdateTasks(links.map((link) => link.id), { milestoneId }, true);
  }
  for (const { id, sprintIds } of lost.sprints.filter((link) => exist(link.id))) await bulkUpdateTasks([id], { addSprintIds: sprintIds }, true);
  for (const { id, resourceIds } of lost.resources.filter((link) => exist(link.id))) {
    const task = await prisma.task.findUniqueOrThrow({ where: { id }, select: { projectId: true, projectResources: { select: { resourceId: true } } } });
    const previous = linkedIds(task.projectResources, 'resourceId');
    const kept = await checkLinkedDocuments({ projectResourceIds: [...previous, ...resourceIds] }, { projectId: task.projectId, previous });
    await prisma.task.update({ where: { id }, data: { projectResources: relinkRows('resourceId', kept ?? previous) } });
  }
}

/** Tasks put back in a project by the undo of a transfer (null: out of any project). */
export interface TaskProjectMove {
  ids: readonly string[];
  projectId: string | null;
}

/**
 * Links removed while the tasks of an undo went back group after group (a group back before the others loses its
 * links with them) that join two tasks of the same project tree once all are back: those the undo gives back. The
 * tasks deleted since are left out.
 * @param {TaskLinksLost} lost Links removed by the moves of the undo.
 * @returns {Promise<TaskLinksLost>} Blocks, relations and parents to give back.
 */
async function linksBackInOneTree(lost: TaskLinksLost): Promise<TaskLinksLost> {
  const named = [...lost.blocks.flatMap((link) => [link.blockerId, link.blockedId]), ...lost.relations.flatMap((link) => [link.taskAId, link.taskBId]), ...lost.parents.flatMap((link) => [link.id, link.parentId])];
  if (named.length === 0) return NO_TASK_LINKS_LOST;
  const projectOf = new Map((await prisma.task.findMany({ where: { id: { in: [...new Set(named)] } }, select: { id: true, projectId: true } })).map((task) => [task.id, task.projectId]));
  const rootOf = await loadRootOf();
  const together = (id: string, otherId: string) => projectOf.has(id) && projectOf.has(otherId) && rootOf(projectOf.get(id) ?? null) === rootOf(projectOf.get(otherId) ?? null);
  return {
    ...NO_TASK_LINKS_LOST,
    blocks: lost.blocks.filter((link) => together(link.blockerId, link.blockedId)),
    relations: lost.relations.filter((link) => together(link.taskAId, link.taskBId)),
    parents: lost.parents.filter((link) => together(link.id, link.parentId)),
  };
}

/**
 * What the undo gives back to the sub-tasks left with their parent, their own project deleted since: only the
 * milestones, sprints and project documents that still exist (those of the deleted project went with it), and their
 * project inherited again (they are in their parent's).
 * @param {TaskLinksLost} lost Links removed, as the transfer told them.
 * @param {readonly string[]} stayed Sub-tasks left with their parent.
 * @returns {Promise<TaskLinksLost>} Links to give back.
 */
async function linksOfStayedSubtasks(lost: TaskLinksLost, stayed: readonly string[]): Promise<TaskLinksLost> {
  if (stayed.length === 0) return lost;
  const left = new Set(stayed);
  const [milestones, sprints, resources, parented] = await Promise.all([
    prisma.milestone.findMany({ where: { id: { in: lost.milestones.map((link) => link.milestoneId) } }, select: { id: true } }),
    prisma.sprint.findMany({ where: { id: { in: lost.sprints.flatMap((link) => link.sprintIds) } }, select: { id: true } }),
    prisma.projectResource.findMany({ where: { id: { in: lost.resources.flatMap((link) => link.resourceIds) } }, select: { id: true } }),
    prisma.task.findMany({ where: { id: { in: [...stayed] }, parentId: { not: null } }, select: { id: true } }),
  ]);
  const existing = new Set([...milestones, ...sprints, ...resources].map((item) => item.id));
  const kept = (id: string, itemId: string) => !left.has(id) || existing.has(itemId);
  return {
    ...lost,
    milestones: lost.milestones.filter((link) => kept(link.id, link.milestoneId)),
    sprints: lost.sprints.map((link) => ({ ...link, sprintIds: link.sprintIds.filter((sprintId) => kept(link.id, sprintId)) })).filter((link) => link.sprintIds.length > 0),
    resources: lost.resources.map((link) => ({ ...link, resourceIds: link.resourceIds.filter((resourceId) => kept(link.id, resourceId)) })).filter((link) => link.resourceIds.length > 0),
    inheritedProjects: [...new Set([...lost.inheritedProjects, ...parented.map((task) => task.id)])],
  };
}

/** Undo of a transfer whose transaction ran out of time (rolled back). */
const UNDO_TIMEOUT_ERROR = 'L’annulation a pris trop de temps : rien n’a été changé. Réessayez avec moins de tâches.';

/**
 * Undo of a transfer (« Annuler » of a transfer, or of a rule that changed the project of one or several tasks), in
 * one transaction: all of it or nothing. The tasks go back to their project in the order given (the moved ones with
 * their sub-tasks), then the sub-tasks the transfer took from another project than their parent's (its `projects`,
 * level by level), each in its own project (those already there are left; one whose project was deleted since stays
 * with its parent, its project inherited again, without the milestone, sprints and documents of that project), archived ones and archived projects accepted, as an undo; then the links the transfer removed come
 * back (`restoreTaskLinks`), with those the groups lost between them while going back one after the other (blocks,
 * relations, parents of tasks back in the same tree). The tasks deleted since are passed over. A transaction that runs
 * out of time changes nothing and tells so. It takes its turn with the other writes of the workspace before its
 * transaction, even without any rule: the saves it makes inside (`updateTask`, `bulkUpdateTasks`) then wait for no
 * turn while it holds rows another write in turn would wait for.
 * @param {readonly TaskProjectMove[]} moves Tasks and the project each group goes back to, in order.
 * @param {unknown} links Links removed, as the transfer told them.
 * @returns {Promise<void>}
 */
export const undoTaskTransfer = automated(async function undoTaskTransfer(moves: readonly TaskProjectMove[], links: unknown): Promise<void> {
  await inTransaction(async () => {
    const lost = parseInput(taskLinksLostSchema, links);
    const subtasks = lost.projects.map((item) => ({ ids: [item.id], projectId: item.projectId, subtask: true }));
    const between: TaskLinksLost[] = [];
    const stayed: string[] = [];
    for (const { ids, projectId, subtask } of [...moves.map((move) => ({ ...move, subtask: false })), ...subtasks]) {
      if (projectId && !(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) {
        // A sub-task whose project was deleted since stays with its parent; a whole group cannot go back.
        if (subtask) {
          stayed.push(...ids);
          continue;
        }
        throw notFound('Projet', 'projectId');
      }
      const off = (await prisma.task.findMany({ where: { id: { in: [...ids] } }, select: { id: true, projectId: true } })).filter((task) => task.projectId !== projectId);
      if (off.length) between.push(await moveTaskTrees(await topmostIds('task', off.map((task) => task.id)), projectId));
    }
    await restoreTaskLinks(mergeTaskLinksLost([await linksOfStayedSubtasks(lost, stayed), await linksBackInOneTree(mergeTaskLinksLost(between))]));
  }).catch((error: unknown) => rethrowTimeout(error, UNDO_TIMEOUT_ERROR));
}, { inTurn: () => true });

/**
 * Archives or restores several tasks (with the usual cascade), in one transaction (out of time: nothing changed,
 * `BULK_ARCHIVE_TIMEOUT_ERROR`): a refusal on one (a draft archived,
 * a task restored as a draft that never is one) leaves them all as they were.
 * @param {string[]} ids Task ids.
 * @param {boolean} archived Target state.
 * @returns {Promise<void>}
 */
export const bulkSetTasksArchived = automated(async function bulkSetTasksArchived(ids: string[], archived: boolean): Promise<void> {
  await assertTasks(ids);
  const topmost = await topmostIds('task', ids);
  if (archived) await refuseDraftsArchived('TASK', topmost);
  await inTransaction(async () => {
    for (const id of topmost) await setTaskArchived(id, archived);
  }).catch((error: unknown) => rethrowTimeout(error, BULK_ARCHIVE_TIMEOUT_ERROR));
});

/** Writes of the tasks deleted (`deleteTreeItems`). */
const TASK_TREE_ROWS: TreeItemRows = {
  liftChildren: (id, parentId) => prisma.task.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.task.delete({ where: { id } }),
  removeAll: (ids) => prisma.task.deleteMany({ where: { id: { in: ids } } }),
  forget: (ids) => forgetFilterValues(ids),
  lifted: (ids) => draftsOffTheirParent(TASK_CASCADE_ROWS, ids),
};

/** Deletion of tasks whose transaction ran out of time (rolled back). */
const DELETE_TIMEOUT_ERROR = 'La suppression a pris trop de temps : rien n’a été supprimé. Réessayez avec moins de tâches.';

/**
 * Deletes several tasks; their unselected sub-tasks are deleted too, or moved up. The times they leave with nothing
 * attached (no project, no other task, routine or event; not billed) are deleted with them.
 * @param {string[]} ids Task ids.
 * @param {boolean} deleteSubtasks Whether to delete the sub-trees.
 * @returns {Promise<void>}
 */
export const bulkDeleteTasks = automated(async function bulkDeleteTasks(ids: string[], deleteSubtasks: boolean): Promise<void> {
  await assertTasks(ids);
  // One transaction: their GitHub items leave the board (their issues closed) once it is committed, never if it fails.
  await inTransaction(() =>
    deleteTreeItems('task', TASK_TREE_ROWS, ids, deleteSubtasks, async (gone) => {
      // Sub-tasks left by their deleted parent keep, as their own, what they inherited.
      await freezeTaskInheritance((await prisma.task.findMany({ where: { parentId: { in: gone }, id: { notIn: gone } }, select: { id: true } })).map((task) => task.id));
      await forgetGithubItems(gone);
      await releaseSubjectTime({ taskIds: gone });
    }),
  ).catch((error: unknown) => rethrowTimeout(error, DELETE_TIMEOUT_ERROR));
});

/**
 * Gives the tasks a relation is a beneficiary of its contributor instead (a relation become a member), in the
 * transaction of its caller; each keeps its time of last change.
 * @param {string} relationId Relation replaced.
 * @param {string} contributorId Its contributor.
 * @returns {Promise<void>}
 */
export async function replaceRelationInTasks(relationId: string, contributorId: string): Promise<void> {
  await replaceLinkedRow(
    { field: 'beneficiaryRelations', key: 'relationId', id: relationId },
    { field: 'beneficiaries', key: 'contributorId', id: contributorId },
    { rows: (where) => prisma.task.findMany({ where, select: { id: true, updatedAt: true } }), write: (id, data) => prisma.task.update({ where: { id }, data }) },
  );
}

/**
 * Replaces a reference among the schedules of the slot conditions of the tasks of the workspace by another
 * (`replaceConditionReference`): only the conditions citing it are written.
 * @param {ConditionReference} reference Reference replaced and the one given instead.
 * @returns {Promise<void>}
 */
export async function replaceTaskSlotConditionReference(reference: ConditionReference): Promise<void> {
  const tasks = await prisma.task.findMany({ where: { slotCondition: { not: Prisma.DbNull } }, select: { id: true, slotCondition: true } });
  for (const task of tasks) {
    const slotCondition = conditionReplaced(task.slotCondition, reference);
    if (slotCondition !== undefined) await prisma.task.update({ where: { id: task.id }, data: { slotCondition } });
  }
}

// The actions of the automations go through the same writes (same checks).
registerTaskAutomationWrites({
  bulkUpdate: (ids, changes, restoring) => bulkUpdateTasks(ids, changes, restoring),
  transfer: (ids, projectId) => bulkTransferTasks(ids, projectId),
  setClosed: (ids, closed, restoring, reason) => setTasksClosed(ids, closed, restoring, reason),
  archive: (id, archived) => setTaskArchived(id, archived),
});

/** Writes of the draft state of the tasks, with their sub-tasks. */
export const TASKS_DRAFT_WRITES = { TASK: TASK_CASCADE_ROWS } satisfies Partial<DraftWrites>;

/**
 * Refuses tasks made drafts when one of them, or one of the active sub-tasks going along, is an issue on GitHub
 * (BAD_USER_INPUT `GITHUB_ISSUE_DRAFT_MESSAGE`): GitHub never turns an issue back into a draft of its board.
 * @param {string[]} ids Tasks made drafts or active (with their sub-tasks).
 * @param {boolean} draft Made drafts (else active: nothing checked).
 * @returns {Promise<void>}
 */
export async function assertTasksDraftable(ids: string[], draft: boolean): Promise<void> {
  if (!draft) return;
  const all = await prisma.task.findMany({ select: { id: true, parentId: true, archivedAt: true, githubContentType: true, githubContentId: true } });
  // The archived sub-tasks stay archived: not made drafts.
  const taken = new Set(ids.flatMap((id) => [...subtreeOf(all, id, true)]));
  if (all.some((task) => taken.has(task.id) && task.archivedAt === null && isGithubIssue(task))) throw clientError('BAD_USER_INPUT', GITHUB_ISSUE_DRAFT_MESSAGE);
}

/**
 * Makes active, for the GitHub sync (not read only through an archived parent), a task that is a draft and the parents
 * above it that are drafts, or, for an archived task restored by the sync, the drafts above its archived parents: an
 * issue is never under a draft. From the top down, each with the sub-tasks made drafts along with it; their draft issues
 * then become issues in the same pass. Under an archived ancestor, those made active are archived along with it
 * (`archivedByCascade`, restored with it), as any active sub-task of an archived one.
 * @param {string} id Task.
 * @returns {Promise<void>}
 */
export async function activateDraftLineage(id: string): Promise<void> {
  const all = await prisma.task.findMany({ select: { id: true, parentId: true, archivedAt: true, draft: true } });
  const byId = mapById(all);
  // The task and its parents, its archived ones passed over; then the drafts one above the other, from the top down.
  const lineage = lineageOf(byId, id);
  const from = lineage.findIndex((task) => !task.archivedAt);
  const rest = from === -1 ? [] : lineage.slice(from);
  const end = rest.findIndex((task) => !task.draft);
  const drafts = (end === -1 ? rest : rest.slice(0, end)).reverse();
  const top = drafts[0];
  if (!top) return;
  const wereDrafts = [...subtreeOf(all, top.id)].filter((taskId) => byId.get(taskId)?.draft && !byId.get(taskId)?.archivedAt);
  for (const task of drafts) await draftTree('task', TASK_CASCADE_ROWS, task.id, false, 'Tâche', { bySync: true });
  // An archived one above the top of the drafts.
  if (lineage.slice(lineage.indexOf(top) + 1).some((task) => task.archivedAt)) {
    await TASK_CASCADE_ROWS.writeMany({ id: { in: wereDrafts }, ...NOT_DRAFT, archivedAt: null }, { archivedAt: new Date(), archivedByCascade: true });
  }
}

/** Writes of the archive of the elements of the tasks (milestones, sprints, their settings, saved countdowns, automations) archived through the generic mutation (`setArchived`). */
export const TASKS_ARCHIVE_WRITES = {
  MILESTONE: (ids, archivedAt) => prisma.milestone.updateMany(archivedRows(ids, archivedAt)),
  SPRINT: (ids, archivedAt) => prisma.sprint.updateMany(archivedRows(ids, archivedAt)),
  TASK_STATUS: (ids, archivedAt) => prisma.taskStatus.updateMany(archivedRows(ids, archivedAt)),
  TASK_PRIORITY: (ids, archivedAt) => prisma.taskPriority.updateMany(archivedRows(ids, archivedAt)),
  TASK_TYPE: (ids, archivedAt) => prisma.taskType.updateMany(archivedRows(ids, archivedAt)),
  SAVED_COUNTDOWN: (ids, archivedAt) => prisma.savedCountdown.updateMany(archivedRows(ids, archivedAt)),
  TASK_AUTOMATION: (ids, archivedAt) => prisma.taskAutomation.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
