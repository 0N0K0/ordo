import {
  categoryKey,
  countOf,
  DEFAULT_LABEL_COLOR,
  DRAFT_PARENT_MESSAGE,
  effectiveTask,
  emptyTaskFields,
  groupBy,
  importedTaskInherits,
  LINK_LOOP_MESSAGE,
  marksInherited,
  nameKey,
  noTaskHours,
  reaches,
  readTaskHours,
  readTaskImport,
  roundNumber,
  TASK_IMPORT_COLUMNS,
  TASK_INHERITABLE_FIELDS,
  taskReferenceLink,
  TREE_LOOP_MESSAGE,
  withTaskReferences,
  type EffectiveTask,
  type ImportedTask,
  type TaskAutomationReport,
  type TaskImportCandidate,
  type TaskImportChange,
  type TaskImportCheck,
  type TaskImportChoice,
  type TaskImportError,
  type TaskImportInheritedField,
  type TaskImportMatch,
  type TaskImportRow,
  type TaskInheritableField,
  type TaskInheritanceContext,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { IMPORT_TIMEOUT_REFUSAL, rethrowTimeout } from '../../graphql/errors';
import { ARCHIVED_MESSAGE, findActive } from '../core/archive';
import { BY_POSITION } from '../core/ordering';
import { CATEGORY_ID, categoryIdsOf, orderedPair } from '../core/relations';
import { createMilestone } from './milestones';
import { taskPriorities } from './task-labels';
import { categoryForLabel } from '../categories/categories';
import { usableWhere } from '../categories/usable';
import { addTaskBlock, addTaskRelation, createTask, updateTask, type TaskInput } from './tasks';
import { effectiveTaskOf, effectiveTasks, frozenTask, loadTaskInheritance } from './task-inheritance';
import { automated, collectTaskAutomationReports, taskAutomationReports } from './task-automation-engine';

/** Time an import may take before it is rolled back: ten minutes (a few hundred tasks, their links and descriptions). */
const IMPORT_TIMEOUT = 600_000;

/** A value of the workspace (priority, category) or of the project (milestone) a label of the table goes to. */
interface Found {
  id: string;
  label: string;
  archivedAt: Date | null;
}

/** How an import is run: by the command line, into a project without tasks only, every row a new task. */
export interface TaskImportOptions {
  emptyProject?: boolean;
}

/** Columns of a task of the project the import reads. */
const PROJECT_TASK_SELECT = {
  id: true,
  number: true,
  label: true,
  parentId: true,
  importRef: true,
  archivedAt: true,
  draft: true,
  description: true,
  effort: true,
  inheritedFields: true,
  priorityId: true,
  milestoneId: true,
  categories: CATEGORY_ID,
} as const;

/** A task of the project as the import reads it, with the priority and milestone it goes by. */
interface ProjectTask {
  id: string;
  number: number | null;
  label: string;
  parentId: string | null;
  importRef: string | null;
  archivedAt: Date | null;
  /** A draft: a row created under it is a draft too. */
  draft: boolean;
  description: string | null;
  effort: number | null;
  inheritedFields: string[];
  priorityId: string | null;
  milestoneId: string | null;
  categoryIds: string[];
  /** Effective priority and milestone (its own, or its parent's while it inherits them). */
  effectivePriorityId: string | null;
  effectiveMilestoneId: string | null;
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
 * Id of the value of a label of the table: none for an empty cell, `undefined` for a value created by the import.
 * @param {Map<string, string>} ids Values by name key.
 * @param {string | null} label Label of the cell.
 * @returns {string | null | undefined} Value.
 */
const valueOf = (ids: Map<string, string>, label: string | null): string | null | undefined => (label === null ? null : ids.get(nameKey(label)));

/** Task a row goes to: a task of the project (its id), a new task (null), or none chosen yet (undefined). */
type Target = string | null | undefined;

/**
 * Placeholder of a new task among ids (a parent or a link not created yet): never the id of a task.
 * @param {string} key ID of its row.
 * @returns {string} Placeholder.
 */
const newTaskId = (key: string): string => `\u0000new:${key}`;

/** Fields a row inherits when it has no parent to compare with: none. */
const NO_INHERITANCE = { priority: false, milestone: false } as const;

/**
 * A task of the project as a refusal names it: « #3 « Socle » » (its label alone without number).
 * @param {{ number: number | null, label: string }} task Task.
 * @returns {string} Name.
 */
const taskName = (task: { number: number | null; label: string }): string => `${task.number === null ? '' : `#${task.number} `}« ${task.label} »`;

/** What the import writes on a task of the project a row goes to, its fields given as the row says them. */
interface RowWrites {
  label: boolean;
  effort: boolean;
  category: boolean;
  parent: boolean;
  /** Priority, milestone: inherited from its parent, its own value, or unchanged. */
  priority: 'INHERIT' | 'OWN' | null;
  milestone: 'INHERIT' | 'OWN' | null;
}

/** A table of tasks checked against its project, with what the writes need. */
interface ImportPlan {
  check: TaskImportCheck;
  ids: ValueIds;
  /** Tasks of the project by id. */
  tasks: Map<string, ProjectTask>;
  /** Task of each row, by its ID. */
  targets: Map<string, Target>;
  /** Tasks of the project by « ID d'import ». */
  byRef: Map<string, ProjectTask>;
  /** Writes of each row going to a task of the project. */
  writes: Map<string, RowWrites>;
  /** Links « bloque » and « relative à » of the table not yet there. */
  blocks: { blockerKey: string; blockedKey: string }[];
  relations: { taskKey: string; otherKey: string }[];
  /** Parent and inherited fields of each row: the labels its priority and milestone are compared with. */
  inherits: Map<string, { priority: boolean; milestone: boolean }>;
  /** Rows of a new task created as a draft (under a draft parent, as a sub-task created by hand), by their ID. */
  newDrafts: Set<string>;
}

/**
 * Tasks of the project, archived ones included, with the priority and milestone they go by.
 * @param {string} projectId Project.
 * @returns {Promise<ProjectTask[]>} Tasks, in manual order.
 */
async function projectTasks(projectId: string): Promise<ProjectTask[]> {
  const rows = await prisma.task.findMany({ where: { projectId }, select: PROJECT_TASK_SELECT, orderBy: BY_POSITION });
  const effective = rows.length ? await effectiveTasks(rows.map((row) => row.id)) : new Map();
  return rows.map(({ categories, ...row }) => ({
    ...row,
    categoryIds: categoryIdsOf(categories),
    effectivePriorityId: effective.has(row.id) ? effective.get(row.id)!.priorityId : row.priorityId,
    effectiveMilestoneId: effective.has(row.id) ? effective.get(row.id)!.milestoneId : row.milestoneId,
  }));
}

/**
 * Checks the choices of the rows to choose: a row whose task has its ID as « ID d'import » goes to it; a task chosen
 * is one of the project, without another « ID d'import », chosen for one row only.
 * @param {readonly TaskImportChoice[]} choices Choices.
 * @param {object} context Rows of the table by ID, tasks of the project by id and by « ID d'import ».
 * @param {TaskImportError[]} errors Refusals, completed.
 * @returns {Map<string, string | null>} Valid choices by ID of the row.
 */
function checkedChoices(
  choices: readonly TaskImportChoice[],
  context: { rows: Map<string, ImportedTask>; tasks: Map<string, ProjectTask>; byRef: Map<string, ProjectTask> },
  errors: TaskImportError[],
): Map<string, string | null> {
  const valid = new Map<string, string | null>();
  const chosenFor = new Map<string, ImportedTask>();
  const seen = new Set<string>();
  for (const { key, taskId } of choices) {
    const row = context.rows.get(key);
    const fail = (message: string) => errors.push({ line: row?.line ?? null, key, message });
    if (!row) {
      fail('Choix d’une ligne absente du tableau.');
      continue;
    }
    if (seen.has(key)) {
      fail('Ligne choisie deux fois.');
      continue;
    }
    seen.add(key);
    const linked = context.byRef.get(key);
    if (linked) {
      if (taskId !== linked.id) fail(`La ligne va à la tâche ${taskName(linked)}, qui a cet ID d’import : elle ne se choisit pas.`);
      continue;
    }
    if (taskId === null) {
      valid.set(key, null);
      continue;
    }
    const task = context.tasks.get(taskId);
    const other = chosenFor.get(taskId);
    if (!task) fail('La tâche choisie n’est pas une tâche du projet.');
    else if (task.importRef !== null) fail(`La tâche ${taskName(task)} a déjà l’ID d’import « ${task.importRef} ».`);
    else if (other) fail(`La tâche ${taskName(task)} est déjà choisie pour la ligne ${other.line}.`);
    else {
      chosenFor.set(taskId, row);
      valid.set(key, taskId);
    }
  }
  return valid;
}

/** Field of the import shown for each field a task placed under a parent inherits (the project and the columns of the table aside). */
const ADOPTED_FIELDS: Partial<Record<TaskInheritableField, TaskImportInheritedField>> = {
  ASSIGNEES: 'assignees',
  BENEFICIARIES: 'beneficiaries',
  SLOT_CONDITION: 'slotCondition',
  HOURS: 'hours',
  MIN_DATE: 'minDate',
  DEADLINE: 'deadline',
  LOCATION: 'location',
};

/**
 * Inheritance of the tasks once the table is written, from the inheritance before it: the rows in order, each task
 * of the project with its parent, priority and milestone as its row writes them (`RowWrites`; made top-level, its
 * inherited fields made its own, `frozenTask`; a top-level one placed under a parent, its empty fields inherited, as
 * a move does), each new task added (its placeholder id) as its creation makes it, a milestone or priority to create
 * known by a placeholder (no date). The rows still to choose change nothing.
 * @param {TaskInheritanceContext} context Inheritance before the import.
 * @param {object} plan Rows of the table in order, ID of each one (`idOf`), new rows, writes, inherited fields, values by name key, project.
 * @returns {TaskInheritanceContext} Inheritance after it.
 */
function importedInheritance(
  context: TaskInheritanceContext,
  plan: { rows: readonly ImportedTask[]; idOf: (key: string) => string | undefined; isNew: (key: string) => boolean; writes: Map<string, RowWrites>; inherits: Map<string, { priority: boolean; milestone: boolean }>; ids: ValueIds; projectId: string },
): TaskInheritanceContext {
  const tasks = new Map(context.tasks);
  const working: TaskInheritanceContext = { ...context, tasks };
  const valueId = (values: Map<string, string>, label: string | null) => valueOf(values, label) ?? (label === null ? null : `\u0000new:${nameKey(label)}`);
  for (const row of plan.rows) {
    const id = plan.idOf(row.key);
    if (id === undefined) continue;
    const parentKeyId = row.parentKey === null ? null : plan.idOf(row.parentKey);
    const values = { priorityId: valueId(plan.ids.priorities, row.priority), milestoneId: valueId(plan.ids.milestones, row.milestone) };
    const current = tasks.get(id);
    if (plan.isNew(row.key) || !current) {
      const inherited = plan.inherits.get(row.key) ?? NO_INHERITANCE;
      const parentId = parentKeyId ?? null;
      const own = [...(inherited.priority ? [] : ['PRIORITY']), ...(inherited.milestone ? [] : ['MILESTONE'])];
      tasks.set(id, {
        id,
        parentId,
        inheritedFields: parentId === null ? [] : TASK_INHERITABLE_FIELDS.filter((field) => !own.includes(field)),
        projectId: plan.projectId,
        priorityId: inherited.priority ? null : values.priorityId,
        milestoneId: inherited.milestone ? null : values.milestoneId,
        minDate: null,
        deadline: null,
        slotCondition: null,
        hours: noTaskHours(),
        location: null,
        locationLat: null,
        locationLon: null,
        assigneeIds: [],
        beneficiaryIds: [],
        beneficiaryRelationIds: [],
        sprintIds: [],
      });
      continue;
    }
    const parentId = parentKeyId === undefined ? current.parentId : parentKeyId;
    let task = current;
    if (parentId === null && current.parentId !== null) task = frozenTask(current, effectiveTask(current, working));
    else if (parentId !== null && current.parentId === null) task = { ...current, inheritedFields: emptyTaskFields(current) };
    const inheritedFields = new Set<string>(task.inheritedFields);
    const write = plan.writes.get(row.key);
    task = { ...task, parentId };
    for (const [field, key] of [['PRIORITY', 'priorityId'], ['MILESTONE', 'milestoneId']] as const) {
      const how = write?.[field === 'PRIORITY' ? 'priority' : 'milestone'];
      if (how === 'INHERIT') inheritedFields.add(field);
      if (how === 'OWN') {
        inheritedFields.delete(field);
        task = { ...task, [key]: values[key] };
      }
    }
    tasks.set(id, { ...task, inheritedFields: parentId === null ? [] : [...inheritedFields] });
  }
  return working;
}

/**
 * Fields out of the table each top-level task placed under a parent inherits from it, as a move does: those without a
 * value of its own (`emptyTaskFields`), shown with the value it goes by once the table is written
 * (`importedInheritance`: the milestones, parents and moves of the rows above it applied), people by their names, days
 * YYYY-MM-DD, « Celle de la tâche parente » for a slot condition, « Celles de la tâche parente » for hours; before:
 * empty, or the date it shows now (from its milestone, sprint or project), the same date not shown; a value it does not
 * go by then is not shown.
 * @param {readonly string[]} adopted Rows placed under a parent, by their ID.
 * @param {Map<string, Target>} targets Task of each row.
 * @param {(context: TaskInheritanceContext) => TaskInheritanceContext} imported Inheritance once the table is written, from the one before.
 * @returns {Promise<Map<string, TaskImportChange[]>>} Changes of each row.
 */
async function adoptedChanges(adopted: readonly string[], targets: Map<string, Target>, imported: (context: TaskInheritanceContext) => TaskInheritanceContext): Promise<Map<string, TaskImportChange[]>> {
  const context = await loadTaskInheritance();
  const final = imported(context);
  type Value = string | readonly string[];
  const found = new Map<string, { field: TaskImportInheritedField; before: string; value: Value }[]>();
  const contributorIds = new Set<string>();
  const relationIds = new Set<string>();
  for (const key of adopted) {
    const taskId = targets.get(key) as string;
    const own = context.tasks.get(taskId);
    const current = effectiveTaskOf(context, taskId);
    const after = effectiveTaskOf(final, taskId);
    if (!own || !current || !after) continue;
    const values: { field: TaskImportInheritedField; before: string; value: Value }[] = [];
    for (const empty of emptyTaskFields(own)) {
      const field = ADOPTED_FIELDS[empty];
      if (!field) continue;
      const of = (task: EffectiveTask) => ({
        assignees: task.assigneeIds,
        beneficiaries: [...task.beneficiaryIds, ...task.beneficiaryRelationIds],
        slotCondition: task.slotCondition ? 'Celle de la tâche parente' : '',
        hours: readTaskHours(task.hours).cases.length ? 'Celles de la tâche parente' : '',
        minDate: task.minDate ?? '',
        deadline: task.deadline ?? '',
        location: task.location ?? '',
      })[field];
      const value = of(after);
      if (!value.length) continue;
      // Its dates as they show now (those of its milestone, its sprint, its project), the others empty.
      const before = field === 'minDate' || field === 'deadline' ? (of(current) as string) : '';
      if (before === value) continue;
      if (typeof value !== 'string') value.forEach((id) => (field === 'beneficiaries' && after.beneficiaryRelationIds.includes(id) ? relationIds : contributorIds).add(id));
      values.push({ field, before, value });
    }
    found.set(key, values);
  }
  const [contributors, relations] = await Promise.all([
    contributorIds.size ? prisma.contributor.findMany({ where: { id: { in: [...contributorIds] } }, select: { id: true, name: true } }) : [],
    relationIds.size ? prisma.treasuryRelation.findMany({ where: { id: { in: [...relationIds] } }, select: { id: true, name: true } }) : [],
  ]);
  const names = new Map([...contributors, ...relations].map((person) => [person.id, person.name]));
  const text = (value: Value) => (typeof value === 'string' ? value : value.map((id) => names.get(id) ?? id).join(', '));
  return new Map([...found].map(([key, values]) => [key, values.map(({ field, before, value }) => ({ field, before: before || null, after: text(value), inherited: true }))]));
}

/**
 * Task of each row: the task of the project with its ID as « ID d'import »; else the one chosen (a task, or a new
 * one); else, under the row of a new task, a new task; else the single task of the project of the same label
 * (`nameKey`) and the same parent (that of its row), with no « ID d'import » and not chosen for another row. No
 * candidate, several, a parent still to choose, or a task found for several rows: to choose.
 * @param {readonly ImportedTask[]} rows Rows of the table, parents first.
 * @param {readonly ProjectTask[]} tasks Tasks of the project.
 * @param {object} context Tasks of the project by « ID d'import », choices checked.
 * @returns {Map<string, { match: TaskImportMatch, target: Target, candidates: ProjectTask[] }>} Task of each row, by its ID.
 */
function matchedRows(
  rows: readonly ImportedTask[],
  tasks: readonly ProjectTask[],
  context: { byRef: Map<string, ProjectTask>; choices: Map<string, string | null> },
): Map<string, { match: TaskImportMatch; target: Target; candidates: ProjectTask[] }> {
  const chosen = new Set([...context.choices.values()].filter((id): id is string => id !== null));
  const shared = new Set<string>();
  for (;;) {
    const found = new Map<string, { match: TaskImportMatch; target: Target; candidates: ProjectTask[] }>();
    for (const row of rows) {
      const linked = context.byRef.get(row.key);
      if (linked) {
        found.set(row.key, { match: 'IMPORT_REF', target: linked.id, candidates: [] });
        continue;
      }
      if (context.choices.has(row.key)) {
        const taskId = context.choices.get(row.key)!;
        found.set(row.key, { match: taskId === null ? 'NEW' : 'CHOSEN', target: taskId, candidates: [] });
        continue;
      }
      // Its parent: none, the task of its row, or a task out of the table. Under the row of a new task: a new task too
      // (no task of the project is under it).
      let parent: string | null | undefined = null;
      if (row.parentKey !== null) {
        const parentRow = found.get(row.parentKey);
        if (parentRow?.target === null) {
          found.set(row.key, { match: 'NEW', target: null, candidates: [] });
          continue;
        }
        parent = parentRow ? parentRow.target : context.byRef.get(row.parentKey)?.id;
      }
      const candidates = tasks.filter((task) => task.importRef === null && !chosen.has(task.id) && nameKey(task.label) === nameKey(row.label) && (parent === undefined || task.parentId === parent));
      const single = candidates.length === 1 && parent !== undefined && !shared.has(candidates[0].id);
      found.set(row.key, single ? { match: 'LABEL', target: candidates[0].id, candidates: [] } : { match: 'TO_CHOOSE', target: undefined, candidates });
    }
    const byTask = groupBy([...found.values()].filter((item) => item.match === 'LABEL'), (item) => item.target!);
    const twice = [...byTask].filter(([, items]) => items.length > 1).map(([id]) => id);
    if (!twice.length) return found;
    twice.forEach((id) => shared.add(id));
  }
}

/**
 * Reads a table of tasks and checks it against its destination project, nothing written (a project linked to a GitHub
 * board included: the writes go through the usual services, which send them); a priority, a category or a milestone of the table whose only
 * value of that name is archived is refused (restore it first). Each row goes to a task of the project
 * (`matchedRows`) or to a new task, the columns of the table replacing its values (an empty cell empties the field); a
 * task archived is refused when it would change, get a link, or a sub-task; a parent or a link making a loop is
 * refused; an active task moved under a draft is refused, a new task under a draft is created a draft. Links already
 * there are kept, those of the table added.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project (active).
 * @param {readonly TaskImportChoice[]} choices Task of the rows chosen by hand.
 * @param {TaskImportOptions} options Command line: a project without tasks only, every row a new task.
 * @returns {Promise<ImportPlan>} Check, and what the writes need.
 */
async function planImport(text: string, projectId: string, choices: readonly TaskImportChoice[], options: TaskImportOptions): Promise<ImportPlan> {
  const project = await findActive(prisma.project, projectId, 'Projet');
  const list = await projectTasks(project.id);
  const tasks = new Map(list.map((task) => [task.id, task]));
  const byRef = new Map(list.flatMap((task) => (task.importRef === null ? [] : [[task.importRef, task] as const])));
  const table = readTaskImport(text, new Set(byRef.keys()));
  const errors = [...table.errors];
  if (options.emptyProject && list.length) errors.push({ line: null, key: null, message: `Le projet contient déjà ${countOf(list.length, 'tâche')} (archivées comprises) : l’import ne se fait que dans un projet sans tâche.` });
  const select = { id: true, label: true, archivedAt: true } as const;
  const [allPriorities, allMilestones, allCategories] = await Promise.all([
    prisma.taskPriority.findMany({ select }),
    prisma.milestone.findMany({ where: { projectId: project.id }, select, orderBy: BY_POSITION }),
    prisma.category.findMany({ select: { ...select, parentId: true } }),
  ]);
  const priorities = matchLabels(table.priorities, allPriorities, 'Priorité', errors);
  const milestones = matchLabels(table.milestones, allMilestones, 'Jalon', errors);
  const categories = matchLabels(table.categories, await prisma.category.findMany({ where: usableWhere('TASKS'), select }), 'Catégorie', errors, categoryKey);
  // A category missing among those of the tasks takes the one of its name at the top level (`categoryForLabel`): never
  // an archived one (restore it first).
  categories.missing = categories.missing.filter((label) => {
    const archived = allCategories.find((category) => category.parentId === null && category.archivedAt !== null && categoryKey(category.label) === categoryKey(label));
    if (archived) errors.push({ line: null, key: null, message: `Catégorie « ${archived.label} » : ${ARCHIVED_MESSAGE}` });
    return !archived;
  });
  const ids: ValueIds = { priorities: priorities.ids, milestones: milestones.ids, categories: categories.ids };

  const rowsByKey = new Map(table.tasks.map((task) => [task.key, task]));
  // The command line: every row a new task, in a project without tasks (refused otherwise, no row to match).
  let given = choices;
  if (options.emptyProject) given = list.length ? [] : table.tasks.map((task) => ({ key: task.key, taskId: null }));
  const matched = matchedRows(table.tasks, list, { byRef, choices: checkedChoices(given, { rows: rowsByKey, tasks, byRef }, errors) });
  const targets = new Map<string, Target>([...matched].map(([key, item]) => [key, item.target]));
  /** Task of an ID of the table or of an « ID d'import » of the project: its id, a placeholder for a new one, none while to choose. */
  const idOf = (key: string): string | undefined => {
    if (!rowsByKey.has(key)) return byRef.get(key)?.id;
    const target = targets.get(key);
    return target === null ? newTaskId(key) : target;
  };

  // Values a sub-task compares its own with: those of its parent's row, or those a task out of the table goes by.
  const labelOf = (values: readonly { id: string; label: string }[], id: string | null) => (id === null ? null : (values.find((value) => value.id === id)?.label ?? null));
  const inherits = new Map<string, { priority: boolean; milestone: boolean }>();
  for (const row of table.tasks) {
    if (row.parentKey === null) continue;
    const parentRow = rowsByKey.get(row.parentKey);
    const outside = parentRow ? null : byRef.get(row.parentKey);
    const parent = parentRow ?? (outside && { priority: labelOf(allPriorities, outside.effectivePriorityId), milestone: labelOf(allMilestones, outside.effectiveMilestoneId) });
    if (parent) inherits.set(row.key, importedTaskInherits(row, parent));
  }
  const ownValues = [...inherits.values()].filter((inherited) => !(inherited.priority && inherited.milestone)).length;

  // Parents of every task once imported (for the loops): those of the workspace, those the rows give.
  const parents = new Map((await prisma.task.findMany({ select: { id: true, parentId: true } })).map((task) => [task.id, task.parentId]));
  for (const row of table.tasks) {
    const id = idOf(row.key);
    if (id !== undefined) parents.set(id, row.parentKey === null ? null : (idOf(row.parentKey) ?? parents.get(id) ?? null));
  }
  const taskLabel = (id: string | null) => (id === null ? null : (tasks.get(id)?.label ?? null));
  const outsideParents = new Map(
    (await prisma.task.findMany({ where: { id: { in: list.flatMap((task) => (task.parentId && !tasks.has(task.parentId) ? [task.parentId] : [])) } }, select: { id: true, label: true } })).map((task) => [task.id, task.label]),
  );
  const archived = (id: string | undefined) => (id === undefined ? undefined : tasks.get(id)?.archivedAt ? tasks.get(id) : undefined);

  // Descriptions as written: the IDs of the table and of the project replaced by the reference of their task; that of
  // a new task (or of one still to choose), not known yet, marked: always a change, shown as its ID.
  const unknownReference = (key: string) => `\u0000${key}\u0000`;
  const references = new Map(
    [...rowsByKey.keys(), ...byRef.keys()].map((key) => {
      const task = tasks.get(idOf(key) ?? '');
      return [key, task ? taskReferenceLink(task) : unknownReference(key)] as const;
    }),
  );

  // Drafts once imported: a task of the project keeps its state; a new task under a draft (a task, or a new one under
  // one) is created a draft, as a sub-task created by hand.
  const newDrafts = new Set<string>();
  const isDraft = (key: string): boolean => {
    const target = targets.get(key);
    if (target === null) return newDrafts.has(key);
    const id = rowsByKey.has(key) ? target : byRef.get(key)?.id;
    return Boolean(id && tasks.get(id)?.draft);
  };
  for (const row of table.tasks) if (targets.get(row.key) === null && row.parentKey !== null && isDraft(row.parentKey)) newDrafts.add(row.key);

  const writes = new Map<string, RowWrites>();
  const rows: TaskImportRow[] = [];
  for (const row of table.tasks) {
    const item = matched.get(row.key)!;
    const fail = (message: string) => errors.push({ line: row.line, key: row.key, message });
    const parentId = row.parentKey === null ? null : (idOf(row.parentKey) ?? undefined);
    const candidates: TaskImportCandidate[] = item.candidates.map((task: ProjectTask) => ({ id: task.id, number: task.number, label: task.label, archived: task.archivedAt !== null }));
    const changes: TaskImportChange[] = [];
    const task = typeof item.target === 'string' ? tasks.get(item.target) : undefined;
    const parentArchived = row.parentKey === null ? undefined : archived(parentId ?? undefined);
    if (task) {
      const inherited = inherits.get(row.key) ?? NO_INHERITANCE;
      const parentChanged = parentId !== undefined && parentId !== task.parentId;
      const fieldWrite = (field: 'PRIORITY' | 'MILESTONE', current: string | null, wanted: string | null | undefined, inherit: boolean): 'INHERIT' | 'OWN' | null => {
        const inheritsNow = marksInherited(task, field);
        if (inherit) return inheritsNow && !parentChanged ? null : 'INHERIT';
        // Placed under a parent: an empty field not given would inherit (as at its creation): given, empty included.
        const adopted = parentChanged && task.parentId === null;
        return inheritsNow || adopted || current !== wanted ? 'OWN' : null;
      };
      const wantedCategory = valueOf(ids.categories, row.category);
      const write: RowWrites = {
        label: task.label !== row.label,
        effort: task.effort !== (row.effort === null ? null : roundNumber(row.effort)),
        category: row.category === null ? task.categoryIds.length > 0 : !(task.categoryIds.length === 1 && task.categoryIds[0] === wantedCategory),
        parent: parentChanged,
        priority: fieldWrite('PRIORITY', task.priorityId, valueOf(ids.priorities, row.priority), inherited.priority),
        milestone: fieldWrite('MILESTONE', task.milestoneId, valueOf(ids.milestones, row.milestone), inherited.milestone),
      };
      // A field only inherited again, or made its own, its value the same: written, not shown as a change.
      writes.set(row.key, write);
      if (write.label) changes.push({ field: 'label', before: task.label, after: row.label });
      const description = row.description === null ? null : withTaskReferences(row.description, references).text;
      if ((task.description || null) !== description) changes.push({ field: 'description', before: task.description || null, after: description && description.split('\u0000').join('') });
      if (write.effort) changes.push({ field: 'effort', before: task.effort, after: row.effort === null ? null : roundNumber(row.effort) });
      const before = { priority: labelOf(allPriorities, task.effectivePriorityId), milestone: labelOf(allMilestones, task.effectiveMilestoneId) };
      const after = { priority: labelOf(allPriorities, valueOf(ids.priorities, row.priority) ?? null) ?? row.priority, milestone: labelOf(allMilestones, valueOf(ids.milestones, row.milestone) ?? null) ?? row.milestone };
      if (before.priority !== after.priority) changes.push({ field: 'priority', before: before.priority, after: after.priority });
      if (before.milestone !== after.milestone) changes.push({ field: 'milestone', before: before.milestone, after: after.milestone });
      if (write.category) changes.push({ field: 'category', before: task.categoryIds.map((id) => labelOf(allCategories, id)).join(', ') || null, after: labelOf(allCategories, wantedCategory ?? null) ?? row.category });
      if (write.parent) {
        const newParent = parentId === null || parentId === undefined ? null : (taskLabel(parentId) ?? rowsByKey.get(row.parentKey!)?.label ?? null);
        changes.push({ field: 'parent', before: task.parentId === null ? null : (taskLabel(task.parentId) ?? outsideParents.get(task.parentId) ?? null), after: newParent });
      }
      // Archived: refused as soon as it would be written, a change shown or not.
      if ((changes.length || Object.values(write).some(Boolean)) && task.archivedAt) fail(`Tâche ${taskName(task)} : ${ARCHIVED_MESSAGE}`);
    }
    // Under its parent: an archived one refused, a loop refused.
    if ((item.target === null || task?.parentId !== parentId) && parentArchived) fail(`${TASK_IMPORT_COLUMNS.parent} « ${row.parentKey} » : ${ARCHIVED_MESSAGE}`);
    // An active task of the project moved under a draft: refused, as any move (`assertParentAllows`).
    if (task && !task.draft && task.parentId !== parentId && row.parentKey !== null && isDraft(row.parentKey)) fail(`${TASK_IMPORT_COLUMNS.parent} « ${row.parentKey} » : ${DRAFT_PARENT_MESSAGE}`);
    const id = idOf(row.key);
    if (id !== undefined && parentId) {
      const seen = new Set<string>();
      let up: string | null | undefined = parentId;
      while (up && !seen.has(up) && up !== id) {
        seen.add(up);
        up = parents.get(up);
      }
      if (up === id) fail(`${TASK_IMPORT_COLUMNS.parent} « ${row.parentKey} » : ${TREE_LOOP_MESSAGE}`);
    }
    rows.push({ line: row.line, key: row.key, label: row.label, match: item.match, taskId: typeof item.target === 'string' ? item.target : null, candidates, changes });
  }

  // Top-level tasks placed under a parent: their fields out of the table without a value of their own inherit it,
  // shown as they go once the whole table is written.
  const adopted = table.tasks.flatMap((row) => {
    const target = targets.get(row.key);
    return typeof target === 'string' && row.parentKey !== null && idOf(row.parentKey) && tasks.get(target)?.parentId === null ? [row.key] : [];
  });
  if (adopted.length) {
    const imported = (context: TaskInheritanceContext) => importedInheritance(context, { rows: table.tasks, idOf, isNew: (key) => targets.get(key) === null, writes, inherits, ids, projectId: project.id });
    const inheritedChanges = await adoptedChanges(adopted, targets, imported);
    for (const row of rows) row.changes.push(...(inheritedChanges.get(row.key) ?? []));
  }

  // Links of the table not yet there: added (those already there stay, even when the table leaves them out).
  const [existingBlocks, existingRelations] = await Promise.all([
    prisma.taskBlock.findMany({ select: { blockerId: true, blockedId: true } }),
    prisma.taskRelation.findMany({ where: { OR: [{ taskAId: { in: [...tasks.keys()] } }, { taskBId: { in: [...tasks.keys()] } }] }, select: { taskAId: true, taskBId: true } }),
  ]);
  const blocked = new Map<string, string[]>();
  for (const link of existingBlocks) blocked.set(link.blockerId, [...(blocked.get(link.blockerId) ?? []), link.blockedId]);
  const linkFail = (rowKey: string, column: string, key: string, message: string) => errors.push({ line: rowsByKey.get(rowKey)?.line ?? null, key: rowKey, message: `${column} : « ${key} » : ${message}` });
  // A link touching an archived task: refused (its row, its column, the other end).
  const archivedLink = (ends: [string, string], rowKey: string, column: string, key: string): boolean => {
    const archivedEnd = archived(ends[0]) ?? archived(ends[1]);
    if (archivedEnd) linkFail(rowKey, column, key, `tâche « ${archivedEnd.label} » : ${ARCHIVED_MESSAGE}`);
    return Boolean(archivedEnd);
  };
  const blocks: ImportPlan['blocks'] = [];
  for (const block of table.blocks) {
    const [blocker, blockedId] = [idOf(block.blockerKey), idOf(block.blockedKey)];
    if (blocker === undefined || blockedId === undefined) {
      blocks.push(block);
      continue;
    }
    if (blocked.get(blocker)?.includes(blockedId)) continue;
    if (archivedLink([blocker, blockedId], block.blockedKey, TASK_IMPORT_COLUMNS.blockedBy, block.blockerKey)) continue;
    if (reaches((from) => blocked.get(from) ?? [], [blockedId], blocker)) linkFail(block.blockedKey, TASK_IMPORT_COLUMNS.blockedBy, block.blockerKey, LINK_LOOP_MESSAGE);
    else {
      blocked.set(blocker, [...(blocked.get(blocker) ?? []), blockedId]);
      blocks.push(block);
    }
  }
  const related = new Set(existingRelations.map((link) => `${link.taskAId}\n${link.taskBId}`));
  const relations: ImportPlan['relations'] = [];
  for (const relation of table.relations) {
    const [one, other] = [idOf(relation.taskKey), idOf(relation.otherKey)];
    if (one !== undefined && other !== undefined) {
      if (related.has(orderedPair(one, other).join('\n'))) continue;
      if (archivedLink([one, other], relation.taskKey, TASK_IMPORT_COLUMNS.related, relation.otherKey)) continue;
    }
    relations.push(relation);
  }

  const matchedCount = rows.filter((row) => row.taskId !== null);
  return {
    check: {
      project: { id: project.id, label: project.label },
      table,
      created: { priorities: priorities.missing, milestones: milestones.missing, categories: categories.missing },
      ownValues,
      rows,
      summary: {
        created: rows.filter((row) => row.match === 'NEW').length,
        updated: matchedCount.filter((row) => row.changes.length).length,
        unchanged: matchedCount.filter((row) => !row.changes.length).length,
        blocks: blocks.length,
        relations: relations.length,
      },
      errors: errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0)),
    },
    ids,
    tasks,
    targets,
    byRef,
    writes,
    blocks,
    relations,
    inherits,
    newDrafts,
  };
}

