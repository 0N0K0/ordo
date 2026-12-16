import { prisma } from '../../db';
import { forgetFilterValues } from '../workspaces/saved-filters';
import type { Prisma, Task } from '../../generated/prisma/client';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { releaseTaskAlarms } from './alarms';

/**
 * Columns and links of the task a routine becomes, as the conversion gives them (its status and position set here); its
 * times and events are given after, by the services of their domain (`giveSubjectTime`, `linkEventsToTask`).
 */
export type TaskFromRoutineData = Omit<Prisma.TaskUncheckedCreateInput, 'statusId' | 'position' | 'timeEntries' | 'calendarEvents'>;

/**
 * Creates the task a routine becomes, with what it keeps of the routine: the first status « À faire » (not archived;
 * none without any), placed last. Run inside the transaction of the conversion (`inTransaction`).
 * @param {TaskFromRoutineData} data What the task keeps of the routine.
 * @returns {Promise<Task>} Task.
 */
export async function createTaskFromRoutine(data: TaskFromRoutineData): Promise<Task> {
  const todo = await prisma.taskStatus.findFirst({ where: { category: 'TODO', archivedAt: null }, orderBy: BY_POSITION, select: { id: true } });
  return prisma.task.create({ data: { ...data, statusId: todo?.id ?? null, position: await nextPositionIn('task') } });
}

/**
 * Deletes a task made a routine, once the routine has what it keeps: its alarms stay, without it (`releaseTaskAlarms`);
 * what else is left goes with it (cascade), its id leaves the saved filters (`forgetFilterValues`). Run inside the transaction of the conversion (`inTransaction`).
 * @param {string} id Task.
 * @returns {Promise<void>}
 */
export async function deleteTaskMadeRoutine(id: string): Promise<void> {
  await releaseTaskAlarms(id);
  await prisma.task.delete({ where: { id } });
  await forgetFilterValues([id]);
}
