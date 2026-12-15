import { categoryKey, countOf, DEFAULT_LABEL_COLOR, importedTaskInherits, nameKey, readTaskImport, taskReferenceLink, withTaskReferences, type ImportedTask, type TaskAutomationReport, type TaskImportError, type TaskImportTable } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { IMPORT_TIMEOUT_REFUSAL, rethrowTimeout } from '../../graphql/errors';
import { ARCHIVED_MESSAGE, findActive } from '../core/archive';
import { BY_POSITION } from '../core/ordering';
import { linksByProject } from '../github/links';
import { createMilestone } from './milestones';
import { taskPriorities } from './task-labels';
import { categoryForLabel } from '../categories/categories';
import { usableWhere } from '../categories/usable';
import { addTaskBlock, addTaskRelation, createTask, updateTask, type TaskInput } from './tasks';
import { automated, collectTaskAutomationReports, taskAutomationReports } from './task-automation-engine';

/** Time an import may take before it is rolled back: ten minutes (a few hundred tasks, their links and descriptions). */
const IMPORT_TIMEOUT = 600_000;

/** Import whose transaction ran out of time (rolled back). */

/** A value of the workspace (priority, category) or of the project (milestone) a label of the table goes to. */
interface Found {
  id: string;
  label: string;
  archivedAt: Date | null;
}

/** A table of tasks checked against its destination project: what exists, what is created, what is refused. */
export interface TaskImportCheck {
  project: { id: string; label: string };
  table: TaskImportTable;
  /** Labels of the table with no value of that name yet: created by the import. */
  created: { priorities: string[]; milestones: string[]; categories: string[] };
  /** Sub-tasks with a priority or a milestone of their own (not those of their parent). */
  ownValues: number;
  /** Refusals of the table and of the destination: nothing is written while there is one. */
  errors: TaskImportError[];
}

/**
 * Value of each label of the table (same name: `nameKey`, or the key given; an active one first), and the labels
 * without one.
 * @param {readonly string[]} labels Labels of the table.
 * @param {readonly Found[]} values Values that exist.
 * @param {string} what « Priorité », « Jalon », « Catégorie ».
 * @param {TaskImportError[]} errors Refusals, completed with the labels whose only value is archived.
 * @param {(label: string) => string} [key] Key comparing a label and a value (`categoryKey` for the categories). Optional. Default = `nameKey`.
 * @returns {{ ids: Map<string, string>, missing: string[] }} Value id by name key, and labels to create.
 */
function matchLabels(labels: readonly string[], values: readonly Found[], what: string, errors: TaskImportError[], key: (label: string) => string = nameKey): { ids: Map<string, string>; missing: string[] } {
  const ids = new Map<string, string>();
  const missing: string[] = [];
  for (const label of labels) {
    const same = values.filter((value) => key(value.label) === key(label));
    const active = same.find((value) => value.archivedAt === null);
    if (active) ids.set(nameKey(label), active.id);
    else if (same.length) errors.push({ line: null, key: null, message: `${what} « ${same[0].label} » : ${ARCHIVED_MESSAGE}` });
    else missing.push(label);
  }
  return { ids, missing };
}

/** Ids of the values of the table, by name key (`nameKey` of their label). */
interface ValueIds {
  priorities: Map<string, string>;
  milestones: Map<string, string>;
  categories: Map<string, string>;
}

/**
 * Reads a table of tasks and checks it against its destination project, nothing written: the project must not be
 * linked to a GitHub board (its tasks are the board's) nor hold tasks already (archived ones included), and a priority,
 * a category or a milestone of the table whose only value of that name is archived is refused (restore it first).
 * @param {string} text CSV text.
 * @param {string} projectId Destination project (active).
 * @returns {Promise<{ check: TaskImportCheck, ids: ValueIds }>} Check, and the ids of the values found.
 */
async function checkWithIds(text: string, projectId: string): Promise<{ check: TaskImportCheck; ids: ValueIds }> {
  const project = await findActive(prisma.project, projectId, 'Projet');
  const table = readTaskImport(text);
  const errors = [...table.errors];
  if ((await linksByProject()).has(project.id)) {
    errors.push({ line: null, key: null, message: 'Le projet est lié à un tableau GitHub : ses tâches sont celles du tableau, l’import est refusé.' });
  }
  const existing = await prisma.task.count({ where: { projectId: project.id } });
  if (existing) errors.push({ line: null, key: null, message: `Le projet contient déjà ${countOf(existing, 'tâche')} (archivées comprises) : l’import ne se fait que dans un projet sans tâche.` });
  const select = { id: true, label: true, archivedAt: true } as const;
  const priorities = matchLabels(table.priorities, await prisma.taskPriority.findMany({ select }), 'Priorité', errors);
  const milestones = matchLabels(table.milestones, await prisma.milestone.findMany({ where: { projectId: project.id }, select, orderBy: BY_POSITION }), 'Jalon', errors);
  const categories = matchLabels(table.categories, await prisma.category.findMany({ where: usableWhere('TASKS'), select }), 'Catégorie', errors, categoryKey);
  // A category missing among those of the tasks takes the one of its name at the top level (`categoryForLabel`): never
  // an archived one (restore it first).
  const top = await prisma.category.findMany({ where: { parentId: null }, select });
  categories.missing = categories.missing.filter((label) => {
    const archived = top.find((category) => category.archivedAt !== null && categoryKey(category.label) === categoryKey(label));
    if (archived) errors.push({ line: null, key: null, message: `Catégorie « ${archived.label} » : ${ARCHIVED_MESSAGE}` });
    return !archived;
  });
  const byKey = new Map(table.tasks.map((task) => [task.key, task]));
  const ownValues = table.tasks.filter((task) => {
    const parent = task.parentKey === null ? undefined : byKey.get(task.parentKey);
    const inherits = parent && importedTaskInherits(task, parent);
    return inherits && !(inherits.priority && inherits.milestone);
  }).length;
  return {
    check: { project: { id: project.id, label: project.label }, table, created: { priorities: priorities.missing, milestones: milestones.missing, categories: categories.missing }, ownValues, errors },
    ids: { priorities: priorities.ids, milestones: milestones.ids, categories: categories.ids },
  };
}

