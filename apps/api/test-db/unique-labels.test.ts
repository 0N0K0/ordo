import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createProject, moveProject, PROJECT_TAKEN, updateProject } from '../src/services/projects/projects';
import { createClient, deleteClient } from '../src/services/projects/clients';
import { createList, duplicateList, LIST_TAKEN, updateList } from '../src/services/shopping/lists';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';

// A label is unique among siblings (`docs/business-rules/cross-cutting/naming.md`): a project among the projects of its
// parent (a root project among those of its client, or among those without client), a list among the lists of its
// workspace; a copy of a list and the root projects of a deleted client kept without client are numbered « (2) ».

let scope: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(scope, fn);

beforeEach(async () => {
  scope = await freshWorkspace();
});

describe('libellé unique d’un projet parmi ses frères', () => {
  it('refuses a label taken among the siblings, created, renamed or moved there; the same label under another parent or client is free', async () => {
    await inWorkspace(async () => {
      const dupont = await createClient({ name: 'Dupont' });
      const martin = await createClient({ name: 'Martin' });
      const site = await createProject({ label: 'Site', clientId: dupont.id });
      // Another client, no client, under a parent: other siblings.
      const other = await createProject({ label: 'Site', clientId: martin.id });
      await createProject({ label: 'Site' });
      const sub = await createProject({ label: 'Site', parentId: site.id });
      await expect(createProject({ label: 'Site', clientId: dupont.id })).rejects.toThrow(PROJECT_TAKEN);
      await expect(createProject({ label: 'Site', parentId: site.id })).rejects.toThrow(PROJECT_TAKEN);
      const logo = await createProject({ label: 'Logo', clientId: dupont.id });
      await expect(updateProject(logo.id, { label: 'Site' })).rejects.toThrow(PROJECT_TAKEN);
      // Moved to a client that has the label, refused; moved and renamed at once, placed.
      await expect(updateProject(other.id, { clientId: dupont.id })).rejects.toThrow(PROJECT_TAKEN);
      await expect(moveProject(other.id, { parentId: null, clientId: dupont.id, index: 0 })).rejects.toThrow(PROJECT_TAKEN);
      await expect(updateProject(other.id, { clientId: dupont.id, label: 'Site Martin' })).resolves.toMatchObject({ label: 'Site Martin', clientId: dupont.id });
      // Its own label kept: not a conflict.
      await expect(updateProject(sub.id, { label: 'Site' })).resolves.toMatchObject({ label: 'Site' });
    });
  });

  it('numbers the root projects of a deleted client kept without client when the label is taken there', async () => {
    const labels = await inWorkspace(async () => {
      const dupont = await createClient({ name: 'Dupont' });
      await createProject({ label: 'Site' });
      await createProject({ label: 'Site (2)' });
      const site = await createProject({ label: 'Site', clientId: dupont.id });
      await createProject({ label: 'Site (3)', clientId: dupont.id });
      await createProject({ label: 'Logo', clientId: dupont.id });
      await createProject({ label: 'Site', parentId: site.id });
      await deleteClient(dupont.id, false);
      return (await prisma.project.findMany({ where: { parentId: null }, select: { label: true }, orderBy: { label: 'asc' } })).map((project) => project.label);
    });
    expect(labels).toEqual(['Logo', 'Site', 'Site (2)', 'Site (3)', 'Site (4)']);
  });
});

describe('libellé unique d’une liste', () => {
  it('refuses a label taken, created or renamed; numbers a copy', async () => {
    await inWorkspace(async () => {
      const list = await createList({ label: 'Valise', note: null, projectId: null, categoryIds: [] });
      await expect(createList({ label: 'Valise', note: null, projectId: null, categoryIds: [] })).rejects.toThrow(LIST_TAKEN);
      const other = await createList({ label: 'Pique-nique', note: null, projectId: null, categoryIds: [] });
      await expect(updateList(other.id, { label: 'Valise' })).rejects.toThrow(LIST_TAKEN);
      expect((await duplicateList(list.id)).label).toBe('Valise (2)');
      expect((await duplicateList(list.id)).label).toBe('Valise (3)');
    });
  });
});
