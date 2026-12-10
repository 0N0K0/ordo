import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay } from '@ordo/shared';
import { prisma } from '../src/db';
import { patchRoutine, setRoutineDone, slotsOf } from '../src/services/routines/routines';
import { loadScheduleContext } from '../src/services/routines/routine-occurrences';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, routineWithChecks } from './database';

// Moments inherited from a parent routine (`docs/business-rules/activities/routines.md`, « Héritage »): a sub-routine
// following the « quand » of its parent takes its moments, live; its own are never read while inherited.

let workspace: WorkspaceScope;
let parent: string;
let child: string;

/**
 * Hours of the moments of an occurrence of a routine, as the services read them.
 * @param {string} id Routine.
 * @param {string} date Occurrence.
 * @returns {Promise<[string | null, string | null][]>} Start and end of each moment.
 */
const hours = (id: string, date: string) =>
  runInWorkspace(workspace, async () => slotsOf(await routineWithChecks(id), date, await loadScheduleContext()).map((slot) => [slot.fromTime, slot.dueTime]));

beforeEach(async () => {
  freezeAt(parisAt('2026-11-03', 20));
  workspace = await freshWorkspace();
  // The bedtime ritual every day, with its sub-routine following its « quand » (its own moment never read).
  parent = (
    await runInWorkspace(workspace, () =>
      routineFactory.create({
        label: 'Rituel du coucher',
        startDate: '2026-11-02',
        moments: [
          { fromTime: '19:30', dueTime: '20:00' },
          { fromTime: '20:30', dueTime: '21:00' },
        ],
      }),
    )
  ).id;
  child = (
    await runInWorkspace(workspace, () =>
      routineFactory.create({
        label: 'Lire une histoire',
        startDate: '2026-11-02',
        parentId: parent,
        moments: [{ fromTime: '07:00', dueTime: '07:30' }],
        inheritedFields: ['START_DATE', 'RECURRENCE', 'CASES', 'MOMENTS', 'EXCEPTIONS'],
      }),
    )
  ).id;
});

describe('moments hérités', () => {
  it('gives the sub-routine the moments of its parent', async () => {
    expect(await hours(child, '2026-11-03')).toEqual([
      ['19:30', '20:00'],
      ['20:30', '21:00'],
    ]);
  });

  it('follows a change of the moments of the parent at once', async () => {
    await runInWorkspace(workspace, () => patchRoutine(parent, { moments: [{ fromTime: '20:00', dueTime: '20:30' }] }));
    expect(await hours(child, '2026-11-03')).toEqual([['20:00', '20:30']]);
  });

  it('ticks a moment of the sub-routine by its rank among the inherited moments', async () => {
    await runInWorkspace(workspace, () => setRoutineDone(child, true, '2026-11-03', 1, parisAt('2026-11-03', 19, 50)));
    const checks = await runInWorkspace(workspace, () => prisma.routineCheck.findMany({ where: { routineId: child } }));
    expect(checks.map((check) => [formatDay(check.date), check.slot])).toEqual([['2026-11-03', 1]]);
  });

  it('has its own moments again once given, the parent unchanged', async () => {
    await runInWorkspace(workspace, () => patchRoutine(child, { moments: [{ fromTime: '21:00', dueTime: '21:15' }] }));
    expect(await hours(child, '2026-11-03')).toEqual([['21:00', '21:15']]);
    expect(await hours(parent, '2026-11-03')).toEqual([
      ['19:30', '20:00'],
      ['20:30', '21:00'],
    ]);
  });

  it('has one moment without hours once its moments are emptied on purpose', async () => {
    await runInWorkspace(workspace, () => patchRoutine(child, {}, { clear: ['MOMENTS'] }));
    expect(await hours(child, '2026-11-03')).toEqual([[null, null]]);
  });
});
