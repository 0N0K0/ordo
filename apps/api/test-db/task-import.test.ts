import { DRAFT_PARENT_MESSAGE, LINK_LOOP_MESSAGE } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { BY_POSITION } from '../src/services/core/ordering';
import { checkTaskImport, importTasks } from '../src/services/tasks/task-import';
import { taskPriorities, taskStatuses } from '../src/services/tasks/task-labels';
import { addTaskBlock, addTaskRelation, bulkTransferTasks, setTaskArchived, updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { deleteProject } from '../src/services/projects/projects';
import { projectFactory, taskFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { setDraft } from '../src/services/workspaces/drafts';
import { createContributor } from '../src/services/people/contributors';
import { createMilestone } from '../src/services/tasks/milestones';
import { effectiveTasks } from '../src/services/tasks/task-inheritance';

// Import of a table of tasks into a project that may hold tasks (`docs/business-rules/activities/tasks.md#import-dun-tableau-de-tâches`):
// each row goes to a task of the project (by its « ID d'import », else by its label and parent, else chosen by hand)
// or to a new task; the table wins on its columns, links are only added, all or nothing.

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/**
 * A table of tasks.
 * @param {string[]} rows Rows, cells separated by « ; » in the order ID, Parente, Phase, Domaine, Tâche, Priorité, Points, Dépend de, Relative à, Description.
 * @returns {string} CSV text.
 */
const csv = (...rows: string[]) => ['ID;Parente;Phase;Domaine;Tâche;Priorité;Points;Dépend de;Relative à;Description', ...rows].join('\n');

/**
 * Tasks of a project, by label: what the import reads and writes.
 * @param {string} projectId Project.
 * @returns {Promise<Map<string, object>>} Tasks by label.
 */
async function tasksOf(projectId: string) {
  const tasks = await prisma.task.findMany({
    where: { projectId },
    select: { id: true, number: true, label: true, importRef: true, parentId: true, description: true, effort: true, priorityId: true, statusId: true, inheritedFields: true },
  });
  return new Map(tasks.map((task) => [task.label, task]));
}

describe('import of a table of tasks into a project with tasks', () => {
  it('the command line: a project without tasks only, every row a new task keeping its ID', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const result = await importTasks(csv('1;;;;Socle;;;;;', '1.1;1;;;Modèle;;2;;;'), project.id, [], { emptyProject: true });
      expect(result.errors).toEqual([]);
      expect(result.summary).toEqual({ created: 2, updated: 0, unchanged: 0, blocks: 0, relations: 0 });
      const tasks = await tasksOf(project.id);
      expect(tasks.get('Socle')?.importRef).toBe('1');
      expect(tasks.get('Modèle')).toMatchObject({ importRef: '1.1', parentId: tasks.get('Socle')!.id, effort: 2 });
      const again = await importTasks(csv('2;;;;Autre;;;;;'), project.id, [], { emptyProject: true });
      expect(again.imported).toBe(false);
      expect(again.errors.map((error) => error.message)).toEqual(['Le projet contient déjà 2 tâches (archivées comprises) : l’import ne se fait que dans un projet sans tâche.']);
    });
  });

  it('finds a task by its « ID d’import », else by its label and parent; the table wins on its columns only', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const status = await taskStatuses.create({ label: 'En cours', color: '#888888', category: 'IN_PROGRESS' });
      await importTasks(csv('1;;;;Socle;;;;;', '1.1;1;;;Modèle;Haute;2;;;Première version'), project.id, [], { emptyProject: true });
      const manual = await taskFactory.create({ label: 'écran', projectId: project.id, effort: 5, statusId: status.id });
      const before = await tasksOf(project.id);

      const table = csv('1;;;;Socle;;;;;', '1.1;1;;;Modèle renommé;;;;;', '2;;;;Écran;;;;;');
      const check = await checkTaskImport(table, project.id);
      expect(check.errors).toEqual([]);
      expect(check.rows.map((row) => [row.key, row.match, row.taskId])).toEqual([
        ['1', 'IMPORT_REF', before.get('Socle')!.id],
        ['1.1', 'IMPORT_REF', before.get('Modèle')!.id],
        ['2', 'LABEL', manual.id],
      ]);
      // An empty cell empties its field: effort, priority, description.
      expect(check.rows[1].changes).toEqual([
        { field: 'label', before: 'Modèle', after: 'Modèle renommé' },
        { field: 'description', before: 'Première version', after: null },
        { field: 'effort', before: 2, after: null },
        { field: 'priority', before: 'Haute', after: null },
      ]);
      expect(check.rows[2].changes).toEqual([
        { field: 'label', before: 'écran', after: 'Écran' },
        { field: 'effort', before: 5, after: null },
      ]);
      expect(check.summary).toEqual({ created: 0, updated: 2, unchanged: 1, blocks: 0, relations: 0 });
      // Nothing written by the simulation.
      expect((await tasksOf(project.id)).get('écran')?.importRef).toBeNull();

      const result = await importTasks(table, project.id);
      expect(result.imported).toBe(true);
      const after = await tasksOf(project.id);
      expect(after.get('Modèle renommé')).toMatchObject({ id: before.get('Modèle')!.id, effort: null, description: null });
      // Its priority, empty as that of its parent: inherited from it.
      expect(after.get('Modèle renommé')!.inheritedFields).toContain('PRIORITY');
      // A field out of the table stays; the task found by its label keeps the ID of its row.
      expect(after.get('Écran')).toMatchObject({ id: manual.id, importRef: '2', statusId: status.id, effort: null });
    });
  });

  it('a row with several candidates, or none, is chosen by hand: refused until chosen', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const first = await taskFactory.create({ label: 'Tests', projectId: project.id });
      const second = await taskFactory.create({ label: 'tests', projectId: project.id });
      const table = csv('1;;;;Tests;;;;;', '2;;;;Nouvelle;;;;;');
      const check = await checkTaskImport(table, project.id);
      expect(check.rows.map((row) => [row.match, row.candidates.map((task) => task.id)])).toEqual([
        ['TO_CHOOSE', [first.id, second.id]],
        ['TO_CHOOSE', []],
      ]);
      const refused = await importTasks(table, project.id);
      expect(refused.imported).toBe(false);
      expect(refused.errors.map((error) => [error.line, error.message])).toEqual([
        [2, 'Ligne à choisir : une tâche du projet ou « Nouvelle tâche ».'],
        [3, 'Ligne à choisir : une tâche du projet ou « Nouvelle tâche ».'],
      ]);
      expect(await prisma.task.count({ where: { projectId: project.id } })).toBe(2);

      const choices = [
        { key: '1', taskId: second.id },
        { key: '2', taskId: null },
      ];
      expect((await checkTaskImport(table, project.id, choices)).rows.map((row) => row.match)).toEqual(['CHOSEN', 'NEW']);
      const result = await importTasks(table, project.id, choices);
      expect(result.summary).toEqual({ created: 1, updated: 1, unchanged: 0, blocks: 0, relations: 0 });
      const tasks = await prisma.task.findMany({ where: { projectId: project.id }, select: { id: true, label: true, importRef: true }, orderBy: BY_POSITION });
      expect(tasks).toEqual([
        { id: first.id, label: 'Tests', importRef: null },
        { id: second.id, label: 'Tests', importRef: '1' },
        { id: expect.any(String), label: 'Nouvelle', importRef: '2' },
      ]);
    });
  });

  it('refuses a choice of a task out of the project, with another ID, chosen twice, or against the ID of a task', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;;;Socle;;;;;'), project.id, [], { emptyProject: true });
      const socle = (await tasksOf(project.id)).get('Socle')!;
      const free = await taskFactory.create({ label: 'Libre', projectId: project.id });
      const outside = await taskFactory.create({ label: 'Ailleurs' });
      const table = csv('1;;;;Socle;;;;;', '2;;;;A;;;;;', '3;;;;B;;;;;', '4;;;;C;;;;;');
      const result = await importTasks(table, project.id, [
        { key: '1', taskId: free.id },
        { key: '2', taskId: outside.id },
        { key: '3', taskId: free.id },
        { key: '4', taskId: free.id },
      ]);
      expect(result.imported).toBe(false);
      expect(result.errors.map((error) => [error.key, error.message])).toEqual(
        expect.arrayContaining([
          ['1', `La ligne va à la tâche #${socle.number} « Socle », qui a cet ID d’import : elle ne se choisit pas.`],
          ['2', 'La tâche choisie n’est pas une tâche du projet.'],
          ['4', `La tâche #${free.number} « Libre » est déjà choisie pour la ligne 4.`],
        ]),
      );
      const other = await importTasks(table, project.id, [{ key: '2', taskId: socle.id }]);
      expect(other.errors.map((error) => error.message)).toContain(`La tâche #${socle.number} « Socle » a déjà l’ID d’import « 1 ».`);
      expect((await tasksOf(project.id)).get('Libre')?.importRef).toBeNull();
    });
  });

  it('moves a task under its new parent, or to the top level; a sub-task with the priority of its parent inherits it', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await taskPriorities.create({ label: 'Haute', color: '#ff0000' });
      await importTasks(csv('1;;;;Socle;Haute;;;;', '2;;;;Écrans;;;;;', '2.1;2;;;Liste;;;;;', '2.2;2;;;Détail;;;;;'), project.id, [], { emptyProject: true });
      const before = await tasksOf(project.id);
      const result = await importTasks(csv('1;;;;Socle;Haute;;;;', '2;;;;Écrans;;;;;', '2.1;1;;;Liste;Haute;;;;', '2.2;;;;Détail;;;;;'), project.id);
      expect(result.errors).toEqual([]);
      expect(result.rows[2].changes).toEqual([
        { field: 'priority', before: null, after: 'Haute' },
        { field: 'parent', before: 'Écrans', after: 'Socle' },
      ]);
      const after = await tasksOf(project.id);
      expect(after.get('Liste')).toMatchObject({ parentId: before.get('Socle')!.id });
      expect(after.get('Liste')!.inheritedFields).toContain('PRIORITY');
      expect(after.get('Détail')).toMatchObject({ parentId: null, importRef: '2.2' });
    });
  });

  it('adds the links of the table, keeps those already there; resolves an ID of the project out of the table', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;;;Socle;;;;;', '2;;;;Écrans;;;;;', '3;;;;Tests;;;;;'), project.id, [], { emptyProject: true });
      const tasks = await tasksOf(project.id);
      const [socle, screens, tests] = ['Socle', 'Écrans', 'Tests'].map((label) => tasks.get(label)!);
      await addTaskRelation(socle.id, tests.id);
      await addTaskBlock(tests.id, screens.id);
      // A table of one new row naming tasks of the project by their ID only.
      const table = csv('4;1;;;Modèle;;;2;3;Avant 2, après 1.');
      const check = await checkTaskImport(table, project.id, [{ key: '4', taskId: null }]);
      expect(check.errors).toEqual([]);
      expect(check.summary).toEqual({ created: 1, updated: 0, unchanged: 0, blocks: 1, relations: 1 });
      await importTasks(table, project.id, [{ key: '4', taskId: null }]);
      const model = (await tasksOf(project.id)).get('Modèle')!;
      expect(model).toMatchObject({ parentId: socle.id, importRef: '4', description: `Avant [#${screens.number}](?task=${screens.id}), après [#${socle.number}](?task=${socle.id}).` });
      expect(await prisma.taskBlock.findMany({ select: { blockerId: true, blockedId: true }, orderBy: { blockerId: 'asc' } })).toEqual(
        expect.arrayContaining([
          { blockerId: tests.id, blockedId: screens.id },
          { blockerId: screens.id, blockedId: model.id },
        ]),
      );
      // The links the table leaves out stay.
      expect(await prisma.taskRelation.count()).toBe(2);
      // An ID neither in the table nor in the project is refused, row by row.
      const missing = await checkTaskImport(csv('5;9;;;Orpheline;;;;;'), project.id, [{ key: '5', taskId: null }]);
      expect(missing.errors.map((error) => error.message)).toEqual(['Tâche parente « 9 » absente du tableau.']);
    });
  });

  it('refuses a link making a loop through the links of the project', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;;;A;;;;;', '2;;;;B;;;;;'), project.id, [], { emptyProject: true });
      const tasks = await tasksOf(project.id);
      await addTaskBlock(tasks.get('A')!.id, tasks.get('B')!.id);
      const result = await importTasks(csv('1;;;;A;;;2;;'), project.id);
      expect(result.errors).toEqual([{ line: 2, key: '1', message: `Dépend de : « 2 » : ${LINK_LOOP_MESSAGE}` }]);
    });
  });

  it('refuses to change an archived task, all or nothing', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;;;Socle;;;;;', '2;;;;Vieux;;;;;'), project.id, [], { emptyProject: true });
      const old = (await tasksOf(project.id)).get('Vieux')!;
      await setTaskArchived(old.id, true);
      // Unchanged: found and passed.
      expect((await checkTaskImport(csv('2;;;;Vieux;;;;;'), project.id)).errors).toEqual([]);
      const result = await importTasks(csv('1;;;;Socle renommé;;;;;', '2;;;;Vieux;;3;;;', '3;;;;Nouvelle;;;;;'), project.id, [{ key: '3', taskId: null }]);
      expect(result.imported).toBe(false);
      expect(result.errors).toEqual([{ line: 3, key: '2', message: `Tâche #${old.number} « Vieux » : Élément archivé : restaurez-le pour le modifier.` }]);
      const tasks = await tasksOf(project.id);
      expect([...tasks.keys()].sort()).toEqual(['Socle', 'Vieux']);
    });
  });
});

