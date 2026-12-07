import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { bulkUpdateRoutines, patchRoutine } from '../src/services/routines/routines';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Links between routines (`docs/business-rules/activities/routines.md`): « Relative à » both ways, kept as they are
// when several routines are changed at once.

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
});
