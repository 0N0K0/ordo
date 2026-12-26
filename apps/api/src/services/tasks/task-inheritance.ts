import { changedInheritance, datedExceptions, keptEntries, effectiveTask, fieldsEqualToInherited, marksInherited, sameInheritedValue, settledOwnExceptions, TASK_INHERITED_COLUMNS, inheritedExceptionRefusal, newOnBoundDays, type TaskHours, emptyTaskFields, noTaskHours, readTaskHours, taskFieldsGiven, formatDay, formatOptionalDay, parseOptionalDay, TASK_INHERITABLE_FIELDS, taskFieldOrigin, type EffectiveTask, type InheritingTask, type TaskInheritableField, type TaskInheritanceContext } from '@ordo/shared';
import { prisma } from '../../db';
import { Prisma } from '../../generated/prisma/client';
import { clientError, fieldError } from '../../graphql/errors';
import { toJson } from '../core/json';
import { CONTRIBUTOR_ID, contributorIdsOf, linkedIds, RELATION_ID, relationIdsOf, relinkRows } from '../core/relations';

/** Columns of a task its inheritance reads (a Prisma selection). */
export const INHERITING_TASK_SELECT = {
  id: true,
  parentId: true,
  inheritedFields: true,
  projectId: true,
  priorityId: true,
  milestoneId: true,
  minDate: true,
  deadline: true,
  slotCondition: true,
  hours: true,
  location: true,
  locationLat: true,
  locationLon: true,
  assignees: CONTRIBUTOR_ID,
  beneficiaries: CONTRIBUTOR_ID,
  beneficiaryRelations: RELATION_ID,
  sprints: { select: { sprintId: true } },
} as const;

/** Task row as `INHERITING_TASK_SELECT` loads it. */
type InheritingTaskRow = Prisma.TaskGetPayload<{ select: typeof INHERITING_TASK_SELECT }>;

/**
 * Task row as its inheritance reads it (days YYYY-MM-DD, ids of its people and sprints).
 * @param {InheritingTaskRow} row Stored task.
 * @returns {InheritingTask} Task.
 */
function inheritingTask(row: InheritingTaskRow): InheritingTask {
  return {
    id: row.id,
    parentId: row.parentId,
    inheritedFields: row.inheritedFields,
    projectId: row.projectId,
    priorityId: row.priorityId,
    milestoneId: row.milestoneId,
    minDate: formatOptionalDay(row.minDate),
    deadline: formatOptionalDay(row.deadline),
    slotCondition: row.slotCondition,
    hours: row.hours,
    location: row.location,
    locationLat: row.locationLat,
    locationLon: row.locationLon,
    assigneeIds: contributorIdsOf(row.assignees),
    beneficiaryIds: contributorIdsOf(row.beneficiaries),
    beneficiaryRelationIds: relationIdsOf(row.beneficiaryRelations),
    sprintIds: linkedIds(row.sprints, 'sprintId'),
  };
}

/**
 * What the inheritance of the tasks of the current workspace is computed from: every task (archived ones too: a parent
 * archived still gives its values), milestones, projects and sprints.
 * @returns {Promise<TaskInheritanceContext>} Context of `effectiveTask`.
 */
export async function loadTaskInheritance(): Promise<TaskInheritanceContext> {
  const [tasks, milestones, projects, sprints] = await Promise.all([
    prisma.task.findMany({ select: INHERITING_TASK_SELECT }),
    prisma.milestone.findMany({ select: { id: true, projectId: true, dueDate: true, archivedAt: true } }),
    prisma.project.findMany({ select: { id: true, startDate: true } }),
    prisma.sprint.findMany({ select: { id: true, startDate: true, endDate: true } }),
  ]);
  return {
    tasks: new Map(tasks.map((row) => [row.id, inheritingTask(row)])),
    milestones: new Map(milestones.map((row) => [row.id, { projectId: row.projectId, dueDate: formatOptionalDay(row.dueDate), archived: row.archivedAt !== null }])),
    projects: new Map(projects.map((row) => [row.id, { startDate: formatOptionalDay(row.startDate) }])),
    sprints: new Map(sprints.map((row) => [row.id, { startDate: formatDay(row.startDate), endDate: formatDay(row.endDate) }])),
  };
}

/** Effective tasks computed once per loaded context (its real « Échéance » reads its hours over up to a year). */
const effectiveMemo = new WeakMap<TaskInheritanceContext, Map<string, EffectiveTask>>();

