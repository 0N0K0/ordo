import { addDays } from '@ordo/shared';
import { prisma } from '../../src/db';
import type { Refs } from './load-workspace';
import { parisAt, type DemoPro, type DemoWorkspace } from './scenario';

/**
 * The earlier of an instant and now: nothing of the past is dated after now.
 * @param {Date} at Instant.
 * @param {Date} now Now.
 * @returns {Date} Instant.
 */
const notAfter = (at: Date, now: Date): Date => (at.getTime() > now.getTime() ? now : at);

/**
 * Dates of the past of a workspace of the story, which the services write as « now », written again as the story
 * tells them (never after now):
 * - each task created a few days before anything happened to it (its start, its time, its comments, its closing),
 *   closed on its day, its comments written on their days (by their ids), archived a week after its closing; the
 *   history of its statuses (created to do, started halfway, then its status at its closing, or now);
 * - each project created a week before it began (or before its first task, time or document), each client before its
 *   first project, each milestone with its project, each sprint three days before it starts, each routine the day
 *   before its first day, each time when it ended;
 * - archived projects and clients on their day, with what was archived along with them (sub-projects, contacts),
 *   archived routines on their day.
 * @param {DemoWorkspace & Partial<DemoPro>} space Workspace.
 * @param {Refs} refs References.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
export async function rebuildHistory(space: DemoWorkspace & Partial<DemoPro>, refs: Refs, today: string): Promise<void> {
  const now = new Date();
  const statuses = new Map(space.labels.statuses.map((status) => [status.label, status]));
  const todo = space.labels.statuses.find((status) => status.category === 'TODO')!;
  const doing = space.labels.statuses.find((status) => status.category === 'IN_PROGRESS')!;
  const statusId = (label: string) => refs.labels.statuses.get(label) ?? null;
  /**
   * The first of some days, today when none.
   * @param {(string | undefined)[]} days Days.
   * @returns {string} First day.
   */
  const first = (days: (string | undefined)[]): string => days.filter((day): day is string => Boolean(day)).sort()[0] ?? today;

  // --- Tasks ------------------------------------------------------------------------------------------------
  const history: { taskId: string; statusId: string | null; closed: boolean; at: Date }[] = [];
  const taskCreated = new Map<string, string>();
  for (const [index, task] of space.tasks.entries()) {
    const taskId = refs.tasks.get(task.key);
    if (!taskId) continue;
    const worked = space.times.filter((time) => time.tasks?.includes(task.key)).map((time) => time.day);
    const createdOn = addDays(first([task.start, task.closedOn, ...(task.comments ?? []).map((comment) => comment.on), ...worked]), -(2 + (index % 6)));
    taskCreated.set(task.key, createdOn);
    const createdAt = notAfter(parisAt(createdOn, 9, (index * 7) % 60), now);
    const closedAt = task.closedOn ? notAfter(parisAt(task.closedOn, 17, 30), now) : null;
    const archivedAt = task.archived && task.closedOn ? notAfter(parisAt(addDays(task.closedOn, 7), 18), now) : undefined;
    await prisma.task.update({ where: { id: taskId }, data: { createdAt, ...(closedAt && { closedAt }), ...(archivedAt && { archivedAt }) } });
    for (const [rank, commentId] of (refs.comments.get(task.key) ?? []).entries()) {
      const on = task.comments?.[rank]?.on;
      if (on) await prisma.taskComment.update({ where: { id: commentId }, data: { createdAt: notAfter(parisAt(on, 10 + rank, 15), now) } });
    }
    const category = statuses.get(task.status)?.category ?? 'TODO';
    const end = closedAt ?? now;
    const started = new Date((createdAt.getTime() + end.getTime()) / 2);
    history.push({ taskId, statusId: statusId(category === 'TODO' ? task.status : todo.label), closed: false, at: createdAt });
    if (category !== 'TODO' && category !== 'CANCELLED') history.push({ taskId, statusId: statusId(doing.label), closed: false, at: started });
    if (category !== 'TODO' && task.status !== doing.label) history.push({ taskId, statusId: statusId(task.status), closed: Boolean(closedAt), at: end });
  }
  await prisma.taskStatusChange.deleteMany();
  await prisma.taskStatusChange.createMany({ data: history });

  // --- Projects, clients, milestones, sprints, routines, time -------------------------------------------------
  const projectCreated = new Map<string, string>();
  for (const project of space.projects) {
    const activity = [
      project.start,
      ...space.tasks.filter((task) => task.project === project.key).map((task) => taskCreated.get(task.key)),
      ...space.times.filter((time) => time.project === project.key).map((time) => time.day),
      ...(space.documents ?? []).filter((document) => document.project === project.key).map((document) => document.date),
      ...(project.parent ? [projectCreated.get(project.parent)] : []),
    ];
    const createdOn = addDays(first(activity), project.parent ? 0 : -7);
    projectCreated.set(project.key, createdOn);
    await prisma.project.update({ where: { id: refs.projects.get(project.key)! }, data: { createdAt: notAfter(parisAt(createdOn, 9), now) } });
  }
  for (const client of space.clients ?? []) {
    const createdOn = addDays(first(space.projects.filter((project) => project.client === client.key).map((project) => projectCreated.get(project.key))), -2);
    await prisma.client.update({ where: { id: refs.clients.get(client.key)! }, data: { createdAt: notAfter(parisAt(createdOn, 9), now) } });
  }
  for (const milestone of space.milestones) {
    await prisma.milestone.update({ where: { id: refs.milestones.get(milestone.key)! }, data: { createdAt: notAfter(parisAt(projectCreated.get(milestone.project) ?? today, 10), now) } });
  }
  for (const sprint of space.sprints) {
    await prisma.sprint.update({ where: { id: refs.sprints.get(sprint.key)! }, data: { createdAt: notAfter(parisAt(addDays(sprint.start, -3), 9), now) } });
  }
  for (const routine of space.routines) {
    await prisma.routine.update({ where: { id: refs.routines.get(routine.key)! }, data: { createdAt: notAfter(parisAt(addDays(routine.start, -1), 18), now) } });
  }
  // Time added when it ended.
  for (const entry of await prisma.timeEntry.findMany({ where: { endedAt: { not: null } }, select: { id: true, endedAt: true } })) {
    await prisma.timeEntry.update({ where: { id: entry.id }, data: { createdAt: entry.endedAt! } });
  }

  // --- Archives, on the days of the story ---------------------------------------------------------------------
  /**
   * A project and its sub-projects.
   * @param {string} key Project.
   * @returns {string[]} Projects (keys).
   */
  const subtree = (key: string): string[] => [key, ...space.projects.filter((project) => project.parent === key).flatMap((project) => subtree(project.key))];
  /**
   * Writes the day projects were archived (a project archives its sub-projects along with it).
   * @param {string[]} keys Projects.
   * @param {string} day Day.
   * @returns {Promise<void>}
   */
  const archiveProjects = async (keys: string[], day: string): Promise<void> => {
    const archivedAt = notAfter(parisAt(day, 18), now);
    const ids = keys.map((key) => refs.projects.get(key)!);
    await prisma.project.updateMany({ where: { id: { in: ids }, archivedAt: { not: null } }, data: { archivedAt } });
  };
  for (const project of space.projects.filter((item) => item.archivedOn)) await archiveProjects(subtree(project.key), project.archivedOn!);
  for (const client of (space.clients ?? []).filter((item) => item.archivedOn)) {
    const clientId = refs.clients.get(client.key)!;
    await prisma.client.update({ where: { id: clientId }, data: { archivedAt: notAfter(parisAt(client.archivedOn!, 18), now) } });
    await prisma.clientContact.updateMany({ where: { clientId, archivedByCascade: true }, data: { archivedAt: notAfter(parisAt(client.archivedOn!, 18), now) } });
    await archiveProjects(space.projects.filter((project) => project.client === client.key).flatMap((project) => subtree(project.key)), client.archivedOn!);
  }
  for (const routine of space.routines.filter((item) => item.archivedOn)) {
    await prisma.routine.update({ where: { id: refs.routines.get(routine.key)! }, data: { archivedAt: notAfter(parisAt(routine.archivedOn!, 18), now) } });
  }
}
