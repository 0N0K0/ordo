import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createRoutine, deleteRoutineOccurrence, patchRoutine } from '../src/services/routines/routines';
import { UNREADABLE_TIMING } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A stored part of the « quand » of a routine that cannot be read (`docs/business-rules/activities/routines.md`):
// the others are read; a save of its « quand » is refused, not to lose it; its other fields still change.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('partie illisible du « quand » d’une routine', () => {
  it('refuses a save of its « quand », not of its label', async () => {
    const id = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Arroser', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }))).id;
    // An exception written by a former version, that this one cannot read.
    await runInWorkspace(workspace, () => prisma.routine.update({ where: { id }, data: { exceptions: [{ date: 'illisible' }] } }));
    await expect(runInWorkspace(workspace, () => patchRoutine(id, { recurrence: rule({ frequency: 'WEEKLY' }) }))).rejects.toThrow(UNREADABLE_TIMING);
    await expect(runInWorkspace(workspace, () => patchRoutine(id, { label: 'Arroser les plantes' }))).resolves.toBeDefined();
    const saved = await runInWorkspace(workspace, () => prisma.routine.findUniqueOrThrow({ where: { id } }));
    expect(saved.label).toBe('Arroser les plantes');
    expect(saved.exceptions).toEqual([{ date: 'illisible' }]);
  });

  it('refuses a deletion of an occurrence, a copy, and a sub-routine leaving a parent of which a part is unreadable', async () => {
    const created = (fields: Parameters<typeof routineFactory.create>[0]) => runInWorkspace(workspace, () => routineFactory.create({ startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }), ...fields }));
    const parent = await created({ label: 'Jardin' });
    const child = await created({ label: 'Arroser', parentId: parent.id });
    await runInWorkspace(workspace, () => prisma.routine.update({ where: { id: parent.id }, data: { moments: [{ fromTime: '09:00', dueTime: '08:00' }] } }));
    await expect(runInWorkspace(workspace, () => deleteRoutineOccurrence(parent.id, '2026-11-03', 'THIS'))).rejects.toThrow(UNREADABLE_TIMING);
    await expect(runInWorkspace(workspace, () => patchRoutine(child.id, { parentId: null }))).rejects.toThrow(UNREADABLE_TIMING);
    await expect(runInWorkspace(workspace, () => createRoutine(routineFactory.build({ label: 'Jardin', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }), parent.id))).rejects.toThrow(UNREADABLE_TIMING);
  });
});
