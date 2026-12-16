import { addDays, formatDay, groupBy, markdownSchema, parseDay, sprintSchema } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import { prisma } from '../../db';
import { Prisma, type Sprint } from '../../generated/prisma/client';
import { parseInput } from '../../graphql/errors';
import { assertNotArchived, assertActive, assertParentsActive, refuseArchived } from '../core/archive';
import { findOrNotFound, deleteOrNotFound } from '../core/lookup';
import { checkedPatch } from '../core/patch';
import { automated } from './task-automation-engine';
import { changedLinkRows, idsOf, linkedIds } from '../core/relations';

/**
 * Loads a sprint or throws NOT_FOUND.
 * @param {string} id Sprint id.
 * @returns {Promise<Sprint>} Sprint.
 */
function findSprint(id: string): Promise<Sprint> {
  return findOrNotFound(prisma.sprint, id, 'Sprint');
}

const fieldsSchema = sprintSchema(markdownSchema);

export interface SprintInput {
  label: string;
  goal?: string | null;
  startDate: string;
  endDate: string;
}

/**
 * Prisma data of validated sprint fields.
 * @param {SprintInput} input Sprint.
 * @returns {object} Data.
 */
function sprintData(input: SprintInput) {
  const fields = parseInput(fieldsSchema, { ...input, goal: input.goal ?? null });
  return {
    label: fields.label,
    goal: fields.goal,
    startDate: parseDay(fields.startDate),
    endDate: parseDay(fields.endDate),
  };
}

/**
 * Creates a sprint of a project (its tasks and those of its project tree can be planned in it).
 * @param {string} projectId Project.
 * @param {SprintInput} input Sprint.
 * @returns {Promise<Sprint>} Created sprint.
 */
export async function createSprint(projectId: string, input: SprintInput): Promise<Sprint> {
  await assertActive(prisma.project, projectId, 'Projet', { field: 'projectId' });
  return prisma.sprint.create({ data: { projectId, ...sprintData(input) } });
}

/**
 * Changes some fields of a sprint (`undefined`: unchanged), checked as the whole sprint (its period); only those
 * written.
 * @param {string} id Sprint id.
 * @param {Partial<SprintInput>} changes Fields given.
 * @returns {Promise<Sprint>} Updated sprint.
 */
export const updateSprint = automated(async function updateSprint(id: string, changes: Partial<SprintInput>): Promise<Sprint> {
  const sprint = await findSprint(id);
  // Read only when archived, or in an archived project.
  refuseArchived(sprint);
  await assertNotArchived('project', sprint.projectId);
  const { given } = checkedPatch(fieldsSchema, { label: sprint.label, goal: sprint.goal, startDate: formatDay(sprint.startDate), endDate: formatDay(sprint.endDate) }, changes);
  return prisma.sprint.update({
    where: { id },
    data: { label: given.label, goal: given.goal, startDate: given.startDate === undefined ? undefined : parseDay(given.startDate), endDate: given.endDate === undefined ? undefined : parseDay(given.endDate) },
  });
});

/**
 * Deletes a sprint, even archived; its tasks simply leave it. Refused for a sprint of an archived project (read only
 * with it).
 * @param {string} id Sprint id.
 * @returns {Promise<void>}
 */
export const deleteSprint = automated(async function deleteSprint(id: string): Promise<void> {
  await assertParentsActive(prisma.sprint, [id], 'project');
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.sprint.deleteMany({ where: { id } }), 'Sprint'));
});

/** Status of a task at the end of a sprint it is in. */
export interface SprintTaskStatus {
  sprintId: string;
  taskId: string;
  statusId: string | null;
  closed: boolean;
}

/**
 * Status of the tasks of the sprints ended before a day, at the end of each sprint: the last status recorded
 * up to its last day (the first one recorded when the task was created later). Tasks without recorded
 * status are left out (their current status stands).
 * @param {string} today Day (YYYY-MM-DD): sprints ending before it.
 * @returns {Promise<SprintTaskStatus[]>} Statuses.
 */
export async function sprintTaskStatuses(today: string): Promise<SprintTaskStatus[]> {
  const ended = await prisma.sprint.findMany({
    where: { endDate: { lt: parseDay(today) } },
    select: { id: true, endDate: true, tasks: { select: { taskId: true } } },
  });
  const taskIds = [...new Set(ended.flatMap((sprint) => linkedIds(sprint.tasks, 'taskId')))];
  if (!taskIds.length) return [];
  const changes = await prisma.taskStatusChange.findMany({ where: { taskId: { in: taskIds } }, orderBy: { at: 'asc' }, select: { taskId: true, statusId: true, closed: true, at: true } });
  const byTask = groupBy(changes, (change) => change.taskId);
  const result: SprintTaskStatus[] = [];
  for (const sprint of ended) {
    // Up to the end of its last day.
    const end = parseDay(addDays(formatDay(sprint.endDate), 1)).getTime();
    for (const id of linkedIds(sprint.tasks, 'taskId')) {
      const history = byTask.get(id);
      if (!history?.length) continue;
      const last = history.filter((change) => change.at.getTime() < end).at(-1) ?? history[0];
      result.push({ sprintId: sprint.id, taskId: id, statusId: last.statusId, closed: last.closed });
    }
  }
  return result;
}

