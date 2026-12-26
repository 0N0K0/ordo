import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkTaskImport, importTasks } from '../src/services/tasks/task-import';

// The fake database and services of the import: what exists, and what the import writes, in order.
const fake = vi.hoisted(() => ({
  project: { id: 'project', label: 'Refonte', archivedAt: null as Date | null },
  linked: false,
  existingTasks: 0,
  priorities: [] as { id: string; label: string; archivedAt: Date | null }[],
  categories: [] as { id: string; label: string; archivedAt: Date | null; parentId: string | null }[],
  milestones: [] as { id: string; label: string; archivedAt: Date | null }[],
  /** Writes, in order. */
  writes: [] as [string, ...unknown[]][],
  /** Tasks created: id and number. */
  tasks: [] as { id: string; number: number }[],
  /** Number of writes inside the transaction (none outside it). */
  inTransaction: false,
  outside: 0,
  /** Creation of a task that fails (its label), none: none fails. */
  failOn: null as string | null,
}));

/**
 * Records a write, made inside the transaction or not.
 * @param {string} name Write.
 * @param {unknown[]} args Its arguments.
 * @returns {void}
 */
function write(name: string, ...args: unknown[]): void {
  if (!fake.inTransaction) fake.outside += 1;
  fake.writes.push([name, ...args]);
}

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  inTransaction: async (work: () => Promise<unknown>) => {
    fake.inTransaction = true;
    try {
      return await work();
    } finally {
      fake.inTransaction = false;
    }
  },
  prisma: {
    project: { findUnique: async () => fake.project },
    task: {
      // The tasks of the project (as many as said, none created by the import), those created by id, the parents of all.
      findMany: async ({ where }: { where?: { projectId?: string; id?: { in: string[] } } }) => {
        if (where?.projectId) return Array.from({ length: fake.existingTasks }, (_, index) => ({ id: `old-${index}`, label: `Ancienne ${index}`, importRef: null, parentId: null, inheritedFields: [], categories: [] }));
        if (where?.id) return fake.tasks.filter((task) => where.id!.in.includes(task.id));
        return [];
      },
      update: async ({ where, data }: { where: { id: string }; data: unknown }) => write('importRef', where.id, data),
    },
    taskBlock: { findMany: async () => [] },
    taskRelation: { findMany: async () => [] },
    taskPriority: { findMany: async () => fake.priorities },
    category: { findMany: async () => fake.categories },
    milestone: { findMany: async () => fake.milestones },
  },
}));

vi.mock('../src/services/tasks/task-inheritance', () => ({ effectiveTasks: async () => new Map() }));

vi.mock('../src/services/github/links', () => ({ linksByProject: async () => new Map(fake.linked ? [['project', {}]] : []) }));

vi.mock('../src/services/tasks/task-automation-engine', () => ({
  automated: (run: unknown) => run,
  collectTaskAutomationReports: (run: () => unknown) => run(),
  // A rule of the workspace that put the new tasks « À faire ».
  taskAutomationReports: () => (fake.tasks.length ? [{ ruleId: 'rule', label: 'Nouvelles tâches à faire', changes: ['statut « À faire »'], taskIds: fake.tasks.map((task) => task.id), reverts: [], error: null }] : []),
}));

vi.mock('../src/services/tasks/task-labels', () => ({
  taskPriorities: {
    create: async (input: { label: string; color: string }) => {
      write('priority', input);
      return { id: `priority:${input.label}` };
    },
  },
}));

vi.mock('../src/services/categories/categories', () => ({
  categoryForLabel: async (usage: string, label: string, color: string) => {
    write('category', { usage, label, color });
    return { id: `category:${label}` };
  },
}));

vi.mock('../src/services/tasks/milestones', () => ({
  createMilestone: async (input: { projectId: string; label: string }) => {
    write('milestone', input);
    return { id: `milestone:${input.label}` };
  },
}));

vi.mock('../src/services/tasks/tasks', () => ({
  createTask: async (input: { label: string }) => {
    if (input.label === fake.failOn) throw new Error('Échec');
    const task = { id: `task-${fake.tasks.length + 1}`, number: fake.tasks.length + 1 };
    fake.tasks.push(task);
    write('task', input);
    return task;
  },
  updateTask: async (id: string, input: unknown) => write('update', id, input),
  addTaskBlock: async (blocker: string, blocked: string) => write('block', blocker, blocked),
  addTaskRelation: async (task: string, other: string) => write('relation', task, other),
}));

/**
 * A table of tasks.
 * @param {string[]} rows Rows, cells separated by « ; » in the order ID, Parente, Phase, Domaine, Tâche, Priorité, Points, Dépend de, Relative à, Description.
 * @returns {string} CSV text.
 */
const csv = (...rows: string[]) => ['\uFEFFID;Parente;Phase;Domaine;Tâche;Priorité;Points;Dépend de;Relative à;Description', ...rows].join('\n');

/** The command line: a project without tasks, every row a new task. */
const CLI = { emptyProject: true };

/** A parent with two sub-tasks (one in another phase), and a task depending on it, all linked. */
const TABLE = csv(
  '1.001;;Phase A;Socle;Parente;Haute;;;1.002;"Ensemble ; voir 1.002, pas `1.002`"',
  '1.001.1;1.001;Phase A;Socle;Modèle;Haute;0,5;;;',
  '1.001.2;1.001;Phase B;Socle;Branchement;Basse;3;1.001.1;;"Après 1.001.1,\npuis 1.002."',
  '1.002;;Phase B;Écrans;Écran;;2;1.001, 1.001.2;1.001;',
);