/**
 * Reads a table of tasks and checks it against its destination project, nothing written (the simulation of an
 * import).
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @returns {Promise<TaskImportCheck>} Check.
 */
export async function checkTaskImport(text: string, projectId: string): Promise<TaskImportCheck> {
  return (await checkWithIds(text, projectId)).check;
}

/**
 * Input of a task of the table: its label, description, effort and category; a top-level task in the project, with its
 * priority and milestone; a sub-task under its parent, following its project and, when they are the same, its
 * priority and milestone (a different one, none included, is its own).
 * @param {ImportedTask} task Row.
 * @param {ImportedTask | undefined} parent Row of its parent (none: a top-level task).
 * @param {object} context Ids: project, parent task created, values by name key.
 * @returns {TaskInput & { label: string }} Input of `createTask`.
 */
function taskInput(
  task: ImportedTask,
  parent: ImportedTask | undefined,
  context: { projectId: string; parentId: string | undefined; ids: ValueIds },
): TaskInput & { label: string } {
  const idOf = (ids: Map<string, string>, label: string | null) => (label === null ? null : (ids.get(nameKey(label)) ?? null));
  const inherits = parent ? importedTaskInherits(task, parent) : { priority: false, milestone: false };
  return {
    label: task.label,
    description: task.description,
    effort: task.effort,
    categoryIds: task.category === null ? [] : [idOf(context.ids.categories, task.category)!],
    ...(parent ? { parentId: context.parentId } : { projectId: context.projectId }),
    ...(!inherits.priority && { priorityId: idOf(context.ids.priorities, task.priority) }),
    ...(!inherits.milestone && { milestoneId: idOf(context.ids.milestones, task.milestone) }),
  };
}

/**
 * Imports a table of tasks into a project without tasks, all or nothing (one transaction): checked first as
 * `checkTaskImport` (nothing written while a refusal remains); the priorities, milestones and categories missing created (a category: `categoryForLabel`);
 * the tasks created in the order of the table (their manual order) through the usual creation; the links « bloque »
 * and « relative à » added; then, in the descriptions, the IDs of the table replaced by a reference to their task
 * (« [#9](?task=<id>) »). The rules of the workspace apply once, after it.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @returns {Promise<TaskImportCheck & { imported: boolean }>} Check, and whether the tasks were written.
 */
const importAutomated = automated(async function importTasks(text: string, projectId: string): Promise<TaskImportCheck & { imported: boolean }> {
  return inTransaction(async () => {
    const { check, ids } = await checkWithIds(text, projectId);
    if (check.errors.length) return { ...check, imported: false };
    for (const label of check.created.priorities) ids.priorities.set(nameKey(label), (await taskPriorities.create({ label, color: DEFAULT_LABEL_COLOR })).id);
    for (const label of check.created.categories) ids.categories.set(nameKey(label), (await categoryForLabel('TASKS', label, DEFAULT_LABEL_COLOR)).id);
    for (const label of check.created.milestones) ids.milestones.set(nameKey(label), (await createMilestone({ projectId, label })).id);

    const rows = new Map(check.table.tasks.map((task) => [task.key, task]));
    const created = new Map<string, string>();
    for (const task of check.table.tasks) {
      const parent = task.parentKey === null ? undefined : rows.get(task.parentKey);
      created.set(task.key, (await createTask(taskInput(task, parent, { projectId, parentId: parent && created.get(parent.key), ids }))).id);
    }
    for (const block of check.table.blocks) await addTaskBlock(created.get(block.blockerKey)!, created.get(block.blockedKey)!);
    for (const relation of check.table.relations) await addTaskRelation(created.get(relation.taskKey)!, created.get(relation.otherKey)!);

    // Numbers are given by the database at the creation.
    const numbers = new Map((await prisma.task.findMany({ where: { id: { in: [...created.values()] } }, select: { id: true, number: true } })).map((task) => [task.id, task]));
    const references = new Map([...created].map(([key, id]) => [key, taskReferenceLink(numbers.get(id)!)]));
    for (const task of check.table.tasks) {
      if (task.description === null) continue;
      const replaced = withTaskReferences(task.description, references);
      if (replaced.count) await updateTask(created.get(task.key)!, { description: replaced.text });
    }
    return { ...check, imported: true };
  }, IMPORT_TIMEOUT).catch((error: unknown) => rethrowTimeout(error, IMPORT_TIMEOUT_REFUSAL));
});

/**
 * Imports a table of tasks into a project without tasks (see `importAutomated`), with the rules of the workspace it
 * made apply.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @returns {Promise<TaskImportCheck & { imported: boolean, automations: TaskAutomationReport[] }>} Check, whether the tasks were written, and the rules applied.
 */
export function importTasks(text: string, projectId: string): Promise<TaskImportCheck & { imported: boolean; automations: TaskAutomationReport[] }> {
  return collectTaskAutomationReports(async () => ({ ...(await importAutomated(text, projectId)), automations: taskAutomationReports() }));
}