/** GitHub columns of a sprint: its iteration and the snapshot of its last sync. */
export type SprintGithubLink = Pick<Prisma.SprintUpdateManyMutationInput, 'githubIterationId' | 'githubSnapshot'>;

/**
 * Writes the GitHub link of a sprint (its iteration, its snapshot), keeping its last change: that write is no change of
 * the sprint. Changed meanwhile by a user (its last change is no longer the one given), the sprint is not written when
 * `required` is false, or written with the date of now.
 * @param {Pick<Sprint, 'id' | 'updatedAt'>} sprint Sprint, as read by the caller.
 * @param {SprintGithubLink} data GitHub link to write.
 * @param {boolean} required Written even when the sprint changed meanwhile.
 * @returns {Promise<Sprint | null>} Sprint written, or null when not written.
 */
export async function writeSprintGithubLink(sprint: Pick<Sprint, 'id' | 'updatedAt'>, data: SprintGithubLink, required: boolean): Promise<Sprint | null> {
  const { count } = await prisma.sprint.updateMany({ where: { id: sprint.id, updatedAt: sprint.updatedAt }, data: { ...data, updatedAt: sprint.updatedAt } });
  if (!count && !required) return null;
  return count ? prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } }) : prisma.sprint.update({ where: { id: sprint.id }, data });
}

/**
 * Clears the GitHub links of the sprints of projects (their iterations and snapshots).
 * @param {string[]} projectIds Projects.
 * @returns {Promise<void>}
 */
export async function forgetSprintsGithubLinks(projectIds: string[]): Promise<void> {
  await prisma.sprint.updateMany({ where: { projectId: { in: projectIds } }, data: { githubIterationId: null, githubSnapshot: Prisma.DbNull } });
}

/**
 * Writes the values a GitHub sync took from an iteration into its sprint, unless the sprint changed meanwhile (its last
 * change is no longer the one given).
 * @param {Pick<Sprint, 'id' | 'updatedAt'>} sprint Sprint, as read by the caller.
 * @param {object} values Values taken.
 * @param {string} values.label Label.
 * @param {Date} values.startDate First day.
 * @param {Date} values.endDate Last day.
 * @returns {Promise<Sprint | null>} Sprint written, or null when it changed meanwhile.
 */
export async function writePulledSprintValues(sprint: Pick<Sprint, 'id' | 'updatedAt'>, values: { label: string; startDate: Date; endDate: Date }): Promise<Sprint | null> {
  const { count } = await prisma.sprint.updateMany({ where: { id: sprint.id, updatedAt: sprint.updatedAt }, data: values });
  return count ? prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } }) : null;
}

/**
 * Creates the sprint of an iteration read by a GitHub sync, with its GitHub link (its values as GitHub gives them).
 * @param {object} data Sprint.
 * @param {string} data.projectId Project.
 * @param {string} data.label Label.
 * @param {Date} data.startDate First day.
 * @param {Date} data.endDate Last day.
 * @param {string} data.githubIterationId Iteration.
 * @param {Prisma.InputJsonValue} data.githubSnapshot Snapshot of the iteration.
 * @returns {Promise<Sprint>} Sprint created.
 */
export function createSprintOfIteration(data: { projectId: string; label: string; startDate: Date; endDate: Date; githubIterationId: string; githubSnapshot: Prisma.InputJsonValue }): Promise<Sprint> {
  return prisma.sprint.create({ data });
}

/**
 * Merges a sprint into another one: its tasks join the other sprint, then it is deleted.
 * @param {string} fromId Sprint merged (deleted).
 * @param {string} intoId Sprint kept.
 * @returns {Promise<void>}
 */
export async function mergeSprintInto(fromId: string, intoId: string): Promise<void> {
  // A task in both keeps its link to the sprint kept (`changedLinkRows`).
  const tasks = await prisma.task.findMany({ where: { sprints: { some: { sprintId: fromId } } }, select: { id: true } });
  if (tasks.length) await prisma.sprint.update({ where: { id: intoId }, data: { tasks: changedLinkRows('taskId', idsOf(tasks), []) } });
  await deletingFilterValues([fromId], () => prisma.sprint.delete({ where: { id: fromId } }));
}