/**
 * Effective task of an id (`effectiveTask`, computed once per loaded context), none for a task missing from the context.
 * @param {TaskInheritanceContext} context Loaded context.
 * @param {string} id Task.
 * @returns {EffectiveTask | null} Task as it goes.
 */
export function effectiveTaskOf(context: TaskInheritanceContext, id: string): EffectiveTask | null {
  const task = context.tasks.get(id);
  if (!task) return null;
  let memo = effectiveMemo.get(context);
  if (!memo) effectiveMemo.set(context, (memo = new Map()));
  if (!memo.has(id)) memo.set(id, effectiveTask(task, context));
  return memo.get(id)!;
}

/**
 * « Échéance » of a task as GitHub receives it: the one it goes by when it was typed on a task, its own or one of its
 * parents' up the chain while it inherits it; none when it comes from a milestone, a project or a sprint, even by a
 * parent (GitHub knows the date of the milestone).
 * @param {TaskInheritanceContext} context Loaded context.
 * @param {EffectiveTask} effective Task as it goes.
 * @param {Set<string>} [seen] Tasks already on the way (cycles stop). Optional.
 * @returns {string | null} Day YYYY-MM-DD, or none.
 */
export function githubDeadline(context: TaskInheritanceContext, effective: EffectiveTask, seen = new Set<string>()): string | null {
  const { source, sourceId } = taskFieldOrigin(effective, 'DEADLINE');
  if (source === 'OWN') return effective.deadline;
  if (source !== 'PARENT' || !sourceId || seen.has(sourceId)) return null;
  seen.add(sourceId);
  const parent = effectiveTaskOf(context, sourceId);
  return parent && githubDeadline(context, parent, seen) !== null ? effective.deadline : null;
}

/**
 * Effective tasks of the current workspace, by id (one load for all).
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<Map<string, EffectiveTask>>} Tasks as they go.
 */
export async function effectiveTasks(ids: readonly string[]): Promise<Map<string, EffectiveTask>> {
  const context = await loadTaskInheritance();
  return new Map(ids.flatMap((id) => {
    const task = effectiveTaskOf(context, id);
    return task ? [[id, task] as const] : [];
  }));
}

/**
 * Refuses exceptions of its own given to the « Horaires » of a sub-task that inherits them on a day an exception of
 * its parent covers (`newOnBoundDays`): only its parent changes those (`inheritedExceptionRefusal`). Those it already
 * had pass.
 * @param {{ parentId: string | null }} task Task (its parent).
 * @param {unknown} stored Its « Horaires » as stored.
 * @param {TaskHours} hours Its « Horaires » given.
 * @returns {Promise<void>}
 */
export async function assertHoursNotBoundByParent(task: { parentId: string | null }, stored: unknown, hours: TaskHours): Promise<void> {
  if (!task.parentId) return;
  const parent = effectiveTaskOf(await loadTaskInheritance(), task.parentId);
  if (!parent) return;
  if (!newOnBoundDays(readTaskHours(parent.hours).exceptions, readTaskHours(stored).exceptions, hours.exceptions)) return;
  const label = (await prisma.task.findUnique({ where: { id: parent.id }, select: { label: true } }))?.label ?? '';
  throw clientError('BAD_USER_INPUT', inheritedExceptionRefusal('tâche', label));
}

/**
 * Fields a top-level task inherits once placed under a parent after the fact: those without any
 * value of its own (`emptyTaskFields`), as at its creation, except those the change gives a value; its own values stay.
 * @param {string} id Task.
 * @param {object} [input] Change placing it (its values given stay its own). Optional.
 * @returns {Promise<TaskInheritableField[]>} Fields it inherits.
 */
export async function adoptedTaskFields(id: string, input: object = {}): Promise<TaskInheritableField[]> {
  const row = await prisma.task.findUnique({ where: { id }, select: INHERITING_TASK_SELECT });
  if (!row) return [];
  const given = new Set(taskFieldsGiven(input));
  return emptyTaskFields(inheritingTask(row)).filter((field) => !given.has(field));
}

/**
 * Prisma data emptying fields of a task on purpose (« Vider »): no value of its own, not inherited. Its
 * project cannot be emptied (a sub-task stays in the tree of its parent).
 * @param {readonly TaskInheritableField[] | null | undefined} fields Fields emptied.
 * @returns {Prisma.TaskUncheckedUpdateInput} Data.
 */
