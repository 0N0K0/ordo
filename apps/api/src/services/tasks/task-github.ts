import { prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
import type { Prisma, Task } from '../../generated/prisma/client';

/**
 * GitHub columns of a task: its item, its content, its issue and the snapshot of its last sync; `updatedAt` given to keep
 * its last change when the write is no change of the task.
 */
export type TaskGithubLink = Pick<Prisma.TaskUpdateManyMutationInput, 'githubItemId' | 'githubContentId' | 'githubContentType' | 'githubUrl' | 'githubNumber' | 'githubSnapshot' | 'updatedAt'>;

/**
 * Writes the GitHub columns of a task, as the GitHub sync gives them: no other rule. Not yet sent, so that it can go in
 * a batch (`prisma.$transaction([...])`).
 * @param {string} taskId Task.
 * @param {TaskGithubLink} data GitHub columns to write.
 * @returns {Prisma.PrismaPromise<Task>} Write, not yet sent.
 */
export function writeTaskGithubLink(taskId: string, data: TaskGithubLink): Prisma.PrismaPromise<Task> {
  return prisma.task.update({ where: { id: taskId }, data });
}

/**
 * Writes the GitHub columns of the tasks matching a condition, as the GitHub sync or the unlinking of a board gives
 * them. Not yet sent, so that it can go in a batch.
 * @param {Prisma.TaskWhereInput} where Tasks.
 * @param {TaskGithubLink} data GitHub columns to write.
 * @returns {Prisma.PrismaPromise<Prisma.BatchPayload>} Write, not yet sent.
 */
export function writeTasksGithubLinks(where: Prisma.TaskWhereInput, data: TaskGithubLink): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return prisma.task.updateMany({ where, data });
}

/**
 * Dates the change of the categories of tasks made without a write of their own (a category of theirs merged into
 * another, deleted or renamed): `categoriesChangedAt`, from which the GitHub sync takes their labels as changed in Ordo
 * (sent to the issue, winning over a change of the issue made before). Their last change (`updatedAt`) stays: their
 * other fields are not taken as changed.
 * @param {readonly string[]} ids Tasks.
 * @returns {Promise<void>}
 */
export async function markCategoriesChanged(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  // Raw: a write through Prisma would change their last change too (`@updatedAt`).
  await prisma.$executeRaw`UPDATE "Task" SET "categoriesChangedAt" = ${new Date().toISOString()}::timestamp(3) WHERE "id" = ANY(${[...ids]}) AND "workspaceId" = ${currentWorkspaceId()}`;
}

/**
 * Writes the values a GitHub sync pulled into a task (its fields, links and GitHub columns), as the merge gives them:
 * the rules of the GitHub sync apply (a refused parent left out by the caller…), not those of the task form (no
 * history of the changes, no automations).
 * @param {string} taskId Task.
 * @param {Prisma.TaskUpdateInput} data Values pulled.
 * @returns {Promise<Task>} Task written.
 */
export function writePulledTaskValues(taskId: string, data: Prisma.TaskUpdateInput): Promise<Task> {
  return prisma.task.update({ where: { id: taskId }, data });
}

/**
 * Gives a task a number, chosen by the caller (the number of its issue, or the next free one of its project).
 * @param {string} taskId Task.
 * @param {number} number Number.
 * @returns {Promise<void>}
 */
export async function setTaskNumber(taskId: string, number: number): Promise<void> {
  await prisma.task.update({ where: { id: taskId }, data: { number } });
}
