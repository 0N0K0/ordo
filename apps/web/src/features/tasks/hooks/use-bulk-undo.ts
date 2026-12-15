import { groupBy, mergeTaskLinksLost, NO_TASK_LINKS_LOST, subtaskProjects, readSlotCondition, readTaskHours, taskFieldsGiven, type TaskAutomationRevert, type TaskCloseReason, type TaskInheritableField, type TaskLinksLost } from '@ordo/shared';
import { notifySuccess, notifyFailure } from '../../../components/feedback/notify';
import { originOf } from '../../../components/inheritance/inheritance';
import { useBulkTaskMutations, useSetTasksClosed, useUpdateTask, type BulkChanges, type Task, type TaskInputValues } from '../api';

const SCALAR_FIELDS = ['statusId', 'priorityId', 'typeId', 'milestoneId', 'effort', 'startDate', 'endDate', 'deadline', 'minDate'] as const;

/** Keys of a bulk change giving each inherited field a value (`TASK_FIELD_INPUTS` of the bulk input). */
const BULK_KEYS: Partial<Record<TaskInheritableField, readonly (keyof BulkChanges)[]>> = {
  PRIORITY: ['priorityId'],
  MILESTONE: ['milestoneId'],
  MIN_DATE: ['minDate'],
  DEADLINE: ['deadline'],
  ASSIGNEES: ['addAssigneeIds', 'removeAssigneeIds'],
};

/**
 * Change of a task giving back an inherited field as it was: inherited again (its « Horaires » with their own
 * exceptions, which add to those of its parent), emptied again, or its own value; its own project comes back by a
 * transfer (`useBulkUndo().inheritance`).
 * @param {Task} task Task before the change.
 * @param {TaskInheritableField} field Field.
 * @returns {Omit<TaskInputValues, 'projectId'>} Change.
 */
function restoredField(task: Task, field: TaskInheritableField): Omit<TaskInputValues, 'projectId'> {
  const state = originOf(task, field)?.state;
  if (state === 'INHERITED') return field === 'HOURS' ? { inherit: [field], hours: readTaskHours(task.ownHours) } : { inherit: [field] };
  if (state === 'CLEARED') return { clear: [field] };
  switch (field) {
    case 'PROJECT':
      return {};
    case 'ASSIGNEES':
      return { assigneeIds: task.assigneeIds };
    case 'BENEFICIARIES':
      return { beneficiaryIds: task.beneficiaryIds, beneficiaryRelationIds: task.beneficiaryRelationIds };
    case 'SLOT_CONDITION':
      return { slotCondition: readSlotCondition(task.slotCondition) };
    case 'HOURS':
      return { hours: readTaskHours(task.hours) };
    case 'MIN_DATE':
      return { minDate: task.minDate };
    case 'DEADLINE':
      return { deadline: task.deadline };
    case 'LOCATION':
      return { location: task.location, locationLat: task.locationLat, locationLon: task.locationLon };
    case 'PRIORITY':
      return { priorityId: task.priorityId };
    case 'MILESTONE':
      return { milestoneId: task.milestoneId };
  }
}

/**
 * Changes restoring tasks as they were before a bulk change, grouped by identical restoring changes.
 * @param {Task[]} tasks Tasks as they were before the change.
 * @param {BulkChanges} changes Applied change.
 * @returns {{ ids: string[], changes: BulkChanges }[]} Restoring changes.
 */