/**
 * Reads a table of tasks and checks it against its destination project, nothing written (the simulation of an
 * import): the task each row goes to and what it changes, the rows still to choose, the refusals.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @param {readonly TaskImportChoice[]} [choices] Task of the rows chosen by hand. Optional. Default = none.
 * @param {TaskImportOptions} [options] Command line: a project without tasks only, every row a new task. Optional.
 * @returns {Promise<TaskImportCheck>} Check.
 */
export async function checkTaskImport(text: string, projectId: string, choices: readonly TaskImportChoice[] = [], options: TaskImportOptions = {}): Promise<TaskImportCheck> {
  return (await planImport(text, projectId, choices, options)).check;
}

/**
 * Fields of a row as the usual writes take them: its label, effort and category; its priority and milestone, or the
 * fields it inherits from its parent instead (when they are those of its parent, same name).
 * @param {ImportedTask} row Row.
 * @param {{ priority: boolean, milestone: boolean }} inherited Fields it inherits.
 * @param {ValueIds} ids Values by name key, those created included.
 * @returns {{ input: TaskInput & { label: string }, inherit: TaskInheritableField[] }} Input, and the fields inherited.
 */
function rowInput(row: ImportedTask, inherited: { priority: boolean; milestone: boolean }, ids: ValueIds): { input: TaskInput & { label: string }; inherit: TaskInheritableField[] } {
  return {
    input: {
      label: row.label,
      effort: row.effort,
      categoryIds: row.category === null ? [] : [valueOf(ids.categories, row.category)!],
      ...(!inherited.priority && { priorityId: valueOf(ids.priorities, row.priority) ?? null }),
      ...(!inherited.milestone && { milestoneId: valueOf(ids.milestones, row.milestone) ?? null }),
    },
    inherit: [...(inherited.priority ? (['PRIORITY'] as const) : []), ...(inherited.milestone ? (['MILESTONE'] as const) : [])],
  };
}

