import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { bulkUpdateRoutines, patchRoutine } from '../src/services/routines/routines';
import { addTaskRelation, bulkTransferTasks } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Links between routines (`docs/business-rules/activities/routines.md`): « Relative à » both ways, kept as they are
// when several routines are changed at once; on a change of project, kept between the routines moved together, cut with
// those left behind in another project tree (a task transferred moves with all its sub-tasks, whatever their project).

let workspace: WorkspaceScope;

/**
 * Creates a routine of the test, every day from Monday 2 November 2026.
 * @param {string} label Label.
 * @param {Parameters<typeof routineFactory.create>[0]} [fields] Other fields. Optional.
 * @returns {Promise<string>} Routine id.
 */
const routine = async (label: string, fields: Parameters<typeof routineFactory.create>[0] = {}) =>
  (await runInWorkspace(workspace, () => routineFactory.create({ label, startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }), ...fields }))).id;

/**
 * Pairs of related routines, by their labels.
 * @returns {Promise<string[]>} Pairs « A–B », in order.
 */
const pairs = async () =>
  (await runInWorkspace(workspace, () => prisma.routineRelation.findMany({ select: { routineA: { select: { label: true } }, routineB: { select: { label: true } } } })))
    .map(({ routineA, routineB }) => [routineA.label, routineB.label].sort().join('–'))
    .sort();

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
});

describe('« Relative à » en masse', () => {
  it('keeps the pair of two routines of the selection related to each other', async () => {
    const [a, b, x] = [await routine('A'), await routine('B'), await routine('X')];
    await runInWorkspace(workspace, () => bulkUpdateRoutines([a, b], { addRelatedIds: [b, x] }));
    expect(await pairs()).toEqual(['A–B', 'A–X', 'B–X']);
    await runInWorkspace(workspace, () => bulkUpdateRoutines([a, b], { removeRelatedIds: [b] }));
    expect(await pairs()).toEqual(['A–X', 'B–X']);
  });
});

describe('projet changé', () => {
  it('keeps the links of a routine with its sub-routines inheriting its project, moved along with it', async () => {
    const [house, garden] = await runInWorkspace(workspace, async () => [(await projectFactory.create({ label: 'Maison' })).id, (await projectFactory.create({ label: 'Jardin' })).id]);
    const top = await routine('Ranger', { projectId: house });
    const sub = await routine('Ranger le garage', { parentId: top, inheritedFields: ['PROJECT'] });
    await runInWorkspace(workspace, () => patchRoutine(top, { relatedIds: [sub] }));
    await runInWorkspace(workspace, () => patchRoutine(top, { projectId: garden }));
    expect(await pairs()).toEqual(['Ranger–Ranger le garage']);
    // The same, in bulk.
    await runInWorkspace(workspace, () => bulkUpdateRoutines([top], { projectId: house }));
    expect(await pairs()).toEqual(['Ranger–Ranger le garage']);
  });

  it('keeps them too when the routine takes another project from a new parent', async () => {
    const [house, garden] = await runInWorkspace(workspace, async () => [(await projectFactory.create({ label: 'Maison' })).id, (await projectFactory.create({ label: 'Jardin' })).id]);
    const [inside, outside] = [await routine('Maison', { projectId: house }), await routine('Jardin', { projectId: garden })];
    const top = await routine('Ranger', { parentId: inside, inheritedFields: ['PROJECT'] });
    const sub = await routine('Ranger le garage', { parentId: top, inheritedFields: ['PROJECT'] });
    await runInWorkspace(workspace, () => patchRoutine(top, { relatedIds: [sub] }));
    await runInWorkspace(workspace, () => patchRoutine(top, { parentId: outside }));
    expect(await pairs()).toEqual(['Ranger–Ranger le garage']);
    await runInWorkspace(workspace, () => bulkUpdateRoutines([top], { parentId: inside }));
    expect(await pairs()).toEqual(['Ranger–Ranger le garage']);
  });

  it('cuts the links of the sub-routines following it with a sub-routine of a project of its own, which stays behind', async () => {
    const [house, garden] = await runInWorkspace(workspace, async () => [(await projectFactory.create({ label: 'Maison' })).id, (await projectFactory.create({ label: 'Jardin' })).id]);
    const top = await routine('Ranger', { projectId: house });
    const garage = await routine('Ranger le garage', { parentId: top, inheritedFields: ['PROJECT'] });
    const cellar = await routine('Ranger la cave', { parentId: top, inheritedFields: ['PROJECT'] });
    // Its own project, of the same tree (one equal to its parent's would be inherited).
    const atticProject = (await runInWorkspace(workspace, () => projectFactory.create({ label: 'Grenier', parentId: house }))).id;
    const attic = await routine('Ranger le grenier', { parentId: top, projectId: atticProject });
    await runInWorkspace(workspace, () => patchRoutine(garage, { relatedIds: [cellar, attic] }));
    await runInWorkspace(workspace, () => patchRoutine(cellar, { requiredIds: [garage, attic] }));
    const removed = await runInWorkspace(workspace, () => patchRoutine(top, { projectId: garden }));
    // The relation garage–attic and the dependency cellar → attic leave the tree; those between followers stay.
    expect(removed).toBe(2);
    expect(await pairs()).toEqual(['Ranger la cave–Ranger le garage']);
    const required = await runInWorkspace(workspace, () => prisma.routineDependency.findMany({ where: { routineId: cellar }, select: { requiredId: true } }));
    expect(required.map((dependency) => dependency.requiredId)).toEqual([garage]);
    const projects = await runInWorkspace(workspace, () => prisma.routine.findMany({ where: { id: { in: [garage, cellar, attic] } }, select: { id: true, projectId: true } }));
    expect(new Map(projects.map((item) => [item.id, item.projectId]))).toEqual(new Map([[garage, garden], [cellar, garden], [attic, atticProject]]));
  });
});

describe('tâches transférées', () => {
  it('a sub-task of a project of its own moves with its parent: its links with the other sub-tasks stay', async () => {
    const [house, garden] = await runInWorkspace(workspace, async () => [(await projectFactory.create({ label: 'Maison' })).id, (await projectFactory.create({ label: 'Jardin' })).id]);
    const cellarProject = (await runInWorkspace(workspace, () => projectFactory.create({ label: 'Cave', parentId: house }))).id;
    const [top, garage, cellar] = await runInWorkspace(workspace, async () => {
      const parent = await taskFactory.create({ label: 'Ranger', projectId: house });
      return [parent.id, (await taskFactory.create({ label: 'Ranger le garage', parentId: parent.id, inheritedFields: ['PROJECT'] })).id, (await taskFactory.create({ label: 'Ranger la cave', parentId: parent.id, projectId: cellarProject })).id];
    });
    await runInWorkspace(workspace, () => addTaskRelation(garage, cellar));
    await runInWorkspace(workspace, () => bulkTransferTasks([top], garden));
    const relations = await runInWorkspace(workspace, () => prisma.taskRelation.findMany({ select: { taskAId: true, taskBId: true } }));
    expect(relations.map(({ taskAId, taskBId }) => [taskAId, taskBId].sort())).toEqual([[garage, cellar].sort()]);
  });
});
