import { TASK_INHERITED_COLUMNS, coveredBy, isOwnException, marksInherited, readTaskHours, taskNumbered, type ScheduleException, type TaskHours, type TaskInheritableField } from '@ordo/shared';
import { inheritedRow, originOf } from '../../../components/inheritance/inheritance';
import type { InheritableFieldOption } from '../../../components/inheritance/InheritanceForm';
import type { InheritedFieldState } from '../../../components/inheritance/InheritedField';
import type { TaskFieldsFragment } from '../../../graphql/graphql';
import type { TaskInputValues } from '../api';

/** Name of each inherited field of a task, in the « Héritage » form. */
export const TASK_FIELD_LABELS: Record<TaskInheritableField, string> = {
  PROJECT: 'Projet',
  PRIORITY: 'Priorité',
  MILESTONE: 'Jalon',
  ASSIGNEES: 'Assignés',
  BENEFICIARIES: 'Bénéficiaires',
  MIN_DATE: 'Ouverture',
  DEADLINE: 'Échéance',
  SLOT_CONDITION: 'Créneaux',
  HOURS: 'Horaires',
  LOCATION: 'Lieu',
};

/** Inherited fields of a task offered by « Héritage… » (its project is never emptied). */
export const TASK_INHERITANCE_OPTIONS: InheritableFieldOption<TaskInheritableField>[] = (Object.keys(TASK_FIELD_LABELS) as TaskInheritableField[]).map((field) => ({
  field,
  label: TASK_FIELD_LABELS[field],
  required: field === 'PROJECT',
}));

/** Inherited field shown by each column of the task table. */
export const TASK_CELL_FIELDS: Partial<Record<string, TaskInheritableField>> = {
  project: 'PROJECT',
  priority: 'PRIORITY',
  milestone: 'MILESTONE',
  assignees: 'ASSIGNEES',
  beneficiaries: 'BENEFICIARIES',
  minDate: 'MIN_DATE',
  deadline: 'DEADLINE',
  slots: 'SLOT_CONDITION',
  hours: 'HOURS',
  location: 'LOCATION',
};

/**
 * Task as the screens read it: each inherited field takes the value it goes by (`effective`), so
 * its cells, panel, filters, sorts, groups and exports show what it follows; an inherited « Ouverture » or « Échéance »
 * holds its parent's (one from its milestone, project or sprint stays shown in place, `inheritedDateHint`).
 * @param {TaskFieldsFragment} task Task as the API gives it.
 * @returns {TaskFieldsFragment} Task.
 */
export function taskRow(task: TaskFieldsFragment): TaskFieldsFragment {
  const row = inheritedRow(task, TASK_INHERITED_COLUMNS as Partial<Record<string, readonly (keyof TaskFieldsFragment)[]>>);
  const fromParent = (field: 'MIN_DATE' | 'DEADLINE') => originOf(task, field)?.source === 'PARENT';
  // eslint-disable-next-line no-restricted-syntax -- taskRow itself: the dates its parent goes by.
  const { minDate, deadline } = task.effective;
  return {
    ...row,
    ...(marksInherited(task, 'MIN_DATE') && { minDate: fromParent('MIN_DATE') ? minDate : null }),
    ...(marksInherited(task, 'DEADLINE') && { deadline: fromParent('DEADLINE') ? deadline : null }),
  };
}

/**
 * State and actions of an inherited field of a task in its panel (`InheritedField`): « Vider » (`clear`) and
 * « Rétablir l'héritage » (`inherit`), saved at once as every field of the panel.
 * @param {TaskFieldsFragment} task Task.
 * @param {TaskInheritableField} field Field.
 * @param {(input: Omit<TaskInputValues, 'projectId'>) => void} save Saves a change of the task.
 * @returns {InheritedFieldState} State.
 */
export function taskFieldState(task: TaskFieldsFragment, field: TaskInheritableField, save: (input: Omit<TaskInputValues, 'projectId'>) => void): InheritedFieldState {
  return {
    origin: originOf(task, field),
    onClear: field === 'PROJECT' ? undefined : () => save({ clear: [field] }),
    onInherit: () => save({ inherit: [field] }),
  };
}

/**
 * Name of the parent of a task, as its inherited fields mention it (« Hérité de « #12 Écrire le devis » »).
 * @param {{ parentId: string | null }} task Task.
 * @param {ReadonlyMap<string, { number: number | null, label: string }>} taskById Tasks by id.
 * @returns {string} Name (« la tâche parente » when it is not loaded).
 */
export function taskParentName(task: { parentId: string | null }, taskById: ReadonlyMap<string, { number: number | null; label: string }>): string {
  const parent = task.parentId ? taskById.get(task.parentId) : undefined;
  return parent ? `« ${taskNumbered(parent)} »` : 'la tâche parente';
}

/**
 * Exceptions of the « Horaires » a sub-task takes from its parent (it inherits them, `HOURS`): those its parent goes by
 * (they win over its own, `withOwnExceptions`); its parent not loaded, those it goes by (`hours`) that are not its own
 * (`ownHours`, `isOwnException`). None when it does not inherit them. Shown read only.
 * @param {TaskFieldsFragment} task Task (as it goes, `taskRow`).
 * @param {ReadonlyMap<string, TaskFieldsFragment>} taskById Tasks by id (as they go).
 * @returns {ScheduleException[] | undefined} Exceptions inherited; none: it does not inherit its « Horaires ».
 */
export function inheritedHoursExceptions(task: TaskFieldsFragment, taskById: ReadonlyMap<string, TaskFieldsFragment>): ScheduleException[] | undefined {
  if (!marksInherited(task, 'HOURS')) return undefined;
  const parent = taskById.get(task.parentId!);
  if (parent) return readTaskHours(parent.hours).exceptions;
  const own = readTaskHours(task.ownHours).exceptions;
  return readTaskHours(task.hours).exceptions.filter((exception) => !isOwnException(own, exception));
}

/**
 * Exceptions of « Horaires » that are not inherited ones (`inheritedHoursExceptions`): those no inherited one covers
 * (those of its parent win over its own on their days).
 * @param {readonly ScheduleException[]} exceptions Exceptions (as edited).
 * @param {readonly ScheduleException[]} inherited Those it inherits.
 * @returns {ScheduleException[]} Its own exceptions.
 */
export function ownHoursExceptions(exceptions: readonly ScheduleException[], inherited: readonly ScheduleException[]): ScheduleException[] {
  return exceptions.filter((exception) => !coveredBy(inherited, exception));
}

/**
 * Change of a task saving its « Horaires » edited in its panel: whole (they become its own); a sub-task that inherits
 * them and keeps their cases saves its own exceptions only, and keeps inheriting them (its own add to its parent's).
 * @param {TaskFieldsFragment} task Task (as it goes, `taskRow`).
 * @param {TaskHours} hours « Horaires » edited.
 * @param {readonly ScheduleException[] | undefined} inherited Exceptions it inherits (`inheritedHoursExceptions`); none: it does not.
 * @returns {Pick<TaskInputValues, 'hours' | 'inherit'>} Change.
 */
export function taskHoursChange(task: TaskFieldsFragment, hours: TaskHours, inherited: readonly ScheduleException[] | undefined): Pick<TaskInputValues, 'hours' | 'inherit'> {
  if (!inherited || JSON.stringify(hours.cases) !== JSON.stringify(readTaskHours(task.hours).cases)) return { hours };
  return { hours: { cases: [], exceptions: ownHoursExceptions(hours.exceptions, inherited) }, inherit: ['HOURS'] };
}