/**
 * Changes of a task of the project its row writes (`RowWrites`): only the fields that change.
 * @param {ImportedTask} row Row.
 * @param {RowWrites} write Fields written.
 * @param {object} context Fields it inherits, values by name key, its parent.
 * @returns {TaskInput} Changes (empty: none).
 */
function rowChanges(row: ImportedTask, write: RowWrites, context: { inherited: { priority: boolean; milestone: boolean }; ids: ValueIds; parentId: string | null }): TaskInput {
  const { input } = rowInput(row, context.inherited, context.ids);
  const inherit = [...(write.priority === 'INHERIT' ? (['PRIORITY'] as const) : []), ...(write.milestone === 'INHERIT' ? (['MILESTONE'] as const) : [])];
  return {
    ...(write.label && { label: input.label }),
    ...(write.effort && { effort: input.effort }),
    ...(write.category && { categoryIds: input.categoryIds }),
    ...(write.parent && { parentId: context.parentId }),
    ...(write.priority === 'OWN' && { priorityId: input.priorityId ?? null }),
    ...(write.milestone === 'OWN' && { milestoneId: input.milestoneId ?? null }),
    ...(inherit.length && { inherit }),
  };
}

/**
 * Imports a table of tasks into a project, all or nothing (one transaction): checked first as `checkTaskImport`
 * (nothing written while a refusal or a row to choose remains); the priorities, milestones and categories missing
 * created (a category: `categoryForLabel`); in the order of the table, a new task created at the end of the manual
 * order through the usual creation, a task of the project changed through the usual change (its fields of the table
 * only, its parent included); each keeps the ID of its row as « ID d'import »; the links « bloque » and « relative
 * à » missing added; then, in the descriptions, the IDs of the table and of the project replaced by a reference to
 * their task (« [#9](?task=<id>) »). The rules of the workspace apply once, after it.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @param {readonly TaskImportChoice[]} choices Task of the rows chosen by hand.
 * @param {TaskImportOptions} options Command line: a project without tasks only, every row a new task.
 * @returns {Promise<TaskImportCheck & { imported: boolean }>} Check, and whether the tasks were written.
 */
