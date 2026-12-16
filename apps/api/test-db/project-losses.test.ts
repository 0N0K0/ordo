import { EMPTY_MAIL_SEARCH } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { deleteProject, projectDeletionLosses } from '../src/services/projects/projects';
import { clientProjectsLosses, createClient } from '../src/services/projects/clients';
import { createMilestone } from '../src/services/tasks/milestones';
import { createSprint } from '../src/services/tasks/sprints';
import { addComment } from '../src/services/core/comments';
import { createSearch } from '../src/services/mail/searches';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, taskFactory, timeEntryFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The confirmation of the deletion of a project counts what the deletion really takes with it and what leaves it
// (`docs/business-rules/cross-cutting/projects.md`): the numbers read before match the rows gone after.

let scope: WorkspaceScope;

beforeEach(async () => {
  scope = await freshWorkspace();
});

describe('projectDeletionLosses', () => {
  it('counts what the project and its sub-projects take with them, and what stays without project', async () => {
    await runInWorkspace(scope, async () => {
      const client = await createClient({ name: 'Dupont' });
      const project = await projectFactory.create({ label: 'Chantier', clientId: client.id });
      const sub = await projectFactory.create({ label: 'Lot 1', parentId: project.id });
      await createMilestone({ projectId: project.id, label: 'Gros œuvre' });
      await createMilestone({ projectId: sub.id, label: 'Finitions' });
      await createSprint(sub.id, { label: 'S1', startDate: '2026-12-01', endDate: '2026-12-14' });
      const task = await taskFactory.create({ label: 'Poser le carrelage', projectId: sub.id });
      // Only on the project: deleted with it, with its comment.
      const alone = await timeEntryFactory.create({ projectId: project.id });
      await addComment('TIME_ENTRY', alone.id, 'Réunion');
      // On a task too: kept, without project.
      const onTask = await timeEntryFactory.create({ projectId: sub.id, taskIds: [task.id] });
      // Mail search folders of the project and of its sub-project: deleted with them; another project's: kept.
      await createSearch({ ...EMPTY_MAIL_SEARCH, label: 'Chantier', projectId: project.id });
      await createSearch({ ...EMPTY_MAIL_SEARCH, label: 'Lot 1', projectId: sub.id });
      const elsewhere = await projectFactory.create({ label: 'Ailleurs' });
      const kept = await createSearch({ ...EMPTY_MAIL_SEARCH, label: 'Ailleurs', projectId: elsewhere.id });
      const unbound = await createSearch({ ...EMPTY_MAIL_SEARCH, label: 'Toutes les boîtes' });

      const losses = await projectDeletionLosses(project.id);
      expect(losses).toMatchObject({ milestones: 2, sprints: 1, mailSearches: 2, times: 1, comments: 1, tasks: 1, keptTimes: 1 });
      // The same numbers for the client deleted with its projects (its sub-projects carry it).
      expect(await clientProjectsLosses(client.id)).toEqual(losses);

      await deleteProject(project.id);
      expect(await prisma.milestone.count()).toBe(0);
      expect(await prisma.sprint.count()).toBe(0);
      expect(await prisma.timeEntry.findUnique({ where: { id: alone.id } })).toBeNull();
      expect(await prisma.comment.count()).toBe(0);
      expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: onTask.id } })).projectId).toBeNull();
      expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).projectId).toBeNull();
      expect(await prisma.mailSearch.findMany({ select: { id: true, projectId: true }, orderBy: { label: 'asc' } })).toEqual([
        { id: kept.id, projectId: elsewhere.id },
        { id: unbound.id, projectId: null },
      ]);
    });
  });
});