export function clearedTaskData(fields: readonly TaskInheritableField[] | null | undefined): Prisma.TaskUncheckedUpdateInput {
  const cleared = new Set(fields ?? []);
  if (cleared.has('PROJECT')) throw fieldError('clear', 'Le projet d’une sous-tâche ne se vide pas : elle reste dans l’arborescence de projets de sa tâche parente.');
  return {
    ...(cleared.has('ASSIGNEES') && { assignees: relinkRows('contributorId', []) }),
    ...(cleared.has('BENEFICIARIES') && { beneficiaries: relinkRows('contributorId', []), beneficiaryRelations: relinkRows('relationId', []) }),
    ...(cleared.has('SLOT_CONDITION') && { slotCondition: Prisma.DbNull }),
    ...(cleared.has('HOURS') && { hours: toJson(noTaskHours()) }),
    ...(cleared.has('MIN_DATE') && { minDate: null }),
    ...(cleared.has('DEADLINE') && { deadline: null }),
    ...(cleared.has('LOCATION') && { location: null, locationLat: null, locationLon: null }),
    ...(cleared.has('PRIORITY') && { priorityId: null }),
    ...(cleared.has('MILESTONE') && { milestoneId: null }),
  };
}

/**
 * Inherited list of a task once changed (`changedInheritance`): fields set to inherit, those given an own value or
 * emptied left out; none without parent.
 * @param {readonly string[]} current Fields it inherits now.
 * @param {{ inherit?: readonly TaskInheritableField[] | null, clear?: readonly TaskInheritableField[] | null, input: object, hasParent: boolean }} change Change.
 * @returns {TaskInheritableField[]} Fields inherited.
 */
export function changedTaskInheritance(
  current: readonly string[],
  change: { inherit?: readonly TaskInheritableField[] | null; clear?: readonly TaskInheritableField[] | null; input: object; hasParent: boolean },
): TaskInheritableField[] {
  return changedInheritance(current, { inherit: change.inherit, own: [...taskFieldsGiven(change.input), ...(change.clear ?? [])], hasParent: change.hasParent, fields: TASK_INHERITABLE_FIELDS });
}

/**
 * Task with the fields it inherits made its own, as it is once it loses its parent: each takes the value it went by
 * (nothing changes for the user), and it inherits nothing more. Its dates taken from its milestone, project or sprint
 * stay so (not copied); its project is kept equal to the effective one anyway (`syncTaskProjects`).
 * @param {InheritingTask} task Task (its own values).
 * @param {EffectiveTask} effective Task as it goes.
 * @returns {InheritingTask} Task frozen.
 */
export function frozenTask(task: InheritingTask, effective: EffectiveTask): InheritingTask {
  const inherited = new Set(task.inheritedFields);
  const fromParent = (field: 'MIN_DATE' | 'DEADLINE') => taskFieldOrigin(effective, field).source === 'PARENT';
  return {
    ...task,
    inheritedFields: [],
    ...(inherited.has('ASSIGNEES') && { assigneeIds: effective.assigneeIds }),
    ...(inherited.has('BENEFICIARIES') && { beneficiaryIds: effective.beneficiaryIds, beneficiaryRelationIds: effective.beneficiaryRelationIds }),
    ...(inherited.has('SLOT_CONDITION') && { slotCondition: effective.slotCondition }),
    ...(inherited.has('HOURS') && { hours: readTaskHours(effective.hours) }),
    ...(inherited.has('MIN_DATE') && { minDate: fromParent('MIN_DATE') ? effective.minDate : null }),
    ...(inherited.has('DEADLINE') && { deadline: fromParent('DEADLINE') ? effective.deadline : null }),
    ...(inherited.has('LOCATION') && { location: effective.location, locationLat: effective.locationLat, locationLon: effective.locationLon }),
    ...(inherited.has('PRIORITY') && { priorityId: effective.priorityId }),
    ...(inherited.has('MILESTONE') && { milestoneId: effective.milestoneId }),
  };
}

/**
 * Writes making the fields tasks inherit their own, before they lose their parent (made top-level, parent moved out of
 * their tree or deleted): each takes the value they went by (`frozenTask`). Nothing is written until the writes are run
 * (in a transaction with the change that takes their parent away).
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<Prisma.PrismaPromise<unknown>[]>} Writes, one per task inheriting something.
 */