const importAutomated = automated(async function importTasks(text: string, projectId: string, choices: readonly TaskImportChoice[], options: TaskImportOptions): Promise<TaskImportCheck & { imported: boolean }> {
  return inTransaction(async () => {
    const plan = await planImport(text, projectId, choices, options);
    const { check, ids } = plan;
    const toChoose = check.rows.filter((row) => row.match === 'TO_CHOOSE').map((row) => ({ line: row.line, key: row.key, message: 'Ligne à choisir : une tâche du projet ou « Nouvelle tâche ».' }));
    // The rows to choose told once the other refusals are gone.
    if (check.errors.length) return { ...check, imported: false };
    if (toChoose.length) return { ...check, errors: toChoose, imported: false };
    for (const label of check.created.priorities) ids.priorities.set(nameKey(label), (await taskPriorities.create({ label, color: DEFAULT_LABEL_COLOR })).id);
    for (const label of check.created.categories) ids.categories.set(nameKey(label), (await categoryForLabel('TASKS', label, DEFAULT_LABEL_COLOR)).id);
    for (const label of check.created.milestones) ids.milestones.set(nameKey(label), (await createMilestone({ projectId, label })).id);

    const rows = new Map(check.table.tasks.map((task) => [task.key, task]));
    const written = new Map<string, string>();
    const idOf = (key: string) => written.get(key) ?? plan.byRef.get(key)!.id;
    for (const row of check.table.tasks) {
      const parentId = row.parentKey === null ? null : idOf(row.parentKey);
      const inherited = plan.inherits.get(row.key) ?? NO_INHERITANCE;
      const target = plan.targets.get(row.key)!;
      if (target === null) {
        const { input } = rowInput(row, inherited, ids);
        written.set(row.key, (await createTask({ ...input, description: row.description, ...(parentId === null ? { projectId } : { parentId }) }, plan.newDrafts.has(row.key))).id);
      } else {
        written.set(row.key, target);
        const changes = rowChanges(row, plan.writes.get(row.key)!, { inherited, ids, parentId });
        if (Object.keys(changes).length) await updateTask(target, changes);
      }
      if (plan.tasks.get(written.get(row.key)!)?.importRef !== row.key) await prisma.task.update({ where: { id: written.get(row.key)! }, data: { importRef: row.key } });
    }
    for (const block of plan.blocks) await addTaskBlock(idOf(block.blockerKey), idOf(block.blockedKey));
    for (const relation of plan.relations) await addTaskRelation(idOf(relation.taskKey), idOf(relation.otherKey));

    // Numbers of the new tasks are given by the database at the creation.
    const keys = [...rows.keys(), ...[...plan.byRef.keys()].filter((key) => !rows.has(key))];
    const numbers = new Map((await prisma.task.findMany({ where: { id: { in: keys.map(idOf) } }, select: { id: true, number: true } })).map((task) => [task.id, task]));
    const references = new Map(keys.map((key) => [key, taskReferenceLink(numbers.get(idOf(key))!)]));
    for (const row of check.table.tasks) {
      const target = plan.targets.get(row.key);
      const replaced = row.description === null ? { text: null, count: 0 } : withTaskReferences(row.description, references);
      // A new task was created with its description as written; a task of the project gets the one of its row.
      const current = target ? plan.tasks.get(target)!.description || null : row.description;
      if (replaced.text !== current) await updateTask(idOf(row.key), { description: replaced.text });
    }
    return { ...check, imported: true };
  }, IMPORT_TIMEOUT).catch((error: unknown) => rethrowTimeout(error, IMPORT_TIMEOUT_REFUSAL));
});

/**
 * Imports a table of tasks into a project (see `importAutomated`), with the rules of the workspace it made apply.
 * @param {string} text CSV text.
 * @param {string} projectId Destination project.
 * @param {readonly TaskImportChoice[]} [choices] Task of the rows chosen by hand. Optional. Default = none.
 * @param {TaskImportOptions} [options] Command line: a project without tasks only, every row a new task. Optional.
 * @returns {Promise<TaskImportCheck & { imported: boolean, automations: TaskAutomationReport[] }>} Check, whether the tasks were written, and the rules applied.
 */
export function importTasks(text: string, projectId: string, choices: readonly TaskImportChoice[] = [], options: TaskImportOptions = {}): Promise<TaskImportCheck & { imported: boolean; automations: TaskAutomationReport[] }> {
  return collectTaskAutomationReports(async () => ({ ...(await importAutomated(text, projectId, choices, options)), automations: taskAutomationReports() }));
}