function revertChanges(tasks: Task[], changes: BulkChanges): { ids: string[]; changes: BulkChanges }[] {
  const groups = new Map<string, { ids: string[]; changes: BulkChanges }>();
  for (const task of tasks) {
    const previous: BulkChanges = {};
    for (const field of SCALAR_FIELDS) {
      if (changes[field] !== undefined) Object.assign(previous, { [field]: task[field] });
    }
    // Only the assignees the change really added or removed are given back.
    const added = (changes.addAssigneeIds ?? []).filter((id) => !task.assigneeIds.includes(id));
    const removed = (changes.removeAssigneeIds ?? []).filter((id) => task.assigneeIds.includes(id));
    if (added.length) previous.removeAssigneeIds = added;
    if (removed.length) previous.addAssigneeIds = removed;
    const addedCategories = (changes.addCategoryIds ?? []).filter((id) => !task.categoryIds.includes(id));
    const removedCategories = (changes.removeCategoryIds ?? []).filter((id) => task.categoryIds.includes(id));
    if (addedCategories.length) previous.removeCategoryIds = addedCategories;
    if (removedCategories.length) previous.addCategoryIds = removedCategories;
    const addedSprints = (changes.addSprintIds ?? []).filter((id) => !task.sprintIds.includes(id));
    const removedSprints = (changes.removeSprintIds ?? []).filter((id) => task.sprintIds.includes(id));
    if (addedSprints.length) previous.removeSprintIds = addedSprints;
    if (removedSprints.length) previous.addSprintIds = removedSprints;
    // A field it inherited or had emptied on purpose comes back so, not as a value of its own.
    for (const field of taskFieldsGiven(changes)) {
      const state = originOf(task, field)?.state;
      if (state !== 'INHERITED' && state !== 'CLEARED') continue;
      for (const key of BULK_KEYS[field] ?? []) delete previous[key];
      if (state === 'INHERITED') previous.inheritFields = [...(previous.inheritFields ?? []), field];
      else previous.clearFields = [...(previous.clearFields ?? []), field];
    }
    if (Object.keys(previous).length === 0) continue;
    const key = JSON.stringify(previous);
    const group = groups.get(key) ?? { ids: [], changes: previous };
    group.ids.push(task.id);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/**
 * Task ids grouped by a key.
 * @param {Task[]} tasks Tasks.
 * @param {(task: Task) => K} keyOf Key of a task.
 * @returns {[K, string[]][]} Ids by key.
 */
const idsBy = <K>(tasks: Task[], keyOf: (task: Task) => K): [K, string[]][] => [...groupBy(tasks, keyOf)].map(([key, group]) => [key, group.map((task) => task.id)]);

/**
 * Reverts bulk actions from the snapshot of the tasks taken before them ("Annuler" of the toasts).
 * Each method returns the undo callback of one action.
 * @returns {object} Undo builders.
 */
export function useBulkUndo() {
  const { update, archive, undoTransfer } = useBulkTaskMutations();
  const updateTask = useUpdateTask();
  const setClosed = useSetTasksClosed();

  /**
   * Runs the restoring steps one after the other.
   * @param {(() => Promise<unknown>)[]} steps Steps.
   * @returns {Promise<void>}
   */
  const run = async (steps: (() => Promise<unknown>)[]) => {
    try {
      for (const step of steps) await step();
      notifySuccess('Action annulée.');
    } catch (error) {
      notifyFailure(error, 'L’action n’a pas pu être annulée.');
    }
  };

  return {
    /**
     * Undo of a field change.
     * @param {Task[]} tasks Tasks before the change.
     * @param {BulkChanges} changes Applied change.
     * @returns {() => void} Undo.
     */
    changes: (tasks: Task[], changes: BulkChanges) => () => run(revertChanges(tasks, changes).map((step) => () => update.mutateAsync({ ...step, restoring: true }))),

    /**
     * Undo of « Héritage… »: each field of each task given back as it was, inherited, emptied or its own
     * value (archived ones accepted); its own project made its own again, then given back by a transfer (it had
     * followed its parent's, with its sub-tasks: those that were in another project than their parent's go back to
     * their own, level by level).
     * @param {Task[]} tasks Tasks before the change.
     * @param {readonly TaskInheritableField[]} fields Fields changed.
     * @param {readonly Task[]} all Every task known before the change (the sub-tasks among them).
     * @returns {() => void} Undo.
     */
    inheritance: (tasks: Task[], fields: readonly TaskInheritableField[], all: readonly Task[]) => () =>
      run(
        tasks.filter((task) => task.parentId).flatMap((task) => {
          const input = fields.reduce<Omit<TaskInputValues, 'projectId'>>((all, field) => {
            const { inherit = [], clear = [], ...values } = restoredField(task, field);
            return { ...all, ...values, ...(inherit?.length && { inherit: [...(all.inherit ?? []), ...inherit] }), ...(clear?.length && { clear: [...(all.clear ?? []), ...clear] }) };
          }, {});
          // Its own project: own again first (not inherited), then moved back to it.
          const ownProject = fields.includes('PROJECT') && originOf(task, 'PROJECT')?.state !== 'INHERITED';
          const restored = { ...input, ...(ownProject && { projectId: task.projectId }) };
          return [
            ...(Object.keys(restored).length ? [() => updateTask.mutateAsync({ id: task.id, input: restored, restoring: true })] : []),
            ...(ownProject
              ? [() => undoTransfer.mutateAsync({ moves: [{ ids: [task.id], projectId: task.projectId }], links: { ...NO_TASK_LINKS_LOST, projects: subtaskProjects(all, [task.id]) } })]
              : []),
          ];
        }),
      ),

    /**
     * Undo of a close (as done or as cancelled) / reopen: only the tasks whose state changed go back as they were (open,
     * closed as done, or cancelled).
     * @param {Task[]} tasks Tasks before the change.
     * @param {boolean} closed Applied state.
     * @param {TaskCloseReason} [reason] How they were closed. Optional. Default = 'COMPLETED'.
     * @returns {() => void} Undo.
     */
    closed:
      (tasks: Task[], closed: boolean, reason: TaskCloseReason = 'COMPLETED') =>
      () => {
        const stateOf = (task: Task): TaskCloseReason | null => (task.closed ? (task.closeReason ?? 'COMPLETED') : null);
        const changed = tasks.filter((task) => stateOf(task) !== (closed ? reason : null));
        return run(idsBy(changed, stateOf).map(([was, ids]) => () => setClosed.mutateAsync({ ids, closed: was !== null, reason: was ?? undefined })));
      },

    /**
     * Undo of an archive / restore: only the tasks whose state changed go back (with the usual cascade).
     * @param {Task[]} tasks Tasks before the change.
     * @param {boolean} archived Applied state.
     * @returns {() => void} Undo.
     */
    archived: (tasks: Task[], archived: boolean) => () => {
      const ids = tasks.filter((task) => task.archived !== archived).map((task) => task.id);
      return run(ids.length ? [() => archive.mutateAsync({ ids, archived: !archived })] : []);
    },

    /**
     * Undo of the automations of the tasks applied by a change: the tasks a rule archived restored, those it moved
     * back to their project all together with the links their transfers removed (one call: a link between two of them
     * comes back once both are back), then the fields of each task given back (inherited again, emptied again, or
     * their values), then its open / closed state.
     * @param {readonly TaskAutomationRevert[]} reverts What gives each task back (from the API).
     * @returns {() => void} Undo.
     */
    automation: (reverts: readonly TaskAutomationRevert[]) => () => {
      const moved = reverts.filter((revert) => revert.projectId !== undefined);
      return run([
        ...reverts.flatMap(({ taskId, restore }) => (restore ? [() => archive.mutateAsync({ ids: [taskId], archived: false })] : [])),
        ...(moved.length
          ? [
              () =>
                undoTransfer.mutateAsync({
                  moves: [...groupBy(moved, (revert) => revert.projectId ?? null)].map(([projectId, group]) => ({ ids: group.map((revert) => revert.taskId), projectId })),
                  links: mergeTaskLinksLost(moved.map((revert) => revert.links ?? NO_TASK_LINKS_LOST)),
                }),
            ]
          : []),
        ...reverts.flatMap(({ taskId, changes, closed, closeReason }) => {
          const ids = [taskId];
          return [
            ...(Object.keys(changes).length ? [() => update.mutateAsync({ ids, changes, restoring: true })] : []),
            ...(closed !== undefined ? [() => setClosed.mutateAsync({ ids, closed, reason: closeReason, restoring: true })] : []),
          ];
        }),
      ]);
    },

    /**
     * Undo of a transfer, all or nothing (one call): tasks go back to their project with their sub-tasks, the
     * sub-tasks that were in another project than their parent's back in their own, level by level (told by the
     * transfer; archived ones too), then the links it removed are put back.
     * @param {Task[]} moved Moved tasks, before the transfer.
     * @param {TaskLinksLost} lost Links the transfer removed.
     * @returns {() => void} Undo.
     */
    transfer: (moved: Task[], lost: TaskLinksLost) => () =>
      run([
        () =>
          undoTransfer.mutateAsync({
            moves: idsBy(moved, (task) => task.projectId).map(([projectId, ids]) => ({ ids, projectId })),
            links: lost,
          }),
      ]),
  };
}