describe('import into a project with tasks: edge cases', () => {
  it('a top-level task placed under a parent keeps the empty milestone of its row, its own', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;Phase A;;Socle;;;;;', '2;;;;Seule;;;;;'), project.id, [], { emptyProject: true });
      const result = await importTasks(csv('1;;Phase A;;Socle;;;;;', '2;1;;;Seule;;;;;'), project.id);
      expect(result.errors).toEqual([]);
      expect(result.rows[1].changes).toEqual([{ field: 'parent', before: null, after: 'Socle' }]);
      const alone = await prisma.task.findFirstOrThrow({ where: { projectId: project.id, label: 'Seule' }, select: { milestoneId: true, inheritedFields: true } });
      expect(alone.milestoneId).toBeNull();
      expect(alone.inheritedFields).not.toContain('MILESTONE');
    });
  });

  it('refuses an archived task written without a change shown (its value kept while its parent changes), in the report', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await taskPriorities.create({ label: 'Haute', color: '#ff0000' });
      await taskPriorities.create({ label: 'Basse', color: '#00ff00' });
      await importTasks(csv('1;;;;Parente;Haute;;;;', '1.1;1;;;Enfant;Haute;;;;'), project.id, [], { emptyProject: true });
      const child = (await tasksOf(project.id)).get('Enfant')!;
      expect(child.inheritedFields).toContain('PRIORITY');
      await setTaskArchived(child.id, true);
      const result = await importTasks(csv('1;;;;Parente;Basse;;;;', '1.1;1;;;Enfant;Haute;;;;'), project.id);
      expect(result.imported).toBe(false);
      expect(result.errors).toEqual([{ line: 3, key: '1.1', message: `Tâche #${child.number} « Enfant » : Élément archivé : restaurez-le pour le modifier.` }]);
    });
  });

  it('makes new the row under a new task; leaves to choose the rows finding the same task', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const existing = await taskFactory.create({ label: 'Tests', projectId: project.id });
      // A task of the same label under no parent: not a candidate of a row under a new task.
      await taskFactory.create({ label: 'Modèle', projectId: project.id });
      const check = await checkTaskImport(csv('1;;;;Socle;;;;;', '1.1;1;;;Modèle;;;;;', '2;;;;Tests;;;;;', '3;;;;tests;;;;;'), project.id, [{ key: '1', taskId: null }]);
      expect(check.rows.map((row) => [row.key, row.match, row.candidates.map((task) => task.id)])).toEqual([
        ['1', 'NEW', []],
        ['1.1', 'NEW', []],
        ['2', 'TO_CHOOSE', [existing.id]],
        ['3', 'TO_CHOOSE', [existing.id]],
      ]);
      const twice = await checkTaskImport(csv('1;;;;Socle;;;;;'), project.id, [{ key: '1', taskId: null }, { key: '1', taskId: existing.id }]);
      expect(twice.errors.map((error) => error.message)).toEqual(['Ligne choisie deux fois.']);
    });
  });
});