export async function frozenTaskWrites(ids: readonly string[]): Promise<Prisma.PrismaPromise<unknown>[]> {
  const inheriting = await prisma.task.findMany({ where: { id: { in: [...ids] }, NOT: { inheritedFields: { isEmpty: true } } }, select: { id: true } });
  if (!inheriting.length) return [];
  const context = await loadTaskInheritance();
  return inheriting.map(({ id }) => {
    const own = context.tasks.get(id)!;
    const task = frozenTask(own, effectiveTaskOf(context, id)!);
    const inherited = new Set(own.inheritedFields);
    return prisma.task.update({
      where: { id },
      data: {
        inheritedFields: [],
        ...(inherited.has('ASSIGNEES') && { assignees: relinkRows('contributorId', task.assigneeIds) }),
        ...(inherited.has('BENEFICIARIES') && { beneficiaries: relinkRows('contributorId', task.beneficiaryIds), beneficiaryRelations: relinkRows('relationId', task.beneficiaryRelationIds) }),
        ...(inherited.has('SLOT_CONDITION') && { slotCondition: task.slotCondition === null ? Prisma.DbNull : toJson(task.slotCondition) }),
        ...(inherited.has('HOURS') && { hours: toJson(task.hours) }),
        ...(inherited.has('MIN_DATE') && { minDate: parseOptionalDay(task.minDate) }),
        ...(inherited.has('DEADLINE') && { deadline: parseOptionalDay(task.deadline) }),
        ...(inherited.has('LOCATION') && { location: task.location, locationLat: task.locationLat, locationLon: task.locationLon }),
        ...(inherited.has('PRIORITY') && { priorityId: task.priorityId }),
        ...(inherited.has('MILESTONE') && { milestoneId: task.milestoneId }),
      },
    });
  });
}

/**
 * Before tasks lose their parent: makes the fields they inherit their own at once (`frozenTaskWrites`).
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<() => Promise<void>>} Puts their inherited lists and own values of a combined field (exceptions, « Horaires ») back (the change that took their parent away failed).
 */
export async function freezeTaskInheritance(ids: readonly string[]): Promise<() => Promise<void>> {
  const before = await prisma.task.findMany({ where: { id: { in: [...ids] } }, select: { id: true, inheritedFields: true, hours: true } });
  const writes = await frozenTaskWrites(ids);
  if (writes.length) await prisma.$transaction(writes);
  return async () => {
    // Its own « Horaires » back too (frozen, they became those it went by: their own exceptions add to its parent's).
    await prisma.$transaction(before.map((task) => prisma.task.update({ where: { id: task.id }, data: { inheritedFields: task.inheritedFields, hours: toJson(task.hours) } })));
  };
}

/**
 * Tasks among those given that inherit their project but are stored in another one than their parent's (a project
 * inherited is stored too: numbers, GitHub, time), with the project to move them to.
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<{ id: string, projectId: string | null }[]>} Tasks to move.
 */
export async function tasksOffParentProject(ids: readonly string[]): Promise<{ id: string; projectId: string | null }[]> {
  const tasks = await prisma.task.findMany({
    where: { id: { in: [...ids] }, inheritedFields: { has: 'PROJECT' }, parentId: { not: null } },
    select: { id: true, projectId: true, parent: { select: { projectId: true } } },
  });
  return tasks.filter((task) => task.parent && task.parent.projectId !== task.projectId).map((task) => ({ id: task.id, projectId: task.parent!.projectId }));
}

/**
 * Fields of a task compared with those it would inherit (`inheritEqualTaskValues`): its dates (the one it would follow:
 * its parent's, else its milestone's, its project's or its sprint's) with the others; its « Horaires » apart (combined
 * with its parent's, compared exception by exception).
 */
const COMPARED_TASK_COLUMNS: Partial<Record<TaskInheritableField, readonly (keyof InheritingTask)[]>> = {
  ...Object.fromEntries(Object.entries(TASK_INHERITED_COLUMNS).filter(([field]) => field !== 'HOURS')),
  MIN_DATE: ['minDate'],
  DEADLINE: ['deadline'],
};

/**
 * Makes inherited the fields of sub-tasks whose own value is the one they would inherit (`settleEqualTaskValues`, on
 * the inheritance of the workspace loaded now).
 * @param {readonly string[]} ids Tasks saved.
 * @returns {Promise<Set<string>>} Tasks whose inherited list changed.
 */
export async function inheritEqualTaskValues(ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  return (await settleEqualTaskValues(ids, await loadTaskInheritance())).changed;
}