beforeEach(() => {
  fake.project = { id: 'project', label: 'Refonte', archivedAt: null };
  fake.linked = false;
  fake.existingTasks = 0;
  fake.priorities = [{ id: 'high', label: 'haute', archivedAt: null }];
  fake.categories = [{ id: 'base', label: 'Socle', archivedAt: null, parentId: null }];
  fake.milestones = [{ id: 'phase-a', label: 'Phase A', archivedAt: null }];
  fake.writes = [];
  fake.tasks = [];
  fake.outside = 0;
  fake.failOn = null;
});

describe('import of a table of tasks', () => {
  it('simulates: says what it creates, writes nothing', async () => {
    const check = await checkTaskImport(TABLE, 'project', [], CLI);
    expect(check.errors).toEqual([]);
    expect(check.created).toEqual({ priorities: ['Basse'], milestones: ['Phase B'], categories: ['Écrans'] });
    expect(check.ownValues).toBe(1);
    expect(fake.writes).toEqual([]);
  });

  it('creates the values missing, finds those that exist by name, then the tasks in the order of the table under their parent', async () => {
    const result = await importTasks(TABLE, 'project', [], CLI);
    expect(result.imported).toBe(true);
    // The rules of the workspace it made apply, told with it.
    expect(result.automations.map((rule) => [rule.label, rule.taskIds.length])).toEqual([['Nouvelles tâches à faire', 4]]);
    expect(fake.outside).toBe(0);
    const tasks = fake.writes.filter(([name]) => name === 'task').map(([, input]) => input);
    expect(fake.writes.slice(0, 3)).toEqual([
      ['priority', { label: 'Basse', color: DEFAULT_LABEL_COLOR }],
      ['category', { usage: 'TASKS', label: 'Écrans', color: DEFAULT_LABEL_COLOR }],
      ['milestone', { projectId: 'project', label: 'Phase B' }],
    ]);
    expect(tasks).toEqual([
      { label: 'Parente', description: 'Ensemble ; voir 1.002, pas `1.002`', effort: null, categoryIds: ['base'], projectId: 'project', priorityId: 'high', milestoneId: 'phase-a' },
      // Same priority and milestone as its parent: it follows them (its project too).
      { label: 'Modèle', description: null, effort: 0.5, categoryIds: ['base'], parentId: 'task-1' },
      // Its own priority and milestone.
      { label: 'Branchement', description: 'Après 1.001.1,\npuis 1.002.', effort: 3, categoryIds: ['base'], parentId: 'task-1', priorityId: 'priority:Basse', milestoneId: 'milestone:Phase B' },
      { label: 'Écran', description: null, effort: 2, categoryIds: ['category:Écrans'], projectId: 'project', priorityId: null, milestoneId: 'milestone:Phase B' },
    ]);
  });

  it('adds the links « bloque » and « relative à » (once per pair), then replaces the IDs of the descriptions by the numbers', async () => {
    await importTasks(TABLE, 'project', [], CLI);
    expect(fake.writes.filter(([name]) => !['task', 'priority', 'category', 'milestone', 'importRef'].includes(name))).toEqual([
      ['block', 'task-2', 'task-3'],
      ['block', 'task-1', 'task-4'],
      ['block', 'task-3', 'task-4'],
      ['relation', 'task-1', 'task-4'],
      ['update', 'task-1', { description: 'Ensemble ; voir [#4](?task=task-4), pas `1.002`' }],
      ['update', 'task-3', { description: 'Après [#2](?task=task-2),\npuis [#4](?task=task-4).' }],
    ]);
  });

  it('refuses a project linked to GitHub, or holding tasks, or a value archived, writing nothing', async () => {
    fake.linked = true;
    fake.existingTasks = 2;
    fake.priorities = [{ id: 'high', label: 'Haute', archivedAt: new Date() }];
    const result = await importTasks(TABLE, 'project', [], CLI);
    expect(result.imported).toBe(false);
    expect(result.errors.map((error) => error.message)).toEqual([
      'Le projet est lié à un tableau GitHub : ses tâches sont celles du tableau, l’import est refusé.',
      'Le projet contient déjà 2 tâches (archivées comprises) : l’import ne se fait que dans un projet sans tâche.',
      'Priorité « Haute » : Élément archivé : restaurez-le pour le modifier.',
    ]);
    expect(fake.writes).toEqual([]);
  });

  it('writes nothing while a row is refused', async () => {
    const result = await importTasks(csv('1.001;;;;Tâche;;;1.009;;'), 'project', [], CLI);
    expect(result.errors).toEqual([{ line: 2, key: '1.001', message: 'Dépend de : « 1.009 » absente du tableau.' }]);
    expect(fake.writes).toEqual([]);
  });

  it('runs every write in one transaction: a failure fails the whole import', async () => {
    fake.failOn = 'Branchement';
    await expect(importTasks(TABLE, 'project', [], CLI)).rejects.toThrow('Échec');
    expect(fake.writes.length).toBeGreaterThan(0);
    expect(fake.outside).toBe(0);
  });
});