describe('import into a project with tasks: inheritance and GitHub', () => {
  it('shows the empty fields out of the table a top-level task inherits once placed under a parent, then writes them inherited', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const paul = await createContributor({ name: 'Paul', handle: `paul-import-${Date.now()}`, projectIds: [project.id] });
      await importTasks(csv('1;;;;Socle;;;;;', '2;;;;Seule;;;;;'), project.id, [], { emptyProject: true });
      const tasks = await tasksOf(project.id);
      await updateTask(tasks.get('Socle')!.id, { assigneeIds: [paul.id], deadline: '2027-03-01', location: 'Atelier' });
      const check = await checkTaskImport(csv('1;;;;Socle;;;;;', '2;1;;;Seule;;;;;'), project.id);
      expect(check.errors).toEqual([]);
      expect(check.rows[1].changes).toEqual([
        { field: 'parent', before: null, after: 'Socle' },
        { field: 'assignees', before: null, after: 'Paul', inherited: true },
        { field: 'location', before: null, after: 'Atelier', inherited: true },
        { field: 'deadline', before: null, after: '2027-03-01', inherited: true },
      ]);
      expect((await importTasks(csv('1;;;;Socle;;;;;', '2;1;;;Seule;;;;;'), project.id)).imported).toBe(true);
      const alone = await prisma.task.findFirstOrThrow({ where: { projectId: project.id, label: 'Seule' }, select: { inheritedFields: true } });
      expect(alone.inheritedFields).toEqual(expect.arrayContaining(['ASSIGNEES', 'DEADLINE', 'LOCATION']));
    });
  });

  it('passes on what a parent placed by the table takes, and what a new parent takes, to the tasks placed under them', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      const paul = await createContributor({ name: 'Paul', handle: `paul-chain-${Date.now()}`, projectIds: [project.id] });
      await importTasks(csv('1;;;;Haut;;;;;', '2;;;;Milieu;;;;;', '3;;;;Bas;;;;;', '4;;;;Autre;;;;;'), project.id, [], { emptyProject: true });
      await updateTask((await tasksOf(project.id)).get('Haut')!.id, { assigneeIds: [paul.id], location: 'Atelier' });
      const inherited = [
        { field: 'assignees', before: null, after: 'Paul', inherited: true },
        { field: 'location', before: null, after: 'Atelier', inherited: true },
      ];
      // « Milieu » under « Haut », « Bas » under « Milieu »: « Bas » takes what « Milieu » takes.
      const chain = await checkTaskImport(csv('1;;;;Haut;;;;;', '2;1;;;Milieu;;;;;', '3;2;;;Bas;;;;;', '4;;;;Autre;;;;;'), project.id);
      expect(chain.rows[2].changes).toEqual([{ field: 'parent', before: null, after: 'Milieu' }, ...inherited]);
      // « Autre » under a new task (chosen) under « Haut »: it takes what « Haut » has.
      const under = await checkTaskImport(csv('1;;;;Haut;;;;;', '2;;;;Milieu;;;;;', '3;;;;Bas;;;;;', '5;1;;;Nouvelle;;;;;', '4;5;;;Autre;;;;;'), project.id, [{ key: '5', taskId: null }]);
      expect(under.rows[3].match).toBe('NEW');
      expect(under.rows[4].changes).toEqual([{ field: 'parent', before: null, after: 'Nouvelle' }, ...inherited]);
    });
  });

  it('shows the dates a task placed under a parent inherits once the table has changed the milestone of that parent', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await createMilestone({ projectId: project.id, label: 'J1', dueDate: '2027-02-01' });
      await createMilestone({ projectId: project.id, label: 'J2', dueDate: '2027-05-01' });
      await importTasks(csv('1;;J1;;Socle;;;;;', '2;;;;Seule;;;;;'), project.id, [], { emptyProject: true });
      // « Socle » goes from J1 to J2: « Seule », placed under it, follows the dates of J2 (opening: the due day of J1, before it).
      const table = csv('1;;J2;;Socle;;;;;', '2;1;;;Seule;;;;;');
      const check = await checkTaskImport(table, project.id);
      expect(check.errors).toEqual([]);
      expect(check.rows[1].changes).toEqual([
        { field: 'parent', before: null, after: 'Socle' },
        { field: 'minDate', before: null, after: '2027-02-01', inherited: true },
        { field: 'deadline', before: null, after: '2027-05-01', inherited: true },
      ]);
      expect((await importTasks(table, project.id)).imported).toBe(true);
      const alone = (await tasksOf(project.id)).get('Seule')!;
      expect((await effectiveTasks([alone.id])).get(alone.id)).toMatchObject({ minDate: '2027-02-01', deadline: '2027-05-01' });
    });
  });

  it('shows the dates a task placed at the end of a chain inherits once the table has moved and changed the parents above it', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await createMilestone({ projectId: project.id, label: 'J1', dueDate: '2027-02-01' });
      await createMilestone({ projectId: project.id, label: 'J2', dueDate: '2027-05-01' });
      await importTasks(csv('1;;J1;;Haut;;;;;', '4;;J1;;Autre;;;;;', '2;4;J1;;Milieu;;;;;', '3;;;;Bas;;;;;'), project.id, [], { emptyProject: true });
      // « Haut » goes to J2, « Milieu » moves from « Autre » (J1) to « Haut », inheriting its milestone; « Bas » goes under « Milieu ».
      const table = csv('1;;J2;;Haut;;;;;', '4;;J1;;Autre;;;;;', '2;1;J2;;Milieu;;;;;', '3;2;J2;;Bas;;;;;');
      const check = await checkTaskImport(table, project.id);
      expect(check.errors).toEqual([]);
      expect(check.rows[3].changes).toEqual([
        { field: 'milestone', before: null, after: 'J2' },
        { field: 'parent', before: null, after: 'Milieu' },
        { field: 'minDate', before: null, after: '2027-02-01', inherited: true },
        { field: 'deadline', before: null, after: '2027-05-01', inherited: true },
      ]);
      expect((await importTasks(table, project.id)).imported).toBe(true);
      const low = (await tasksOf(project.id)).get('Bas')!;
      expect((await effectiveTasks([low.id])).get(low.id)).toMatchObject({ minDate: '2027-02-01', deadline: '2027-05-01' });
    });
  });

  it('creates a draft a row under a draft, keeps the state of a task found, refuses an active task moved under a draft', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await importTasks(csv('1;;;;Mère;;;;;', '2;;;;Active;;;;;'), project.id, [], { emptyProject: true });
      const before = await tasksOf(project.id);
      await setDraft('TASK', [before.get('Mère')!.id], true);
      const moved = await checkTaskImport(csv('1;;;;Mère;;;;;', '2;1;;;Active;;;;;'), project.id);
      expect(moved.errors.map((error) => error.message)).toEqual([`Parente « 1 » : ${DRAFT_PARENT_MESSAGE}`]);
      const result = await importTasks(csv('1;;;;Mère;;;;;', '2;;;;Active;;;;;', '1.1;1;;;Sous;;;;;', '1.1.1;1.1;;;Sous-sous;;;;;'), project.id, [{ key: '1.1', taskId: null }]);
      expect(result.errors).toEqual([]);
      const states = await prisma.task.findMany({ where: { projectId: project.id }, select: { label: true, draft: true }, orderBy: { label: 'asc' } });
      expect(states.map((task) => [task.label, task.draft])).toEqual([
        ['Active', false],
        ['Mère', true],
        ['Sous', true],
        ['Sous-sous', true],
      ]);
    });
  });

  it('imports into a project linked to a GitHub board', async () => {
    await run(async () => {
      const project = await projectFactory.create();
      await prisma.githubProjectLink.create({ data: { projectId: project.id, githubProjectId: `board-import-${Date.now()}`, url: 'https://github.com/orgs/a/projects/1', label: 'Tableau' } });
      const result = await importTasks(csv('1;;;;Socle;;;;;'), project.id, [{ key: '1', taskId: null }]);
      expect(result.errors).toEqual([]);
      expect(result.imported).toBe(true);
      expect((await tasksOf(project.id)).get('Socle')).toMatchObject({ importRef: '1' });
    });
  });
});

