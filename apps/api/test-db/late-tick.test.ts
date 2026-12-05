import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay } from '@ordo/shared';
import { prisma } from '../src/db';
import { setRoutineDone } from '../src/services/routines/routines';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A routine ticked after the fact (`docs/business-rules/activities/routines.md`, « Coches »): the tick goes to the
// occurrence current at the hour it was done, at that hour; never in the future, never an occurrence not open yet.

let workspace: WorkspaceScope;

/**
 * Creates a routine of the test, in its workspace.
 * @param {Parameters<typeof routineFactory.create>[0]} input Fields given.
 * @returns {Promise<string>} Routine id.
 */
const routine = async (input: Parameters<typeof routineFactory.create>[0]) => (await runInWorkspace(workspace, () => routineFactory.create(input))).id;

/** A night every day from Monday 2 November 2026, 22:00 to 06:00 the next day. */
const NIGHT = { label: 'Veille de nuit', startDate: '2026-11-02', moments: [{ fromTime: '22:00', dueTime: '06:00', minutes: 480 }] };

/**
 * Ticks of a routine as stored: day of the occurrence, moment, instant.
 * @param {string} id Routine.
 * @returns {Promise<[string, number, string | null][]>} Ticks.
 */
const ticks = async (id: string) =>
  (await runInWorkspace(workspace, () => prisma.routineCheck.findMany({ where: { routineId: id } }))).map((check) => [formatDay(check.date), check.slot, check.doneAt?.toISOString() ?? null]);

beforeEach(async () => {
  // Tuesday 3 November 2026, 23:00.
  freezeAt(parisAt('2026-11-03', 23));
  workspace = await freshWorkspace();
});

describe('coche après coup', () => {
  it('ticked at 23:00 as done at 03:00: the night begun the day before, at 03:00', async () => {
    const id = await routine(NIGHT);
    expect(await runInWorkspace(workspace, () => setRoutineDone(id, true, null, 0, parisAt('2026-11-03', 3)))).toBe('2026-11-02');
    expect(await ticks(id)).toEqual([['2026-11-02', 0, parisAt('2026-11-03', 3).toISOString()]]);
  });

  it('without an hour, now: the night of Tuesday', async () => {
    const id = await routine(NIGHT);
    expect(await runInWorkspace(workspace, () => setRoutineDone(id, true))).toBe('2026-11-03');
  });

  it('ticked again with another hour: the same tick, its hour changed', async () => {
    const id = await routine(NIGHT);
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-02', 0, parisAt('2026-11-03', 3)));
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-02', 0, parisAt('2026-11-03', 4)));
    expect(await ticks(id)).toEqual([['2026-11-02', 0, parisAt('2026-11-03', 4).toISOString()]]);
  });

  it('refuses an hour to come', async () => {
    const id = await routine(NIGHT);
    await expect(runInWorkspace(workspace, () => setRoutineDone(id, true, null, 0, parisAt('2026-11-04', 1)))).rejects.toThrow('Une routine ne peut pas être faite dans le futur.');
    expect(await ticks(id)).toEqual([]);
  });

  it('refuses an occurrence not open yet, and a day without occurrence', async () => {
    const id = await routine({ label: 'Arroser les plantes', startDate: '2026-11-02', recurrence: rule({ weekdays: [1] }) });
    await expect(runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-09'))).rejects.toThrow('Une occurrence à venir ne peut pas être cochée.');
    await expect(runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-03'))).rejects.toThrow('pas d’occurrence ce jour-là');
    expect(await ticks(id)).toEqual([]);
  });

  it('refuses a routine that has sub-routines (a group): its sub-routines are ticked', async () => {
    const parent = await routine({ label: 'Rituel du coucher', startDate: '2026-11-02' });
    await routine({ label: 'Se brosser les dents', startDate: '2026-11-02', parentId: parent });
    await expect(runInWorkspace(workspace, () => setRoutineDone(parent, true, '2026-11-03'))).rejects.toThrow('Une routine qui a des sous-routines ne se coche pas');
  });
});
