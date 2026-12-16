import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateContributor } from '../src/services/people/contributors';
import { updateProject } from '../src/services/projects/projects';
import { updateMilestone } from '../src/services/tasks/milestones';
import { updateTask } from '../src/services/tasks/tasks';
import { updateTimeEntry } from '../src/services/tasks/time-entries';
import { countingClient, rowsAnswer } from './query-counter';

// Rows of the fake database for the items saved: active, with their links.
const ROWS: Record<string, Record<string, unknown>> = {
  task: { id: 'task', label: 'Écrire', parentId: null, projectId: 'project', inheritedFields: [], archivedAt: null, hours: null, slotCondition: null, startDate: null, endDate: null, minDate: null, deadline: null },
  timeEntry: {
    id: 'time',
    projectId: 'project',
    description: 'Avant',
    startedAt: new Date('2026-11-30T09:00:00Z'),
    endedAt: new Date('2026-11-30T10:00:00Z'),
    duration: 3600,
    pausedAt: null,
    pausedSeconds: 0,
    tasks: [],
    routines: [],
    events: [],
    document: null,
    archivedAt: null,
  },
  project: { id: 'project', label: 'Site', parentId: null, clientId: null, iconId: null, archivedAt: null, startDate: null, endDate: null },
  milestone: { id: 'milestone', projectId: 'project', label: 'V1', description: null, dueDate: null, archivedAt: null },
  contributor: { id: 'contributor', name: 'Ann', handle: 'ann', iconId: null, archivedAt: null },
};

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Queries a save sends, as « model.operation », and the fields its write of the item sets (those given a value).
 * @param {string} model Model of the item saved.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], written: string[] }>} Queries and fields written.
 */
async function saveOf(model: string, save: () => Promise<unknown>): Promise<{ queries: string[]; written: string[] }> {
  counter.reset();
  await save();
  const write = counter.queries.find((query) => query.model === model && query.operation === 'update');
  const data = ((write?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;
  return {
    queries: counter.queries.map((query) => `${query.model}.${query.operation}`),
    written: Object.keys(data).filter((field) => data[field] !== undefined),
  };
}

// Without automation rule of the tasks (one query reads them): the rules add their own reads, apart.
describe('save of one field: the queries it sends, the fields it writes', () => {
  beforeEach(() => counter.reset());

  it('a task label: the task read and written, its lists neither read nor set again; no rule read (none watches it)', async () => {
    const { queries, written } = await saveOf('task', () => updateTask('task', { label: 'Relire' }));
    expect(queries).toEqual(['task.findUnique', 'task.update']);
    // Its inherited fields as they are: not written again (a save of another field made meanwhile keeps its own).
    expect(written).toEqual(['label']);
  });

  it('fields no rule watches (a description, links): no rule read', async () => {
    const { queries } = await saveOf('task', () => updateTask('task', { description: 'Texte', links: [] }));
    expect(queries).not.toContain('taskAutomation.findMany');
  });

  it('a field a rule may watch (a status emptied), one inherited again or emptied on purpose, an inherited field: the rules read', async () => {
    expect((await saveOf('task', () => updateTask('task', { statusId: null }))).queries[0]).toBe('taskAutomation.findMany');
    expect((await saveOf('task', () => updateTask('task', { label: 'Relire', inherit: [] }))).queries[0]).toBe('taskAutomation.findMany');
    // Inherited fields (what it inherits afterwards is read from rows this fake database does not hold: only its first
    // query is looked at). Its place and its beneficiaries: their save waits for the other writes, as the others.
    for (const input of [{ clear: ['PRIORITY' as const] }, { location: null }, { beneficiaryIds: [] }]) {
      counter.reset();
      await updateTask('task', input).catch(() => undefined);
      expect(counter.queries[0]).toMatchObject({ model: 'taskAutomation', operation: 'findMany' });
    }
  });

  it('a time description: its project tree not checked, its tasks and routines not set again', async () => {
    const { queries, written } = await saveOf('timeEntry', () => updateTimeEntry('time', { description: 'Après' }));
    expect(queries).toEqual(['timeEntry.findUnique', 'timeEntry.update']);
    expect(written).toEqual(['description']);
  });

  it('a time without project put in one: its project tree checked, its project, tasks and routines written', async () => {
    ROWS.timeEntry.projectId = null;
    try {
      const { queries, written } = await saveOf('timeEntry', () => updateTimeEntry('time', { projectId: 'project' }));
      expect(queries).toEqual(['timeEntry.findUnique', 'project.findMany', 'timeEntry.update']);
      expect(written).toEqual(['projectId', 'tasks', 'routines']);
    } finally {
      ROWS.timeEntry.projectId = 'project';
    }
  });

  it('a milestone label: checked as a whole milestone, only the label written', async () => {
    const { queries, written } = await saveOf('milestone', () => updateMilestone('milestone', { label: 'V2' }));
    expect(queries).toEqual(['taskAutomation.findMany', 'milestone.findUnique', 'project.count', 'milestone.update']);
    expect(written).toEqual(['label']);
  });

  it('a milestone label emptied: refused as for the whole milestone', async () => {
    await expect(updateMilestone('milestone', { label: '' })).rejects.toThrow('Certains champs sont invalides.');
  });

  it('a milestone whose stored label is no longer valid: its due date alone refused, the error under its label', async () => {
    ROWS.milestone.label = '';
    try {
      await expect(updateMilestone('milestone', { dueDate: '2026-12-24' })).rejects.toMatchObject({ extensions: { fields: { label: expect.any(String) } } });
    } finally {
      ROWS.milestone.label = 'V1';
    }
  });

  // Project and contributor: already a patch before (one read, one write), kept as such; a new project label is checked
  // among its siblings.
  it('a project label: the project read, its label checked among its siblings, and written', async () => {
    const { queries, written } = await saveOf('project', () => updateProject('project', { label: 'Boutique' }));
    expect(queries).toEqual(['taskAutomation.findMany', 'project.findUnique', 'project.count', 'project.update']);
    expect(written).toEqual(['label']);
  });

  it('a contributor name: the contributor read and written', async () => {
    const { queries, written } = await saveOf('contributor', () => updateContributor('contributor', { name: 'Anne' }));
    expect(queries).toEqual(['contributor.findUnique', 'contributor.update']);
    expect(written).toEqual(['name']);
  });
});