describe('« ID d’import » of a task', () => {
  it('is unique in its project, none without project, cleared when the task changes project', async () => {
    await run(async () => {
      const [project, other] = [await projectFactory.create(), await projectFactory.create()];
      await importTasks(csv('1;;;;Socle;;;;;', '1.1;1;;;Modèle;;;;;'), project.id, [], { emptyProject: true });
      const tasks = await tasksOf(project.id);
      await expect(prisma.task.update({ where: { id: tasks.get('Modèle')!.id }, data: { importRef: '1' } })).rejects.toThrow();
      const free = await taskFactory.create();
      await expect(prisma.task.update({ where: { id: free.id }, data: { importRef: '1' } })).rejects.toThrow(/Task_importRef_project_check/);
      // The same ID in another project.
      await importTasks(csv('1;;;;Ailleurs;;;;;'), other.id, [], { emptyProject: true });
      await bulkTransferTasks([tasks.get('Socle')!.id], other.id);
      const moved = await prisma.task.findMany({ where: { id: { in: [tasks.get('Socle')!.id, tasks.get('Modèle')!.id] } }, select: { projectId: true, importRef: true } });
      expect(moved).toEqual([
        { projectId: other.id, importRef: null },
        { projectId: other.id, importRef: null },
      ]);
      // Its project deleted: the tasks leave it, without their ID.
      await deleteProject(other.id);
      expect(await prisma.task.count({ where: { label: 'Ailleurs', importRef: null, projectId: null } })).toBe(1);
    });
  });
});