/**
 * Makes inherited the fields of sub-tasks whose own value is the one they would inherit (`fieldsEqualToInherited`:
 * empty equal to empty, lists without their order): the tasks saved and their direct sub-tasks (a parent changed may
 * make theirs equal). Only their inherited list is written (their own values, then unused, stay), with their own
 * « Horaires » settled.
 * @param {readonly string[]} ids Tasks saved.
 * @param {TaskInheritanceContext} context Inheritance of the workspace as stored now (`loadTaskInheritance`).
 * @param {object} [options] Options. Optional.
 * @param {boolean} [options.sameGithubValues] Values received from GitHub: a field is inherited only when GitHub keeps
 * receiving the same value (an « Échéance » equal to its milestone's, project's or sprint's, not sent, stays its own).
 * Optional. Default = false.
 * @returns {Promise<{ changed: Set<string>, context: TaskInheritanceContext }>} Tasks whose inherited list changed, and
 * the inheritance as it now is: the same context when nothing is written, a new one otherwise.
 */
export async function settleEqualTaskValues(
  ids: readonly string[],
  context: TaskInheritanceContext,
  { sameGithubValues = false }: { sameGithubValues?: boolean } = {},
): Promise<{ changed: Set<string>; context: TaskInheritanceContext }> {
  const settled = new Map<string, InheritingTask>();
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  const children = [...context.tasks.values()].filter((task) => task.parentId && ids.includes(task.parentId)).map((task) => task.id);
  for (const id of new Set([...ids, ...children])) {
    const task = context.tasks.get(id);
    if (!task?.parentId) continue;
    const inheriting = (field: TaskInheritableField) => effectiveTask({ ...task, inheritedFields: [...task.inheritedFields, field] }, context);
    const fields = fieldsEqualToInherited(task, COMPARED_TASK_COLUMNS, inheriting).filter(
      (field) => !sameGithubValues || field !== 'DEADLINE' || githubDeadline(context, inheriting(field)) === githubDeadline(context, effectiveTaskOf(context, id)!),
    );
    // Its « Horaires », day by day: their own exceptions identical to its parent's left out; all the same, inherited.
    const parent = context.tasks.get(task.parentId);
    const hours = parent ? settledTaskHours(task, effectiveTask(parent, context).hours) : { inherit: false, own: null };
    if (hours.inherit) fields.push('HOURS');
    if (!fields.length && !hours.own) continue;
    const inheritedFields = fields.length ? TASK_INHERITABLE_FIELDS.filter((field) => marksInherited(task, field) || fields.includes(field)) : task.inheritedFields;
    writes.push(
      prisma.task.update({
        where: { id },
        data: {
          ...(fields.length && { inheritedFields: [...inheritedFields] }),
          ...(hours.own && { hours: toJson(hours.own) }),
        },
      }),
    );
    settled.set(id, { ...task, inheritedFields, ...(hours.own && { hours: hours.own }) });
  }
  if (!writes.length) return { changed: new Set(), context };
  // All marked, or none.
  await prisma.$transaction(writes);
  // A new context: the effective tasks of the former one are kept with it (`effectiveMemo`).
  return { changed: new Set(settled.keys()), context: { ...context, tasks: new Map([...context.tasks, ...settled]) } };
}

/**
 * « Horaires » of a sub-task set against those it would inherit (`settledOwnExceptions`): inherited, their own exceptions
 * identical to its parent's on the same day left out; not inherited, the same cases and exceptions as its parent's
 * make them inherited (their own exceptions emptied).
 * @param {InheritingTask} task Sub-task (its own values).
 * @param {unknown} inherited « Horaires » of its parent, as it goes by them.
 * @returns {{ inherit: boolean, own: Record<string, unknown> | null }} Whether to inherit them, and its own « Horaires » when they change.
 */
function settledTaskHours(task: InheritingTask, inherited: unknown): { inherit: boolean; own: Record<string, unknown> | null } {
  const objectOf = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
  const own = objectOf(task.hours);
  const parent = objectOf(inherited);
  const inherits = marksInherited(task, 'HOURS');
  // Not inherited: their cases must be the same too.
  if (!inherits && !sameInheritedValue(own.cases, parent.cases)) return { inherit: false, own: null };
  const ownExceptions = datedExceptions(own.exceptions);
  const settled = settledOwnExceptions(inherits, datedExceptions(parent.exceptions), ownExceptions);
  return { inherit: settled.inherit, own: settled.own ? { ...own, exceptions: keptEntries(own.exceptions, ownExceptions, settled.own) } : null };
}
